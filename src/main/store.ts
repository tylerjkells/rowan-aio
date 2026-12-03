import { app, BrowserWindow } from 'electron'
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  createWriteStream,
  createReadStream,
  renameSync,
  type WriteStream
} from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { LiveTranscriber } from './live'
import {
  engineStatus,
  meetingPrompt,
  vocabularyPrompt,
  transcribeFile,
  liveThreads,
  defaultThreads
} from './whisper'
import { getSettings } from './settings'
import { findLiveEvent, inviteesOf } from './calendar'
import { appendWebm, salvageWebm } from './webm'
import type {
  EnergySample,
  Meeting,
  MeetingListItem,
  MeetingStage,
  RecordingMode,
  ResumeCheck,
  TranscriptSegment
} from '../shared/types'

export function meetingsRoot(): string {
  const dir = join(app.getPath('userData'), 'meetings')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function meetingDir(id: string): string {
  return join(meetingsRoot(), id)
}

function metaPath(id: string): string {
  return join(meetingDir(id), 'meeting.json')
}

export function audioPath(id: string): string {
  return join(meetingDir(id), 'audio.webm')
}

/** playback audio: webm for normal recordings, wav for recovered ones, m4a from an iPhone */
export function findAudio(id: string): string | null {
  for (const name of ['audio.webm', 'audio.wav', 'audio.m4a']) {
    const file = join(meetingDir(id), name)
    if (existsSync(file)) return file
  }
  return null
}

export function wavPath(id: string): string {
  return join(meetingDir(id), 'whisper-input.wav')
}

export function energyPath(id: string): string {
  return join(meetingDir(id), 'energy.json')
}

function notesPath(id: string): string {
  return join(meetingDir(id), 'notes.txt')
}

/** stash live-typed notes next to the in-progress recording (crash-safe) */
export function stashNotes(id: string, text: string): void {
  try {
    if (text.trim()) writeFileSync(notesPath(id), text)
    else rmSync(notesPath(id), { force: true })
  } catch {
    // a failed stash only loses the latest keystrokes
  }
}

export function readStashedNotes(id: string): string {
  try {
    return readFileSync(notesPath(id), 'utf-8')
  } catch {
    return ''
  }
}

/** pull stashed notes into the meeting record and clean up the stash file */
function collectNotes(id: string): string | undefined {
  const text = readStashedNotes(id).trim()
  rmSync(notesPath(id), { force: true })
  return text || undefined
}

export function readMeeting(id: string): Meeting | null {
  try {
    return JSON.parse(readFileSync(metaPath(id), 'utf-8')) as Meeting
  } catch {
    return null
  }
}

export function writeMeeting(meeting: Meeting): void {
  mkdirSync(meetingDir(meeting.id), { recursive: true })
  writeFileSync(metaPath(meeting.id), JSON.stringify(meeting, null, 2))
}

export function listMeetings(): MeetingListItem[] {
  const root = meetingsRoot()
  const items: MeetingListItem[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const m = readMeeting(entry.name)
    if (!m) continue
    items.push({
      id: m.id,
      title: m.title,
      createdAt: m.createdAt,
      durationMs: m.durationMs,
      mode: m.mode,
      stage: m.stage,
      progress: m.progress,
      error: m.error,
      tldr: m.summary?.tldr,
      ...(m.tags?.length ? { tags: m.tags } : {})
    })
  }
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return items
}

/** fingerprints of everything already imported, so a re-import can skip them */
export function existingImportKeys(): Set<string> {
  const keys = new Set<string>()
  for (const entry of readdirSync(meetingsRoot(), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const key = readMeeting(entry.name)?.importKey
    if (key) keys.add(key)
  }
  return keys
}

export function deleteMeeting(id: string): void {
  // more of it may be recording right now: that goes too
  const s = sessions.get(id)
  if (s) closeSession(s)
  rmSync(meetingDir(id), { recursive: true, force: true })
}


// ---------------------------------------------------------------------------
// Live recording sessions: PCM chunks stream in over IPC and append to a raw
// file; on finish we wrap it in a WAV header for Whisper and store the
// compressed webm alongside for playback. The webm also streams to disk as
// it records, and session.json says what is recording, so a crash or power
// cut leaves enough behind to rebuild the meeting (recoverOrphanedRecordings).
//
// A session either records a new meeting or carries on one that stopped (a
// resume). A resume records into a part folder, resume-<n>, inside the
// meeting's own. When it stops, its audio is joined onto the end of the
// meeting's and the folder keeps what the pipeline needs to transcribe it
// and append the result: part.json, whisper-input.wav, energy.json.
// ---------------------------------------------------------------------------

interface RecSession {
  id: string
  mode: RecordingMode
  startedAt: string
  /** where its files go: the meeting's folder, or a resume part's */
  dir: string
  pcmStream: WriteStream
  pcmBytes: number
  /** the playback webm as it records, for crash recovery only */
  webmStream: WriteStream
  live: LiveTranscriber | null
  /** a name typed while recording; wins over the calendar event's */
  title?: string
  /** set when this session carries on a meeting that had stopped */
  part?: { n: number; baseMs: number }
}

/** what session.json holds, beside the audio of a recording in progress */
interface SessionFile {
  mode: RecordingMode
  startedAt: string
  title?: string
}

/** a resume part that has stopped and waits for the pipeline to append it */
export interface PendingPart {
  n: number
  dir: string
  /** where it starts on the meeting's clock */
  offsetMs: number
  durationMs: number
  /** the key its live transcript is kept under while it catches up */
  key: string
}

const PART_WEBM = 'audio.part.webm'
const SAMPLE_RATE = 16000
/** 16-bit mono at 16kHz */
const BYTES_PER_MS = (SAMPLE_RATE * 2) / 1000
/** a stopped recording can be carried on for this long */
const RESUME_WINDOW_MS = 12 * 60 * 60 * 1000

const sessions = new Map<string, RecSession>()

/**
 * Live transcribers still working through their backlog after the recording
 * stopped, by meeting id (or partKey for a resume part). Stopping hands the
 * transcriber over instead of waiting on it, so the next meeting can start
 * recording right away; the pipeline collects the transcript with
 * collectLiveTranscript.
 */
const catchingUp = new Map<string, LiveTranscriber>()

/** whether any recording session is live (used to suppress record nudges) */
export function hasActiveRecording(): boolean {
  return sessions.size > 0
}

/**
 * The live recording, if any: when it started on the meeting's clock (a
 * resume counts the part before it) and any name typed for it. The tray
 * shows it.
 */
export function activeRecording(): { id: string; startedAt: string; title?: string } | null {
  const s = sessions.values().next().value
  if (!s) return null
  const start = new Date(s.startedAt).getTime() - (s.part?.baseMs ?? 0)
  const title = s.title ?? (s.part ? readMeeting(s.id)?.title : undefined)
  return { id: s.id, startedAt: new Date(start).toISOString(), title }
}

/** name the recording while it is still going */
export function setRecordingTitle(id: string, title: string): void {
  const s = sessions.get(id)
  if (!s) return
  s.title = title.trim().slice(0, 200) || undefined
  writeSessionFile(s)
}

function writeSessionFile(s: RecSession): void {
  const body: SessionFile = { mode: s.mode, startedAt: s.startedAt, ...(s.title ? { title: s.title } : {}) }
  try {
    writeFileSync(join(s.dir, 'session.json'), JSON.stringify(body))
  } catch {
    // recovery falls back to a placeholder name
  }
}

function readSessionFile(dir: string): SessionFile | null {
  try {
    const s = JSON.parse(readFileSync(join(dir, 'session.json'), 'utf-8')) as SessionFile
    return s && (s.mode === 'virtual' || s.mode === 'in-person') ? s : null
  } catch {
    return null
  }
}

function broadcastLive(id: string, segments: TranscriptSegment[], transcribedMs: number): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('rec:live', { id, segments, transcribedMs })
  }
}

