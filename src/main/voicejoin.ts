import type { Meeting, TranscriptSegment, VoiceMeta } from '../shared/types'

// ---------------------------------------------------------------------------
// The voice engine's results as the app keeps them, and the pure arithmetic
// on them: putting voices onto transcript lines, and joining a resumed
// recording's voices onto the meeting's. Nothing here touches Electron or
// the disk, so it is tested on its own (tests/voicejoin.test.ts).
// ---------------------------------------------------------------------------

export interface VoicePrint {
  voice: number
  seconds: number
  cleanSeconds: number
  embedding: number[] | null
}

/** what the engine reports for a 16 kHz WAV; times in seconds from its start */
export interface VoiceResult {
  durationSec: number
  model: string
  segments: { start: number; end: number; voice: number }[]
  voices: VoicePrint[]
}

/** a meeting's voices.json */
export interface MeetingPrints {
  model: string
  voices: VoicePrint[]
}

export interface NameMatch {
  name: string
  distance: number
  strong: boolean
}

// The engine joins a long meeting's 20-minute blocks by voiceprint with these
// same cuts (src/voice/worker.ts); a resumed part is joined the same way.
/** two voices this close are the same person (different speakers measured >= 0.44) */
const SAME_VOICE = 0.4
/** a short, noisy voice may join a bigger one this close */
const SAME_VOICE_LOOSE = 0.55
/** speech a voice needs before its voiceprint is trusted on its own */
const RELIABLE_SEC = 4

export function normalize(v: ArrayLike<number>): number[] {
  let s = 0
  for (let i = 0; i < v.length; i++) s += v[i] * v[i]
  const n = Math.sqrt(s) || 1
  return Array.from(v, (x) => x / n)
}

export function distance(a: number[], b: number[]): number {
  let dot = 0
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i]
  return 1 - dot
}

export function isPlaceholder(name: string | undefined): boolean {
  return !name || /^speaker \d+$/i.test(name.trim())
}

function overlapMs(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
}

/**
 * Give each line the voice that talks most over it; a line the engine heard
 * no speech in borrows the nearest voice within a breath, else has none.
 * Changes the lines in place.
 */
export function assignVoices(
  lines: TranscriptSegment[],
  diar: { from: number; to: number; voice: number }[]
): void {
  for (const seg of lines) {
    const totals = new Map<number, number>()
    for (const d of diar) {
      const o = overlapMs(seg.from, seg.to, d.from, d.to)
      if (o > 0) totals.set(d.voice, (totals.get(d.voice) ?? 0) + o)
    }
    let voice: number | undefined
    let best = 0
    for (const [v, ms] of totals) {
      if (ms > best) {
        best = ms
        voice = v
      }
    }
    if (voice === undefined) {
      let nearest = 1500
      for (const d of diar) {
        const gap = d.to < seg.from ? seg.from - d.to : d.from > seg.to ? d.from - seg.to : 0
        if (gap < nearest) {
          nearest = gap
          voice = d.voice
        }
      }
    }
    if (voice === undefined) delete seg.voice
    else seg.voice = voice
  }
}

/**
 * On a call, the voice whose lines are mostly on your microphone is yours:
 * the one with the biggest share over 60%, among the voices given.
 */
export function micVoice(lines: TranscriptSegment[], candidates: number[]): number | null {
  let mine: number | null = null
  let bestShare = 0.6
  for (const v of candidates) {
    let me = 0
    let all = 0
    for (const seg of lines) {
      if (seg.voice !== v) continue
      const ms = seg.to - seg.from
      all += ms
      if (seg.speaker === 'me') me += ms
    }
    if (all > 0 && me / all > bestShare) {
      bestShare = me / all
      mine = v
    }
  }
  return mine
}

const round = (n: number): number => Math.round(n * 1000) / 1000

/**
 * Put the voices of a resumed part, found by an engine run on the part's
 * audio alone, onto the meeting. A part's voice that sounds like one the
 * meeting already has is that voice, with its name; the rule is the one the
 * engine uses to join a long meeting's blocks. Any other is a new voice,
 * named the usual way: your microphone on a call, a strong match in the
 * voiceprint library, or the next "Speaker N".
 *
 * Only the part's lines (from offsetMs on) are labeled; the lines before it
 * and the names already given stay as they are. The transcript must already
 * have the part's lines appended.
 */