/** open the files and live transcriber for a session and register it */
function openSession(
  id: string,
  dir: string,
  mode: RecordingMode,
  now: Date,
  vocab: string,
  part?: RecSession['part']
): RecSession {
  const pcmStream = createWriteStream(join(dir, 'raw.pcm'))
  const webmStream = createWriteStream(join(dir, PART_WEBM))
  // a write that fails (disk full, the folder gone) must not take the app
  // down; for the webm, the in-memory copy still saves at the end
  pcmStream.on('error', (err) => console.error('Recording audio could not be written', err))
  webmStream.on('error', () => {})

  // transcribe as we go when the engine is available, so the transcript is
  // essentially ready the moment the recording stops
  const settings = getSettings()
  const engine = engineStatus(settings.whisperModel)
  const base = part?.baseMs ?? 0
  const live: LiveTranscriber | null =
    engine.binaryReady && engine.modelReady
      ? new LiveTranscriber({
          dir,
          model: settings.whisperModel,
          onUpdate: (segs, ms) => {
            // only while it records: once stopped, nobody is watching
            if (sessions.get(id)?.live !== live) return
            // a resumed part shows on the meeting's clock
            const shown = base ? segs.map((s) => ({ ...s, from: s.from + base, to: s.to + base })) : segs
            broadcastLive(id, shown, ms + base)
          },
          transcribe: transcribeFile,
          liveThreads: liveThreads(),
          catchUpThreads: defaultThreads(),
          vocab,
          // its own session is gone once it stops, so any left are other meetings
          otherRecordingLive: () => sessions.size > 0
        })
      : null

  const s: RecSession = { id, mode, startedAt: now.toISOString(), dir, pcmStream, pcmBytes: 0, webmStream, live, part }
  sessions.set(id, s)
  writeSessionFile(s)
  return s
}

export function beginRecording(mode: RecordingMode): string {
  const now = new Date()
  const id = `${now.toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`
  mkdirSync(meetingDir(id), { recursive: true })
  const settings = getSettings()
  const { live } = openSession(id, meetingDir(id), mode, now, vocabularyPrompt(settings.vocabulary))

  // the calendar event (if any) adds its invitees and title words to the
  // hints; the first chunk is cut 20-30s in, so this normally lands before it
  if (live && settings.hasCalendar && settings.vocabFromCalendar) {
    findLiveEvent(now.toISOString())
      .then(async (event) => {
        if (!event || !sessions.has(id)) return
        const invited = await inviteesOf(event)
        if (sessions.has(id)) live.setVocab(meetingPrompt(settings.vocabulary, invited.names, event.title))
      })
      .catch(() => {})
  }
  return id
}

function partDir(id: string, n: number): string {
  return join(meetingDir(id), `resume-${n}`)
}

/** the key a part's live transcript catches up under */
function partKey(id: string, n: number): string {
  return `${id}#${n}`
}

/** numbers of the meeting's resume part folders, oldest first */
function partNumbers(id: string): number[] {
  try {
    return readdirSync(meetingDir(id), { withFileTypes: true })
      .map((e) => (e.isDirectory() ? /^resume-(\d+)$/.exec(e.name) : null))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => Number(m[1]))
      .sort((a, b) => a - b)
  } catch {
    return []
  }
}

/** resumed parts that stopped and wait to be transcribed and appended, oldest first */
export function pendingParts(id: string): PendingPart[] {
  const out: PendingPart[] = []
  for (const n of partNumbers(id)) {
    const dir = partDir(id, n)
    try {
      const p = JSON.parse(readFileSync(join(dir, 'part.json'), 'utf-8')) as { offsetMs: number; durationMs: number }
      out.push({ n, dir, offsetMs: p.offsetMs, durationMs: p.durationMs, key: partKey(id, n) })
    } catch {
      // still recording, or not recovered yet
    }
  }
  return out
}

/** whether the meeting has a resumed part recording or still to be appended */
function hasParts(id: string): boolean {
  return partNumbers(id).length > 0
}

const BUSY: MeetingStage[] = ['recorded', 'transcribing', 'identifying', 'summarizing']