export function joinPartVoices(
  meeting: Pick<Meeting, 'mode' | 'transcript' | 'voices'>,
  earlier: MeetingPrints | null,
  part: VoiceResult,
  offsetMs: number,
  /** the voiceprint library's best guess for a new voice, if it has one */
  match: (print: VoicePrint) => NameMatch | null
): { transcript: TranscriptSegment[]; voices: Record<string, VoiceMeta>; prints: MeetingPrints } {
  const transcript: TranscriptSegment[] = (meeting.transcript ?? []).map((s) => ({ ...s }))
  const voices: Record<string, VoiceMeta> = { ...(meeting.voices ?? {}) }

  // the meeting's voices so far; prints from another model can't be compared
  interface Pooled {
    voice: number
    seconds: number
    cleanSeconds: number
    embedding: number[] | null
    /** clean-speech-weighted sum of the normalized prints, and its direction */
    sum: number[] | null
    centroid: number[] | null
    grew: boolean
  }
  const pool: Pooled[] = (earlier && earlier.model === part.model ? earlier.voices : []).map((v) => {
    const n = v.embedding ? normalize(v.embedding) : null
    const w = Math.max(v.cleanSeconds, 1e-3)
    return { ...v, sum: n ? n.map((x) => x * w) : null, centroid: n, grew: false }
  })

  // new voices are numbered after every number the meeting already uses
  let next = 0
  for (const v of pool) next = Math.max(next, v.voice + 1)
  for (const k of Object.keys(voices)) next = Math.max(next, Number(k) + 1)
  for (const s of transcript) if (s.voice !== undefined) next = Math.max(next, s.voice + 1)

  // biggest voices first, so a short fragment joins a real person
  const order = [...part.voices].sort((a, b) => b.cleanSeconds - a.cleanSeconds || a.voice - b.voice)
  const voiceOf = new Map<number, number>()
  for (const pv of order) {
    const emb = pv.embedding ? normalize(pv.embedding) : null
    let best: Pooled | null = null
    let bestD = Infinity
    if (emb) {
      for (const p of pool) {
        if (!p.centroid) continue
        const d = distance(emb, p.centroid)
        if (d < bestD) {
          bestD = d
          best = p
        }
      }
    }
    const cut = pv.cleanSeconds >= RELIABLE_SEC ? SAME_VOICE : SAME_VOICE_LOOSE
    if (!best || bestD >= cut) {
      best = { voice: next++, seconds: 0, cleanSeconds: 0, embedding: null, sum: null, centroid: null, grew: false }
      pool.push(best)
    }
    best.seconds += pv.seconds
    best.cleanSeconds += pv.cleanSeconds
    best.grew = true
    if (emb) {
      const w = Math.max(pv.cleanSeconds, 1e-3)
      best.sum = best.sum ? best.sum.map((x, i) => x + emb[i] * w) : emb.map((x) => x * w)
      best.centroid = normalize(best.sum)
    }
    voiceOf.set(pv.voice, best.voice)
  }

  // the part's lines go to its voices, on the meeting's clock and numbering
  const diar = part.segments.map((s) => ({
    from: s.start * 1000 + offsetMs,
    to: s.end * 1000 + offsetMs,
    voice: voiceOf.get(s.voice) ?? s.voice
  }))
  const lines = transcript.filter((s) => s.from >= offsetMs)
  assignVoices(lines, diar)

  // a voice that grew keeps its name and counts its new speech
  for (const p of pool) {
    const meta = voices[String(p.voice)]
    if (p.grew && meta) voices[String(p.voice)] = { ...meta, seconds: Math.round(p.seconds) }
  }

  // a voice heard in the part with no name yet is named, in order of appearance
  const unnamed: number[] = []
  for (const s of lines) {
    if (s.voice !== undefined && !voices[String(s.voice)] && !unnamed.includes(s.voice)) unnamed.push(s.voice)
  }
  const mine = meeting.mode === 'virtual' ? micVoice(lines, unnamed) : null
  let placeholder = 0
  for (const meta of Object.values(voices)) {
    const n = /^speaker (\d+)$/i.exec(meta.name.trim())
    if (n) placeholder = Math.max(placeholder, Number(n[1]))
  }
  for (const v of unnamed) {
    const p = pool.find((x) => x.voice === v)!
    const meta: VoiceMeta = { name: '', seconds: Math.round(p.seconds) }
    const found = p.centroid
      ? match({ voice: v, seconds: p.seconds, cleanSeconds: p.cleanSeconds, embedding: p.centroid })
      : null
    if (v === mine) {
      meta.name = 'me'
      meta.source = 'mic'
    } else if (found?.strong) {
      meta.name = found.name
      meta.source = 'voice'
      meta.match = { name: found.name, distance: found.distance, strong: true }
    } else {
      meta.name = `Speaker ${++placeholder}`
      if (found) meta.match = { name: found.name, distance: found.distance, strong: false }
    }
    voices[String(v)] = meta
  }

  // relabel the part's lines: your microphone's stay yours, the rest follow their voice
  for (const seg of lines) {
    if (seg.speaker === 'me' || seg.voice === undefined) continue
    const meta = voices[String(seg.voice)]
    if (meta) seg.speaker = meta.name
  }

  const prints: MeetingPrints = {
    model: part.model,
    voices: pool
      .map((p) => ({
        voice: p.voice,
        seconds: round(p.seconds),
        cleanSeconds: round(p.cleanSeconds),
        embedding: p.grew
          ? p.centroid && p.centroid.map((x) => Math.round(x * 1e5) / 1e5)
          : p.embedding
      }))
      .sort((a, b) => a.voice - b.voice)
  }
  return { transcript, voices, prints }
}