/**
 * Whether a meeting can be recorded into some more, and from where. Only a
 * recording made on this PC, whose audio is still here, and that stopped
 * within the last 12 hours (resuming is for a meeting that is still going).
 */
export function resumeCheck(id: string): ResumeCheck {
  const m = readMeeting(id)
  if (!m) return { ok: false, reason: 'This meeting no longer exists.' }
  if (m.mode === 'imported' || m.source === 'phone') {
    return { ok: false, reason: 'Only meetings recorded on a PC can be resumed.' }
  }
  const audio = findAudio(id)
  if (!m.hasAudio || !audio || audio.endsWith('.m4a')) {
    return { ok: false, reason: "This meeting's recording isn't on this PC." }
  }
  if (Date.now() - (Date.parse(m.createdAt) + m.durationMs) > RESUME_WINDOW_MS) {
    return { ok: false, reason: 'Only recordings from the last 12 hours can be resumed.' }
  }
  if (retrans.has(id)) return { ok: false, reason: 'This meeting is being re-transcribed. Try again once that finishes.' }
  return { ok: true, mode: m.mode, baseMs: m.durationMs, title: m.title }
}

/**
 * Carry on recording a meeting that stopped. The notes so far go back into
 * the notes box to carry on from. Throws with a reason when it can't.
 */
export function resumeRecording(id: string): { id: string; baseMs: number } {
  const check = resumeCheck(id)
  if (!check.ok) throw new Error(check.reason)
  if (sessions.size > 0) throw new Error('Another recording is running. Stop it first.')
  const m = readMeeting(id)!
  const numbers = partNumbers(id)
  const n = (numbers.length ? numbers[numbers.length - 1] : 0) + 1
  mkdirSync(partDir(id, n), { recursive: true })
  stashNotes(id, m.notes ?? '')
  const settings = getSettings()
  const vocab = settings.vocabFromCalendar
    ? meetingPrompt(settings.vocabulary, m.attendees ?? [], m.title)
    : vocabularyPrompt(settings.vocabulary)
  openSession(id, partDir(id, n), check.mode, new Date(), vocab, { n, baseMs: check.baseMs })
  return { id, baseMs: check.baseMs }
}

export function appendPcm(id: string, chunk: Buffer): void {
  const s = sessions.get(id)
  if (!s) return
  s.pcmStream.write(chunk)
  s.pcmBytes += chunk.length
  s.live?.feed(chunk)
}

/** the playback recording as it records, kept only in case the app dies */
export function appendWebmChunk(id: string, chunk: Buffer): void {
  sessions.get(id)?.webmStream.write(chunk)
}

function wavHeader(dataBytes: number): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + dataBytes, 4)
  h.write('WAVE', 8)
  h.write('fmt ', 12)
  h.writeUInt32LE(16, 16) // PCM chunk size
  h.writeUInt16LE(1, 20) // PCM format
  h.writeUInt16LE(1, 22) // mono
  h.writeUInt32LE(SAMPLE_RATE, 24)
  h.writeUInt32LE(SAMPLE_RATE * 2, 28) // byte rate (16-bit mono)
  h.writeUInt16LE(2, 32) // block align
  h.writeUInt16LE(16, 34) // bits per sample
  h.write('data', 36)
  h.writeUInt32LE(dataBytes, 40)
  return h
}

function endStream(stream: WriteStream): Promise<void> {
  return new Promise<void>((resolve, reject) =>
    stream.end((err: NodeJS.ErrnoException | null | undefined) => (err ? reject(err) : resolve()))
  )
}

function closeSession(s: RecSession): void {
  s.live?.abort()
  s.pcmStream.destroy()
  s.webmStream.destroy()
  sessions.delete(s.id)
}

export async function finishRecording(
  id: string,
  webm: Buffer,
  durationMs: number,
  energy: EnergySample[] | null
): Promise<Meeting> {
  const s = sessions.get(id)
  if (!s) throw new Error(`No active recording session ${id}`)
  sessions.delete(id)

  await endStream(s.pcmStream)
  await endStream(s.webmStream).catch(() => {})

  if (s.part) {
    const meeting = await sealPart(id, s.part.n, {
      webm,
      pcmBytes: s.pcmBytes,
      energy,
      title: s.title,
      fallbackMs: durationMs
    })
    if (s.live) {
      s.live.end()
      catchingUp.set(partKey(id, s.part.n), s.live)
    }
    return meeting
  }

  // raw.pcm -> whisper-input.wav (prepend header, then stream-copy)
  const rawPath = join(meetingDir(id), 'raw.pcm')
  await pcmToWav(rawPath, wavPath(id), s.pcmBytes)
  rmSync(rawPath, { force: true })

  writeFileSync(audioPath(id), webm)
  rmSync(join(s.dir, PART_WEBM), { force: true })
  rmSync(join(s.dir, 'session.json'), { force: true })
  if (energy && energy.length > 0) {
    writeFileSync(energyPath(id), JSON.stringify(energy))
  }

  // the live transcript may still be catching up (a slow machine, a long
  // meeting); the pipeline waits for it in the background, and falls back to
  // whole-file transcription when it failed
  if (s.live) {
    s.live.end()
    catchingUp.set(id, s.live)
  }

  const when = new Date(s.startedAt)
  const meeting: Meeting = {
    id,
    title: s.title || defaultTitle(when, s.mode),
    createdAt: s.startedAt,
    durationMs,
    mode: s.mode,
    stage: 'recorded',
    hasAudio: true,
    notes: collectNotes(id)
  }
  writeMeeting(meeting)
  return meeting
}

/** write beside, then rename over, so a crash never leaves half a recording */
function writeAtomic(file: string, data: Buffer): void {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, data)
  try {
    renameSync(tmp, file)
  } catch {
    // the player holding it open on Windows: write in place
    writeFileSync(file, data)
    rmSync(tmp, { force: true })
  }
}

/** a wav with more 16kHz PCM (from another wav) on the end */
async function appendWav(wav: string, more: string): Promise<void> {
  const oldBytes = Math.max(0, statSync(wav).size - 44)
  const moreBytes = Math.max(0, statSync(more).size - 44)
  const tmp = `${wav}.tmp`
  const out = createWriteStream(tmp)
  out.write(wavHeader(oldBytes + moreBytes))
  for (const [file, bytes] of [
    [wav, oldBytes],
    [more, moreBytes]
  ] as const) {
    if (bytes === 0) continue
    await new Promise<void>((resolve, reject) => {
      const rd = createReadStream(file, { start: 44, end: 44 + bytes - 1 })
      rd.on('error', reject)
      rd.on('end', resolve)
      rd.pipe(out, { end: false })
    })
  }
  await endStream(out)
  try {
    renameSync(tmp, wav)
  } catch {
    writeFileSync(wav, readFileSync(tmp))
    rmSync(tmp, { force: true })
  }
}

/**
 * Join a stopped part's audio onto the end of the meeting's and say where it
 * starts. A webm meeting takes the part's webm; a recovered one (wav) takes
 * its PCM. When they can't be joined, the playback keeps what it had and the
 * transcript still lands after it.
 */
async function joinPartAudio(
  id: string,
  webm: Buffer | null,
  partWav: string,
  fallbackMs: number
): Promise<{ offsetMs: number; durationMs: number }> {
  const audio = findAudio(id)
  const partBytes = Math.max(0, statSync(partWav).size - 44)
  if (audio?.endsWith('.webm') && webm) {
    try {
      const joined = appendWebm(readFileSync(audio), webm)
      writeAtomic(audio, joined.data)
      return { offsetMs: joined.offsetMs, durationMs: joined.durationMs - joined.offsetMs }
    } catch (err) {
      console.error('Could not join the resumed recording onto the meeting audio', err)
    }
  } else if (audio?.endsWith('.wav')) {
    const offsetMs = Math.max(0, statSync(audio).size - 44) / BYTES_PER_MS
    await appendWav(audio, partWav)
    return { offsetMs, durationMs: partBytes / BYTES_PER_MS }
  }
  const m = readMeeting(id)
  return { offsetMs: m?.durationMs ?? 0, durationMs: partBytes ? partBytes / BYTES_PER_MS : fallbackMs }
}

/**
 * A resumed part has stopped (or was rescued after a crash): its audio joins
 * the meeting's, and part.json marks it ready for the pipeline to transcribe
 * and append. The meeting takes the new length, the notes and any name typed
 * meanwhile, and shows as processing.
 */
async function sealPart(
  id: string,
  n: number,
  p: { webm: Buffer | null; pcmBytes: number; energy: EnergySample[] | null; title?: string; fallbackMs: number }
): Promise<Meeting> {
  const dir = partDir(id, n)
  const partWav = join(dir, 'whisper-input.wav')
  await pcmToWav(join(dir, 'raw.pcm'), partWav, p.pcmBytes)
  if (p.energy && p.energy.length > 0) writeFileSync(join(dir, 'energy.json'), JSON.stringify(p.energy))

  const placed = await joinPartAudio(id, p.webm, partWav, p.fallbackMs)
  writeFileSync(join(dir, 'part.json'), JSON.stringify(placed))
  // raw.pcm goes last: until part.json is written, a crash leaves it for
  // recovery to seal the part again
  rmSync(join(dir, 'raw.pcm'), { force: true })
  rmSync(join(dir, PART_WEBM), { force: true })
  rmSync(join(dir, 'session.json'), { force: true })

  const m = readMeeting(id)
  if (!m) throw new Error('This meeting was deleted while it recorded.')
  const busy = BUSY.includes(m.stage)
  const next: Meeting = {
    ...m,
    title: p.title || m.title,
    durationMs: Math.round(placed.offsetMs + placed.durationMs),
    notes: collectNotes(id),
    // already processing: the pipeline picks the part up when it gets there
    ...(busy ? {} : { stage: 'recorded' as const, progress: undefined, error: undefined })
  }
  writeMeeting(next)
  return next
}

/** a title the user gave it, as opposed to the "Meeting · Oct 20, 2:30 PM" placeholder */
export function hasUserTitle(m: Meeting): boolean {
  return !/^(Virtual meeting|Imported meeting|Meeting|Recovered recording) · /.test(m.title)
}

/** whether a stopped recording's (or resumed part's) live transcript is still being collected */
export function isCatchingUp(key: string): boolean {
  return catchingUp.has(key)
}

/**
 * Wait for a stopped recording's live transcript to finish (by meeting id,
 * or a part's key). Null when there is none, or it failed or heard nothing;
 * the pipeline then transcribes the whole file.
 */
export async function collectLiveTranscript(
  key: string,
  onProgress: (percent: number) => void
): Promise<TranscriptSegment[] | null> {
  const live = catchingUp.get(key)
  if (!live) return null
  try {
    const result = await live.drained(onProgress)
    return result && result.length > 0 ? result : null
  } finally {
    catchingUp.delete(key)
  }
}

/** the part is in the transcript: its folder goes */
export function removePart(part: PendingPart): void {
  catchingUp.get(part.key)?.abort()
  catchingUp.delete(part.key)
  rmSync(part.dir, { recursive: true, force: true })
}

export async function pcmToWav(rawPath: string, dest: string, bytes: number): Promise<void> {
  const wav = createWriteStream(dest)
  wav.write(wavHeader(bytes))
  await new Promise<void>((resolve, reject) => {
    const rd = createReadStream(rawPath)
    rd.on('error', reject)
    wav.on('error', reject)
    wav.on('finish', resolve)
    rd.pipe(wav)
  })
}

/**
 * Attribute transcript segments to "me" (mic) or "them" (system audio) using
 * the per-source loudness timeline captured while recording (by default the
 * meeting's; a resumed part keeps its own). When tinydiarize marked speaker
 * turns, whole turns are labeled from their aggregate energy, which is far
 * more stable than per-segment labeling.
 */
export function labelSpeakers(id: string, segments: TranscriptSegment[], path = energyPath(id)): void {
  if (!existsSync(path)) return
  try {
    const samples = JSON.parse(readFileSync(path, 'utf-8')) as EnergySample[]

    // group segments into speaker turns; without turn markers every segment
    // is its own group, which is the old per-segment behavior
    const groups: TranscriptSegment[][] = []
    let current: TranscriptSegment[] = []
    for (const seg of segments) {
      current.push(seg)
      if (seg.turn) {
        groups.push(current)
        current = []
      }
    }
    if (current.length) groups.push(current)

    for (const group of groups) {
      const from = group[0].from
      const to = group[group.length - 1].to
      let mic = 0
      let sys = 0
      let n = 0
      for (const smp of samples) {
        if (smp.t >= from && smp.t <= to) {
          mic += smp.mic
          sys += smp.sys
          n++
        }
      }
      if (n === 0 || mic + sys < 0.01) continue
      const speaker = mic >= sys ? 'me' : 'them'
      for (const seg of group) seg.speaker = speaker
    }
  } catch {
    // unreadable timeline: ship the transcript unlabeled
  }
  rmSync(path, { force: true })
}

/** a recording rescued at startup, with when it was cut off */
export interface RecoveredRecording {
  meeting: Meeting
  /** epoch ms of the last audio written */
  endedAt: number
  /** a resumed part, joined onto a meeting that already existed */
  part: boolean
}

/**
 * Salvage recordings orphaned by a crash or power loss: the raw PCM and the
 * webm stream to disk while recording, so a meeting folder with raw.pcm but
 * no meeting.json can still be played and transcribed, and a resumed part
 * cut off the same way still joins its meeting.
 */
export async function recoverOrphanedRecordings(): Promise<RecoveredRecording[]> {
  const recovered: RecoveredRecording[] = []
  for (const entry of readdirSync(meetingsRoot(), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const id = entry.name
    if (sessions.has(id)) continue
    try {
      if (existsSync(metaPath(id))) {
        for (const n of partNumbers(id)) {
          const r = await recoverPart(id, n)
          if (r) recovered.push(r)
        }
        continue
      }
      const r = await recoverMeeting(id)
      if (r) recovered.push(r)
    } catch (err) {
      console.error('Could not recover recording', id, err)
    }
  }
  return recovered
}

/** the webm written as it recorded, made whole; null if it wasn't kept or nothing survived */
function salvagePartWebm(dir: string): ReturnType<typeof salvageWebm> {
  const file = join(dir, PART_WEBM)
  try {
    return existsSync(file) ? salvageWebm(readFileSync(file)) : null
  } catch {
    return null
  }
}

async function recoverMeeting(id: string): Promise<RecoveredRecording | null> {
  const dir = meetingDir(id)
  const rawPath = join(dir, 'raw.pcm')
  if (!existsSync(rawPath)) return null
  const st = statSync(rawPath)
  const bytes = st.size
  if (bytes < 32000) {
    // under a second of audio: nothing worth saving
    rmSync(dir, { recursive: true, force: true })
    return null
  }
  const session = readSessionFile(dir)

  // playable audio: the webm it was writing, made whole, or else a wav of the PCM
  const webm = salvagePartWebm(dir)
  if (webm) writeFileSync(audioPath(id), webm.data)
  else await pcmToWav(rawPath, join(dir, 'audio.wav'), bytes)
  await pcmToWav(rawPath, wavPath(id), bytes)
  rmSync(rawPath, { force: true })
  rmSync(join(dir, PART_WEBM), { force: true })
  rmSync(join(dir, 'session.json'), { force: true })

  const createdAt = session?.startedAt ?? dateFromId(id) ?? statSync(dir).mtime.toISOString()
  const when = new Date(createdAt)
  const meeting: Meeting = {
    id,
    title:
      session?.title ||
      `Recovered recording · ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`,
    createdAt,
    durationMs: Math.round(webm ? webm.durationMs : bytes / BYTES_PER_MS),
    mode: session?.mode ?? 'in-person',
    stage: 'recorded',
    hasAudio: true,
    notes: collectNotes(id)
  }
  writeMeeting(meeting)
  return { meeting, endedAt: st.mtimeMs, part: false }
}

/** a resumed part whose recording was cut off: join what it got onto its meeting */
async function recoverPart(id: string, n: number): Promise<RecoveredRecording | null> {
  const dir = partDir(id, n)
  // stopped properly and waiting for the pipeline
  if (existsSync(join(dir, 'part.json'))) return null
  const rawPath = join(dir, 'raw.pcm')
  const st = existsSync(rawPath) ? statSync(rawPath) : null
  if (!st || st.size < 32000) {
    // under a second: drop it, keeping any notes typed meanwhile
    rmSync(dir, { recursive: true, force: true })
    const m = readMeeting(id)
    const notes = collectNotes(id)
    if (m && notes !== undefined && notes !== m.notes) writeMeeting({ ...m, notes })
    return null
  }
  const session = readSessionFile(dir)
  const webm = salvagePartWebm(dir)
  const meeting = await sealPart(id, n, {
    webm: webm?.data ?? null,
    pcmBytes: st.size,
    energy: null,
    title: session?.title,
    fallbackMs: st.size / BYTES_PER_MS
  })
  return { meeting, endedAt: st.mtimeMs, part: true }
}

function dateFromId(id: string): string | null {
  const m = id.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/)
  if (!m) return null
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`
}

// ---------------------------------------------------------------------------
// Re-transcription: the renderer decodes the saved audio back to 16kHz PCM
// (the main process has no decoder) and streams it here, then the normal
// pipeline runs on the rebuilt whisper-input.wav.
// ---------------------------------------------------------------------------

const retrans = new Map<string, { stream: WriteStream; bytes: number }>()

export function beginRetranscribe(id: string): boolean {
  const meeting = readMeeting(id)
  if (!meeting || sessions.has(id) || catchingUp.has(id) || retrans.has(id) || hasParts(id)) return false
  const stream = createWriteStream(join(meetingDir(id), 'retrans.pcm'))
  retrans.set(id, { stream, bytes: 0 })
  return true
}

export function appendRetranscribePcm(id: string, chunk: Buffer): void {
  const r = retrans.get(id)
  if (!r) return
  r.stream.write(chunk)
  r.bytes += chunk.length
}

/** Seal the PCM into the whisper wav and clear the old transcript; the caller runs the pipeline. */
export async function finishRetranscribe(id: string): Promise<Meeting | null> {
  const r = retrans.get(id)
  if (!r) return null
  retrans.delete(id)
  await new Promise<void>((resolve, reject) =>
    r.stream.end((err: NodeJS.ErrnoException | null | undefined) => (err ? reject(err) : resolve()))
  )
  const rawPath = join(meetingDir(id), 'retrans.pcm')
  if (r.bytes < 32000) {
    rmSync(rawPath, { force: true })
    throw new Error('The decoded audio was under a second long; nothing to transcribe.')
  }
  await pcmToWav(rawPath, wavPath(id), r.bytes)
  rmSync(rawPath, { force: true })
  const meeting = readMeeting(id)
  if (!meeting) return null
  const next: Meeting = { ...meeting, transcript: undefined, stage: 'recorded', progress: undefined, error: undefined }
  writeMeeting(next)
  return next
}

export function cancelRetranscribe(id: string): void {
  const r = retrans.get(id)
  if (!r) return
  r.stream.destroy()
  retrans.delete(id)
  rmSync(join(meetingDir(id), 'retrans.pcm'), { force: true })
}

export function cancelRecording(id: string): void {
  const s = sessions.get(id)
  if (s) closeSession(s)
  if (s?.part) {
    // discarding what was recorded since resuming: the meeting keeps what it had
    rmSync(s.dir, { recursive: true, force: true })
    rmSync(notesPath(id), { force: true })
    return
  }
  // never a meeting that already exists
  if (!s && existsSync(metaPath(id))) return
  rmSync(meetingDir(id), { recursive: true, force: true })
}

function defaultTitle(when: Date, mode: RecordingMode): string {
  const date = when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return `${mode === 'virtual' ? 'Virtual meeting' : 'Meeting'} · ${date}, ${time}`
}
