import { useCallback, useEffect, useRef, useState } from 'react'
import type { Meeting, VoiceMeta } from '../../../shared/types'
import { TAG_COLORS } from '../../../shared/tags'
import { CLAUDE_FALLBACK, CLAUDE_FAMILIES, type ClaudeLineup } from '../../../shared/claudeModels'
import {
  BackIcon,
  ChevronIcon,
  DueEditor,
  formatDuration,
  formatWhen,
  isOverdue,
  MenuButton,
  OwnerEditor,
  StageBadge,
  useConfirm,
  useMenu
} from '../ui'
import { parseDueDate } from '../../../shared/dates'
import { ClickupPushDialog } from '../ClickupPush'
import { exportFilename, followUpEmail, meetingToMarkdown, summaryToMarkdown } from '../markdown'
import { identifyMeetingVoices, retranscribeMeeting } from '../retranscribe'
import {
  EditableList,
  EditableText,
  InstructionsDialog,
  NotesView,
  TagRow
} from '../MeetingExtras'

/**
 * Who was in the room: edit the meeting's participant list by hand (directory
 * names suggested) or pull it from the calendar event the recording matched.
 */
function AttendeesDialog({
  meeting,
  suggestions,
  onSaved,
  onClose
}: {
  meeting: Meeting
  suggestions: string[]
  onSaved: (m: Meeting) => void
  onClose: () => void
}): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  const [names, setNames] = useState<string[]>(meeting.attendees ?? [])
  const [draft, setDraft] = useState('')
  const [pulling, setPulling] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  const has = (n: string): boolean => names.some((x) => x.toLowerCase() === n.toLowerCase())
  const options = suggestions.filter((s) => s !== 'Me' && !has(s))

  function add(raw: string): void {
    const fresh = raw
      .split(',')
      .map((n) => n.trim())
      .filter((n) => n && !has(n))
    if (fresh.length > 0) setNames([...names, ...fresh])
    setDraft('')
  }

  async function pullFromCalendar(): Promise<void> {
    setPulling(true)
    setNote(null)
    const found = await window.scribe.meetings.attendeesFromCalendar(meeting.id)
    setPulling(false)
    if (!found || found.names.length === 0) {
      setNote(
        found?.eventTitle
          ? `“${found.eventTitle}” is on your calendar at this time, but Outlook’s calendar link doesn’t say who’s invited, and no invitation email for it is in your mail folder.`
          : 'No calendar event or invitation email matches this meeting’s time.'
      )
      return
    }
    const fresh = found.names.filter((n) => !has(n))
    setNames([...names, ...fresh])
    const source = found.from === 'email' ? 'the invitation email' : 'the invite'
    setNote(fresh.length > 0 ? `Added ${fresh.length} from ${source}.` : 'Already all listed.')
  }

  async function save(): Promise<void> {
    const pending = draft.trim() // typed but not yet added still counts
    const final = pending ? [...names, ...pending.split(',').map((n) => n.trim())] : names
    const updated = await window.scribe.meetings.setAttendees(meeting.id, final)
    if (updated) onSaved(updated)
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className="confirm person-edit"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <h3>Participants</h3>
        {names.length > 0 && (
          <div className="att-chips">
            {names.map((n) => (
              <span className="att-chip" key={n}>
                {n}
                <button
                  type="button"
                  className="att-chip-x"
                  onClick={() => setNames(names.filter((x) => x !== n))}
                  aria-label={`Remove ${n}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <label className="pd-field">
          <span>Add a person (comma for several)</span>
          <input
            className="text-input"
            list="att-people"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.trim()) {
                e.preventDefault()
                add(draft)
              }
            }}
            placeholder="Start typing a directory name…"
            autoFocus
          />
          <datalist id="att-people">
            {options.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        {note && <p className="field-note">{note}</p>}
        <div className="confirm-actions">
          <button
            type="button"
            className="btn btn-ghost pd-remove"
            onClick={pullFromCalendar}
            disabled={pulling}
          >
            {pulling ? 'Checking…' : 'From calendar invite'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}

function Collapse({
  label,
  meta,
  topic = false,
  defaultOpen = true,
  children
}: {
  label: string
  meta?: string
  topic?: boolean
  defaultOpen?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="section">
      <button
        className={`collapse-head ${topic ? 'topic' : ''}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className={`chevron ${open ? 'open' : ''}`} aria-hidden="true">
          <ChevronIcon />
        </span>
        {label}
        {meta && <span className="collapse-count">{meta}</span>}
      </button>
      {open && <div className="collapse-body">{children}</div>}
    </section>
  )
}

export interface PlayerControl {
  seek: (ms: number, andPlay?: boolean) => void
}

/** Recordings past this size keep streaming instead of being held in memory.
 *  Only a recovered WAV from a very long meeting gets anywhere near it. */
const MAX_BUFFERED_BYTES = 200 * 1024 * 1024

function AudioPlayer({
  src,
  fallbackMs,
  control,
  onTimeMs
}: {
  src: string
  fallbackMs: number
  control?: React.MutableRefObject<PlayerControl | null>
  onTimeMs?: (ms: number) => void
}): React.JSX.Element {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(fallbackMs / 1000)
  const [rate, setRate] = useState(1)
  /** what the <audio> element actually plays: a blob: URL once it is loaded */
  const [source, setSource] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  /** a seek asked for before the element was ready to take it */
  const pendingSeek = useRef<{ seconds: number; play: boolean } | null>(null)
  const scrubbing = useRef(false)
  const scrubTo = useRef(0)
  const reportedSec = useRef(-1)

  // The recording is a local file, but a custom protocol looks like the network
  // to the media element: every seek aborts the in-flight response and refetches,
  // and a MediaRecorder webm carries no cue index, so landing one seek takes
  // several of those round trips. That is the stall that reads as buffering.
  // Reading the file once into a blob makes playback and every later seek
  // memory-local, with no request to abort halfway through.
  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    setSource(null)
    setFailed(false)
    setTime(0)
    reportedSec.current = -1
    void (async () => {
      try {
        const res = await fetch(src)
        if (!res.ok) throw new Error(`recording fetch failed: ${res.status}`)
        // the headers land before the body does, so an oversized recording is
        // waved through to streaming without ever being read into memory
        const total = Number(res.headers.get('Content-Length'))
        if (Number.isFinite(total) && total > MAX_BUFFERED_BYTES) {
          void res.body?.cancel()
          if (!cancelled) setSource(src)
          return
        }
        const blob = await res.blob()
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setSource(url)
      } catch (err) {
        // streaming plays from the start but seeks badly, so say why it
        // happened rather than leaving a mysteriously sticky player
        console.warn('recording could not be buffered; falling back to streaming', err)
        if (!cancelled) setSource(src)
      }
    })()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [src])

  const seekTo = useCallback((seconds: number, andPlay: boolean): void => {
    setTime(seconds)
    const a = audioRef.current
    // readyState 0 means the file has not been opened yet, and assigning
    // currentTime there is dropped on the floor — hold it until metadata lands
    if (!a || a.readyState === 0) {
      pendingSeek.current = { seconds, play: andPlay }
      return
    }
    a.currentTime = seconds
    // play() rejects when a pause or another seek interrupts it; that is normal
    if (andPlay) void a.play().catch(() => {})
  }, [])

  useEffect(() => {
    if (!control) return
    control.current = { seek: (ms, andPlay = true) => seekTo(ms / 1000, andPlay) }
    return () => {
      control.current = null
    }
  }, [control, seekTo])

  // Dragging the slider fires a change per pixel. Each one used to be a seek,
  // so a single drag asked the file for dozens of positions at once and the
  // player spent the rest of the drag catching up. Commit on release instead.
  useEffect(() => {
    const release = (): void => {
      if (!scrubbing.current) return
      scrubbing.current = false
      const a = audioRef.current
      // a click that never moved the thumb should not nudge the playhead
      if (a && Math.abs(a.currentTime - scrubTo.current) < 0.2) return
      seekTo(scrubTo.current, false)
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [seekTo])

  // Recordings may lack a duration header (MediaRecorder quirk), and probing
  // the file end for it stalls playback on long files. The app already knows
  // the exact duration from the recording session, so fallbackMs is
  // authoritative; only trust the media element when it reports a real,
  // larger value.
  function onLoadedMetadata(): void {
    const a = audioRef.current
    if (!a) return
    if (isFinite(a.duration) && a.duration > fallbackMs / 1000) {
      setDuration(a.duration)
    }
    a.playbackRate = rate
    const pending = pendingSeek.current
    if (pending) {
      pendingSeek.current = null
      a.currentTime = pending.seconds
      if (pending.play) void a.play().catch(() => {})
    }
  }

  function toggle(): void {
    const a = audioRef.current
    if (!a || !source) return
    if (a.paused) {
      // if the playhead is parked at the end (post-scan or after finishing),
      // start from the beginning instead of silently doing nothing
      if (a.ended || (isFinite(a.duration) && a.duration > 0 && a.currentTime >= a.duration - 0.1)) {
        a.currentTime = 0
        setTime(0)
      }
      void a.play().catch(() => {})
    } else {
      a.pause()
    }
  }

  function cycleRate(): void {
    const next = rate === 1 ? 1.25 : rate === 1.25 ? 1.5 : rate === 1.5 ? 2 : 1
    setRate(next)
    if (audioRef.current) audioRef.current.playbackRate = next
  }

  const loading = source === null
  return (
    <div className="player">
      <audio
        ref={audioRef}
        src={source ?? undefined}
        preload="auto"
        onLoadedMetadata={onLoadedMetadata}
        onTimeUpdate={() => {
          // the slider owns the position mid-drag
          if (scrubbing.current) return
          const t = audioRef.current?.currentTime ?? 0
          setTime(t)
          // the transcript highlights by the second, and the parent re-renders
          // the whole meeting page on every report — so report once a second
          const sec = Math.floor(t)
          if (sec !== reportedSec.current) {
            reportedSec.current = sec
            onTimeMs?.(t * 1000)
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          const e = audioRef.current?.error
          console.error(`recording playback failed: code=${e?.code} ${e?.message ?? ''}`)
          setFailed(true)
        }}
      />
      <button
        className="player-btn"
        onClick={toggle}
        disabled={loading || failed}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="5" y="4" width="5" height="16" rx="1.5" />
            <rect x="14" y="4" width="5" height="16" rx="1.5" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15a1 1 0 0 0 1.5.87l13-7.5a1 1 0 0 0 0-1.74l-13-7.5A1 1 0 0 0 7 4.5Z" />
          </svg>
        )}
      </button>
      <span className="player-time">
        {formatDuration(time * 1000)} / {formatDuration(duration * 1000)}
      </span>
      {failed ? (
        <span className="player-note" role="status">
          This recording could not be played.
        </span>
      ) : (
        <input
          className="player-seek"
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(time, duration)}
          disabled={loading}
          onPointerDown={() => {
            scrubbing.current = true
            scrubTo.current = time
          }}
          onChange={(e) => {
            const t = Number(e.target.value)
            setTime(t)
            scrubTo.current = t
            // a drag commits on release; keyboard and click-to-position seek now
            if (!scrubbing.current) seekTo(t, false)
          }}
          aria-label="Seek"
        />
      )}
      <button
        className="player-btn player-rate"
        onClick={cycleRate}
        disabled={loading || failed}
        aria-label="Playback speed"
      >
        {rate}×
      </button>
    </div>
  )
}

export function MeetingView({
  id,
  focusMs,
  recordingId,
  onResume,
  onShowRecording,
  onBack,
  onDeleted,
  onOpenSeries
}: {
  id: string
  /** transcript moment to scroll to and highlight (from an Ask citation) */
  focusMs?: number
  /** the meeting recording right now, if any */
  recordingId: string | null
  /** carry on recording this meeting; rejects with a reason to show */
  onResume: (id: string) => Promise<void>
  onShowRecording: () => void
  onBack: () => void
  onDeleted: () => void
  onOpenSeries: (title: string) => void
}): React.JSX.Element {
  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const [flashIdx, setFlashIdx] = useState<number | null>(null)
  const flashRef = useRef<HTMLDivElement>(null)
  const [transcriptToggled, setTranscriptToggled] = useState<boolean | null>(null)
  const [copied, setCopied] = useState(false)
  const [exportedTo, setExportedTo] = useState<string | null>(null)
  const [emailDraft, setEmailDraft] = useState<{ subject: string; body: string } | null>(null)
  const [knownOwners, setKnownOwners] = useState<string[]>([])
  const [hasApiKey, setHasApiKey] = useState(false)
  const [autoSummarize, setAutoSummarize] = useState(true)
  /** voice recognition is switched on and its engine downloaded */
  const [voiceReady, setVoiceReady] = useState(false)
  const [voiceOn, setVoiceOn] = useState(false)
  const [voicePhase, setVoicePhase] = useState<string | null>(null)
  const [voiceRunError, setVoiceRunError] = useState<string | null>(null)
  const [aiProvider, setAiProvider] = useState<'claude' | 'openai'>('claude')
  const [hasClickup, setHasClickup] = useState(false)
  const [pushIdx, setPushIdx] = useState<number | null>(null)
  const [identifying, setIdentifying] = useState(false)
  /** the decoding phase of a re-transcription, before the pipeline takes over */
  const [retranscribing, setRetranscribing] = useState<string | null>(null)
  const [retranscribeError, setRetranscribeError] = useState<string | null>(null)
  const [identifyError, setIdentifyError] = useState<string | null>(null)
  const [editingAttendees, setEditingAttendees] = useState(false)
  const [playheadMs, setPlayheadMs] = useState(-1)
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [transcriptEdited, setTranscriptEdited] = useState(false)
  const cancelEditRef = useRef(false)
  const playerRef = useRef<PlayerControl | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [confirmEl, confirm] = useConfirm()
  const [seriesCount, setSeriesCount] = useState(0)
  const [editingSummary, setEditingSummary] = useState(false)
  const [instructionsOpen, setInstructionsOpen] = useState(false)
  const [standingInstructions, setStandingInstructions] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)

  useEffect(() => {
    setSeriesCount(0)
    window.scribe.series.siblings(id).then((sibs) => setSeriesCount(sibs.length))
  }, [id, meeting?.title]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    Promise.all([window.scribe.settings.get(), window.scribe.actions.list()]).then(
      ([settings, items]) => {
        // resolved canonical names, not the raw strings meetings arrived with
        const seen = items.flatMap((i) => i.owners).filter((o) => o !== 'Me')
        setKnownOwners(['Me', ...[...new Set([...settings.people, ...seen])].sort()])
        setHasApiKey(settings.aiReady)
        setAutoSummarize(settings.autoSummarize)
        setVoiceOn(settings.voiceId)
        if (settings.voiceId) {
          window.scribe.voice.status().then((st) => setVoiceReady(st.ready))
        }
        setAiProvider(settings.aiProvider)
        setHasClickup(settings.hasClickup)
        setStandingInstructions(settings.summaryInstructions)
      }
    )
  }, [id])

  useEffect(() => {
    window.scribe.meetings.get(id).then(setMeeting)
    return window.scribe.meetings.onUpdated((m) => {
      if (m.id === id) setMeeting(m)
    })
  }, [id])

  // a synced meeting's recording can live only on the PC that made it
  const [audioHere, setAudioHere] = useState(true)
  useEffect(() => {
    if (!meeting?.hasAudio) return
    window.scribe.meetings.audioHere(meeting.id).then(setAudioHere)
  }, [meeting])

  // a recording that stopped recently (on this PC) can be carried on
  const [resumable, setResumable] = useState(false)
  const [resuming, setResuming] = useState(false)
  const [resumeError, setResumeError] = useState<string | null>(null)
  useEffect(() => {
    setResumeError(null)
    if (!meeting || meeting.mode === 'imported' || !meeting.hasAudio) {
      setResumable(false)
      return
    }
    let live = true
    window.scribe.rec
      .canResume(meeting.id)
      .then((c) => live && setResumable(c.ok))
      .catch(() => live && setResumable(false))
    return () => {
      live = false
    }
  }, [meeting?.id, meeting?.mode, meeting?.hasAudio, meeting?.durationMs, recordingId]) // eslint-disable-line react-hooks/exhaustive-deps

  // jump to the cited moment when opened from an Ask citation
  const transcriptLoaded = (meeting?.transcript?.length ?? 0) > 0
  useEffect(() => {
    if (focusMs === undefined || !meeting?.transcript?.length) return
    const t = meeting.transcript
    let idx = t.findIndex((s) => focusMs < s.to)
    if (idx < 0) idx = t.length - 1
    setFlashIdx(idx)
    if (meeting.hasAudio) playerRef.current?.seek(focusMs, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMs, meeting?.id, transcriptLoaded])

  useEffect(() => {
    if (flashIdx !== null) {
      requestAnimationFrame(() => flashRef.current?.scrollIntoView({ block: 'center' }))
    }
  }, [flashIdx])

  // Escape returns to the library (unless typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement
      // an open dialog or Ask panel owns Escape (they close themselves)
      if (document.querySelector('dialog[open]') || document.querySelector('.askw-panel')) return
      if (e.key === 'Escape' && target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
        onBack()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])

  if (!meeting) return <></>

  const working =
    meeting.stage === 'transcribing' ||
    meeting.stage === 'identifying' ||
    meeting.stage === 'summarizing' ||
    meeting.stage === 'recorded'

  async function rename(): Promise<void> {
    const next = titleRef.current?.value ?? ''
    if (meeting && next.trim() && next !== meeting.title) {
      const updated = await window.scribe.meetings.rename(meeting.id, next)
      if (updated) setMeeting(updated)
    }
  }

  async function copySummary(): Promise<void> {
    if (!meeting) return
    await navigator.clipboard.writeText(summaryToMarkdown(meeting))
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  async function exportMd(): Promise<void> {
    if (!meeting) return
    const path = await window.scribe.meetings.exportMarkdown(
      exportFilename(meeting),
      meetingToMarkdown(meeting)
    )
    if (path) {
      setExportedTo(path)
      setTimeout(() => setExportedTo(null), 4000)
    }
  }

  async function resume(): Promise<void> {
    if (!meeting || resuming) return
    setResuming(true)
    setResumeError(null)
    try {
      await onResume(meeting.id)
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Could not resume the recording.')
    } finally {
      setResuming(false)
    }
  }

  async function retranscribe(): Promise<void> {
    if (!meeting || retranscribing) return
    const sure = await confirm({
      title: 'Re-transcribe this meeting?',
      body: 'The audio is run through the transcription engine again with the model chosen in Settings. The current transcript is replaced; the summary is rewritten afterwards if auto-summarize is on.',
      confirmLabel: 'Re-transcribe'
    })
    if (!sure) return
    setRetranscribeError(null)
    setRetranscribing('Starting…')
    try {
      await retranscribeMeeting(meeting.id, setRetranscribing)
    } catch (err) {
      setRetranscribeError(err instanceof Error ? err.message : 'Re-transcription failed.')
    } finally {
      setRetranscribing(null)
    }
  }

  async function identifyVoices(): Promise<void> {
    if (!meeting || voicePhase) return
    setVoiceRunError(null)
    setVoicePhase('Starting…')
    try {
      await identifyMeetingVoices(meeting.id, setVoicePhase)
      const fresh = await window.scribe.meetings.get(meeting.id)
      if (fresh) {
        setMeeting(fresh)
        if (fresh.summary && !fresh.voiceError) setTranscriptEdited(true)
      }
    } catch (err) {
      setVoiceRunError(err instanceof Error ? err.message : 'Voice recognition failed.')
    } finally {
      setVoicePhase(null)
    }
  }

  async function remove(): Promise<void> {
    const sure = await confirm({
      title: `Delete “${meeting?.title}”?`,
      body: 'Audio, transcript, and summary will be removed. This cannot be undone.',
      confirmLabel: 'Delete meeting',
      danger: true
    })
    if (!sure || !meeting) return
    await window.scribe.meetings.delete(meeting.id)
    onDeleted()
  }

  const transcriptOpen = transcriptToggled ?? (focusMs !== undefined || !meeting.summary)
  // people offered when assigning a transcript speaker label to a real person
  const speakerChoices = [...new Set([...knownOwners, ...(meeting.attendees ?? [])])]

  async function saveSegmentEdit(): Promise<void> {
    const idx = editIdx
    setEditIdx(null)
    if (cancelEditRef.current) {
      cancelEditRef.current = false
      return
    }
    if (idx === null || !meeting?.transcript?.[idx]) return
    const original = meeting.transcript[idx].text
    if (editDraft.trim() === original.trim()) return
    // an emptied line is a delete — confirm it like one
    if (!editDraft.trim()) {
      removeSegments(idx, idx)
      return
    }
    const updated = await window.scribe.meetings.editSegment(meeting.id, idx, editDraft)
    if (updated) {
      setMeeting(updated)
      setTranscriptEdited(true)
    }
  }

  async function removeSegments(from: number, to: number): Promise<void> {
    if (!meeting) return
    const count = to - from + 1
    const sure = await confirm({
      title: count === 1 ? 'Delete this transcript line?' : `Delete ${count} transcript lines?`,
      body:
        (count === 1
          ? 'The line is removed from the transcript.'
          : 'Everything from this line to the end of the transcript is removed.') +
        ' The audio recording is not changed. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true
    })
    if (!sure) return
    const updated = await window.scribe.meetings.deleteSegments(meeting.id, from, to)
    if (updated) {
      setMeeting(updated)
      setTranscriptEdited(true)
    }
  }

  /** play from a moment (a note's stamp) and show the transcript line there */
  function jumpTo(ms: number): void {
    const t = meeting?.transcript
    if (t?.length) {
      let idx = t.findIndex((s) => ms < s.to)
      if (idx < 0) idx = t.length - 1
      setTranscriptToggled(true)
      setFlashIdx(idx)
    }
    if (meeting?.hasAudio) playerRef.current?.seek(ms)
  }

  async function copyLink(): Promise<void> {
    if (!meeting) return
    await navigator.clipboard.writeText(await window.scribe.nav.meetingUrl(meeting.id))
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 1800)
  }

  async function editSummary(
    patch: Parameters<typeof window.scribe.meetings.editSummary>[1]
  ): Promise<void> {
    if (!meeting) return
    const updated = await window.scribe.meetings.editSummary(meeting.id, patch)
    if (updated) setMeeting(updated)
  }

  async function regenerate(model?: string, label?: string, instructions?: string): Promise<void> {
    if (!meeting) return
    const edited = !!meeting.summaryEdited
    // the instructions dialog already warned about hand edits
    if (!instructions) {
      const sure = await confirm({
        title: 'Rewrite the summary from the transcript?',
        body:
          (edited ? 'You have edited this summary by hand, and those edits will be replaced. ' : '') +
          'Owner assignments and checked-off action items will be reset.' +
          (label ? ` This run uses ${label}.` : ''),
        confirmLabel: 'Regenerate',
        danger: edited
      })
      if (!sure) return
    }
    setEditingSummary(false)
    window.scribe.meetings.resummarize(meeting.id, model, instructions)
  }

  const audible = meeting.hasAudio && audioHere
  const linkable = audible
  const hasContent = !!meeting.summary || (meeting.transcript?.length ?? 0) > 0
  const recordingHere = recordingId === meeting.id
  const showResume = resumable && !recordingHere
  const speakerColors = speakerColorMap(meeting.transcript)

  return (
    <div className="main-narrow">
      <div className="detail-head">
        <button className="back-link" onClick={onBack}>
          <BackIcon /> All meetings
        </button>
        <div className="title-row">
          <input
            ref={titleRef}
            className="detail-title"
            key={meeting.title}
            defaultValue={meeting.title}
            onBlur={rename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
            aria-label="Meeting title"
            title="Click to rename"
          />
          <button
            className="btn btn-ghost icon-btn"
            title="Rename meeting"
            aria-label="Rename meeting"
            onClick={() => {
              titleRef.current?.focus()
              titleRef.current?.select()
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            </svg>
          </button>
        </div>
        <div className="detail-meta">
          <span>{formatWhen(meeting.createdAt)}</span>
          <span>{formatDuration(meeting.durationMs)}</span>
          <span>
            {meeting.mode === 'virtual'
              ? 'virtual'
              : meeting.mode === 'imported'
                ? 'imported'
                : 'in person'}
          </span>
          <button
            className="att-edit"
            onClick={() => setEditingAttendees(true)}
            title={
              meeting.attendees && meeting.attendees.length > 0
                ? `${meeting.attendees.join(', ')} (click to edit)`
                : 'Set who was in this meeting'
            }
          >
            {meeting.attendees && meeting.attendees.length > 0 ? (
              <>
                with {meeting.attendees.slice(0, 3).join(', ')}
                {meeting.attendees.length > 3 ? ` +${meeting.attendees.length - 3}` : ''}
              </>
            ) : (
              <>+ participants</>
            )}
          </button>
          {seriesCount > 0 && (
            <button
              className="series-chip"
              onClick={() => onOpenSeries(meeting.title)}
              title="See this series: decisions over time and everything still open"
            >
              Series · {seriesCount + 1} meetings
            </button>
          )}
          <StageBadge stage={meeting.stage} progress={meeting.progress} />
        </div>
        <TagRow meeting={meeting} onSaved={setMeeting} />
        {(hasContent || showResume) && (
          <div className="toolbar-row">
            {showResume && (
              <button
                className="btn"
                onClick={resume}
                disabled={resuming || recordingId !== null}
                title={
                  recordingId !== null
                    ? 'Stop the current recording first'
                    : 'Carry on recording this meeting. The new audio and transcript are added to the end, and the summary is rewritten to cover all of it.'
                }
              >
                <span className="resume-dot" aria-hidden="true" />
                {resuming ? 'Starting…' : 'Resume recording'}
              </button>
            )}
            {meeting.summary && (
              <button className="btn" onClick={copySummary}>
                {copied ? 'Copied ✓' : 'Copy summary'}
              </button>
            )}
            {meeting.summary && (
              <button
                className="btn"
                title="Draft a recap to copy into an email"
                onClick={() => setEmailDraft(emailDraft ? null : followUpEmail(meeting))}
              >
                Follow-up email
              </button>
            )}
            {meeting.summary && (
              <button
                className={`btn ${editingSummary ? 'btn-primary' : ''}`}
                onClick={() => setEditingSummary(!editingSummary)}
                title="Fix wording, add or remove points; edits save as you go"
              >
                {editingSummary ? 'Done editing' : 'Edit summary'}
              </button>
            )}
            {meeting.summary && meeting.transcript && meeting.transcript.length > 0 && (
              <RegenerateButton
                provider={aiProvider}
                onRegenerate={(model, label) => regenerate(model, label)}
                onInstructions={() => setInstructionsOpen(true)}
              />
            )}
            {hasContent && (
              <MenuButton
                label="More"
                items={[
                  { label: 'Export Markdown', onSelect: exportMd },
                  {
                    label: 'Copy link',
                    onSelect: copyLink,
                    title: 'A link that opens this meeting in Rowan AIO. Paste it into OneNote, a task, or a chat to yourself.'
                  }
                ]}
              />
            )}
            {linkCopied && (
              <span className="field-note ok" role="status">
                Link copied
              </span>
            )}
            {exportedTo && (
              <span className="field-note ok" role="status">
                Saved to {exportedTo}
              </span>
            )}
          </div>
        )}
      </div>

      {emailDraft && (
        <EmailDraft
          draft={emailDraft}
          attendees={meeting.attendees ?? []}
          onChange={setEmailDraft}
          onClose={() => setEmailDraft(null)}
        />
      )}

      {recordingHere && (
        <div className="stage-banner">
          <span className="resume-dot live" aria-hidden="true" />
          <span className="stage-banner-text">
            Recording more of this meeting. It is added to the end when you stop.
          </span>
          <span className="stage-banner-actions">
            <button className="btn" onClick={onShowRecording}>
              Back to the recording
            </button>
          </span>
        </div>
      )}
      {resumeError && (
        <div className="stage-banner error" role="alert">
          {resumeError}
        </div>
      )}

      {audible && (
        <AudioPlayer
          src={`scribe-media://${meeting.id}`}
          fallbackMs={meeting.durationMs}
          control={playerRef}
          onTimeMs={setPlayheadMs}
        />
      )}
      {meeting.hasAudio && !audioHere && (
        <p className="opt-desc audio-elsewhere">
          The recording is on the PC that made it. Recent recordings sync between your PCs; this
          one is older than the window set in Settings → Sync, or is still on its way.
        </p>
      )}

      {working && (
        <ProcessingSteps
          stage={meeting.stage}
          progress={meeting.progress}
          voices={(voiceOn && voiceReady && meeting.hasAudio) || meeting.stage === 'identifying'}
          summarize={hasApiKey && (autoSummarize || meeting.stage === 'summarizing')}
        />
      )}

      {retranscribing && (
        <div className="stage-banner">
          <span className="spinner" aria-hidden="true" />
          {retranscribing}
        </div>
      )}
      {retranscribeError && !retranscribing && (
        <div className="stage-banner error" role="alert">
          {retranscribeError}
        </div>
      )}

      {meeting.stage === 'uploaded' && (
        <div className="stage-banner">
          <span className="stage-banner-text">
            Recorded on your phone. This PC transcribes it as soon as the recording has downloaded
            {meeting.claimedBy ? ' (one of your PCs has already taken it)' : ''}.
          </span>
        </div>
      )}

      {meeting.stage === 'error' && !retranscribing && (
        <div className="stage-banner error" role="alert">
          <span className="stage-banner-text">{meeting.error ?? 'Processing failed.'}</span>
          <span className="stage-banner-actions">
            <button className="btn" onClick={() => window.scribe.meetings.retry(meeting.id)}>
              Try again
            </button>
            {audible && (
              <button
                className="btn"
                onClick={retranscribe}
                title="Decode the saved recording and run the transcription engine on it again"
              >
                Re-transcribe from audio
              </button>
            )}
          </span>
        </div>
      )}

      {meeting.stage === 'transcript-only' && meeting.transcript && (
        <div className="stage-banner">
          {meeting.error
            ? `Summary failed: ${meeting.error}`
            : 'Transcript is ready. Add a Claude API key in Settings to generate summaries.'}
          <button className="btn" onClick={() => window.scribe.meetings.resummarize(meeting.id)}>
            Summarize now
          </button>
        </div>
      )}

      {editingSummary && (
        <div className="stage-banner sum-edit-banner">
          Editing the summary. Changes save as you go; regenerating later asks before it replaces
          your edits.
          <button className="btn" onClick={() => setEditingSummary(false)}>
            Done editing
          </button>
        </div>
      )}

      {meeting.summary && (
        <Collapse label="TL;DR">
          {editingSummary ? (
            <EditableText
              value={meeting.summary.tldr}
              placeholder="A one to three sentence recap"
              onSave={(tldr) => editSummary({ tldr })}
            />
          ) : (
            <p className="tldr">{meeting.summary.tldr}</p>
          )}
        </Collapse>
      )}

      {(meeting.notes || meeting.stage === 'ready' || meeting.stage === 'transcript-only') && (
        <Collapse label="Your notes" defaultOpen={!!meeting.notes}>
          <NotesEditor
            meeting={meeting}
            onSaved={setMeeting}
            onSeek={linkable || (meeting.transcript?.length ?? 0) > 0 ? jumpTo : undefined}
          />
        </Collapse>
      )}

      {meeting.summary && (
        <>
          {meeting.summary.actionItems.length > 0 && (
            <Collapse
              label="Action items"
              meta={(() => {
                const n = meeting.summary.actionItems.length
                const listed = meeting.summary.actionItems.filter((a) => a.tracked).length
                return listed ? `${n} · ${listed} on your list` : `${n}`
              })()}
            >
              <div className="action-list">
                {meeting.summary.actionItems.map((a, i) => (
                  <div
                    className={`action-item ${a.done ? 'done' : ''} ${a.dismissed ? 'dismissed' : ''}`}
                    key={i}
                  >
                    {editingSummary ? (
                      <ActionTaskEdit
                        task={a.task}
                        onSave={async (text) => {
                          const updated = await window.scribe.actions.setTask(meeting.id, i, text)
                          if (updated) setMeeting(updated)
                        }}
                      />
                    ) : (
                      <span className="action-task">{a.task}</span>
                    )}
                    {a.dismissed && <span className="action-state">Dismissed</span>}
                    {!a.dismissed && a.done && <span className="action-state">Done</span>}
                    <OwnerEditor
                      owner={a.owner}
                      suggestions={knownOwners}
                      onSave={async (owner) => {
                        const updated = await window.scribe.actions.setOwner(meeting.id, i, owner)
                        if (updated) setMeeting(updated)
                        if (owner && !knownOwners.includes(owner)) {
                          setKnownOwners([...knownOwners, owner])
                        }
                      }}
                    />
                    <DueEditor
                      due={a.due}
                      dueDate={a.dueDate ?? parseDueDate(a.due, meeting.createdAt) ?? undefined}
                      edited={!!a.dueDate}
                      overdue={isOverdue({
                        dueDate: a.dueDate ?? parseDueDate(a.due, meeting.createdAt) ?? undefined,
                        done: a.done
                      })}
                      onSave={async (iso) => {
                        const updated = await window.scribe.actions.setDue(meeting.id, i, iso)
                        if (updated) setMeeting(updated)
                      }}
                    />
                    {a.clickupUrl ? (
                      <a
                        className="cu-pushed"
                        href={a.clickupUrl}
                        target="_blank"
                        rel="noreferrer"
                        title="Open the ClickUp task"
                      >
                        In ClickUp ↗
                      </a>
                    ) : (
                      hasClickup && (
                        <button
                          className="btn btn-ghost cu-push-btn"
                          onClick={() => setPushIdx(i)}
                          title="Create a ClickUp task from this item"
                        >
                          → ClickUp
                        </button>
                      )
                    )}
                    <button
                      className={`btn track-btn ${a.tracked ? 'on' : ''}`}
                      aria-pressed={!!a.tracked}
                      onClick={async () => {
                        const updated = await window.scribe.actions.setState(meeting.id, i, { tracked: !a.tracked })
                        if (updated) setMeeting(updated)
                      }}
                      title={
                        a.tracked
                          ? 'On your Action items list. Click to take it off (it stays here)'
                          : 'Follow this on your Action items list'
                      }
                    >
                      {a.tracked ? '✓ On my list' : '+ Add to my list'}
                    </button>
                  </div>
                ))}
              </div>
            </Collapse>
          )}

          {(meeting.summary.decisions.length > 0 || editingSummary) && (
            <Collapse label="Decisions">
              {editingSummary ? (
                <EditableList
                  items={meeting.summary.decisions}
                  addLabel="Add a decision"
                  onSave={(decisions) => editSummary({ decisions })}
                />
              ) : (
                <ul className="point-list">
                  {meeting.summary.decisions.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </Collapse>
          )}

          {(meeting.summary.openQuestions.length > 0 || editingSummary) && (
            <Collapse label="Open questions">
              {editingSummary ? (
                <EditableList
                  items={meeting.summary.openQuestions}
                  addLabel="Add a question"
                  onSave={(openQuestions) => editSummary({ openQuestions })}
                />
              ) : (
                <ul className="point-list">
                  {meeting.summary.openQuestions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              )}
            </Collapse>
          )}

          {meeting.summary.topics && meeting.summary.topics.length > 0 && (
            <Collapse
              label="Discussion"
              meta={`${meeting.summary.topics.length} ${meeting.summary.topics.length === 1 ? 'topic' : 'topics'}`}
            >
            {meeting.summary.topics.map((topic, ti) =>
              editingSummary ? (
                <section className="section" key={ti}>
                  <div className="collapse-head topic sum-topic-head">
                    <EditableText
                      value={topic.heading}
                      placeholder="Section heading (clear it and its notes to remove the section)"
                      onSave={(heading) =>
                        editSummary({
                          topics: meeting.summary!.topics!.map((t, j) =>
                            j === ti ? { ...t, heading } : t
                          )
                        })
                      }
                    />
                  </div>
                  <div className="collapse-body">
                    <EditableList
                      items={topic.notes}
                      addLabel="Add a note"
                      onSave={(notes) =>
                        editSummary({
                          topics: meeting.summary!.topics!.map((t, j) =>
                            j === ti ? { ...t, notes } : t
                          )
                        })
                      }
                    />
                  </div>
                </section>
              ) : (
                <Collapse label={topic.heading} topic key={ti}>
                  <ul className="point-list">
                    {topic.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </Collapse>
              )
            )}
            </Collapse>
          )}

          {editingSummary && meeting.summary.topics && (
            <button
              className="link-btn sum-add"
              onClick={() =>
                editSummary({
                  topics: [...meeting.summary!.topics!, { heading: 'New section', notes: [] }]
                })
              }
            >
              + Add a section
            </button>
          )}

          {!meeting.summary.topics && ((meeting.summary.keyPoints?.length ?? 0) > 0 || editingSummary) && (
            <Collapse label="Key points">
              {editingSummary ? (
                <EditableList
                  items={meeting.summary.keyPoints ?? []}
                  addLabel="Add a point"
                  onSave={(keyPoints) => editSummary({ keyPoints })}
                />
              ) : (
                <ul className="point-list">
                  {meeting.summary.keyPoints!.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
            </Collapse>
          )}
        </>
      )}

      {meeting.transcript && meeting.transcript.length > 0 && (
        <section className="section">
          <button
            className="collapse-head"
            onClick={() => setTranscriptToggled(!transcriptOpen)}
            aria-expanded={transcriptOpen}
          >
            <span className={`chevron ${transcriptOpen ? 'open' : ''}`} aria-hidden="true">
              <ChevronIcon />
            </span>
            Transcript
            <span className="collapse-count">{meeting.transcript.length} segments</span>
          </button>
          {transcriptOpen && (
            <div className="collapse-body">
              <div className="transcript-tools">
                {meeting.transcript.some((s) => s.speaker === 'me' || s.speaker === 'them') && (
                  <SpeakerNames meeting={meeting} onSaved={setMeeting} />
                )}
                {audible && (
                  <button
                    className="btn transcript-identify"
                    disabled={!!retranscribing || meeting.stage === 'transcribing'}
                    title="Run the transcription engine on the saved audio again, e.g. after switching to a better model in Settings"
                    onClick={retranscribe}
                  >
                    Re-transcribe
                  </button>
                )}
                {voiceOn && voiceReady && audible && (
                  <button
                    className="btn transcript-identify"
                    disabled={!!voicePhase || working || !!retranscribing}
                    title="Tell the voices apart on this machine and recognize the ones you have named before"
                    onClick={identifyVoices}
                  >
                    {voicePhase ?? (meeting.voices ? 'Re-identify voices' : 'Identify voices')}
                  </button>
                )}
                {hasApiKey && (
                  <button
                    className="btn transcript-identify"
                    disabled={identifying}
                    title={
                      meeting.voices
                        ? 'Name each voice from what people call each other and the voiceprint matches (uses your AI provider, costs a few cents)'
                        : 'Attribute lines to named speakers from conversational context (uses your AI provider, costs a few cents)'
                    }
                    onClick={async () => {
                      setIdentifying(true)
                      setIdentifyError(null)
                      try {
                        const updated = await window.scribe.meetings.identifySpeakers(meeting.id)
                        if (updated) setMeeting(updated)
                      } catch (err) {
                        setIdentifyError(
                          err instanceof Error ? err.message : 'Speaker identification failed.'
                        )
                      } finally {
                        setIdentifying(false)
                      }
                    }}
                  >
                    {identifying ? 'Identifying…' : 'Identify speakers'}
                  </button>
                )}
                {identifyError && (
                  <span className="field-note error" role="alert">
                    {identifyError}
                  </span>
                )}
                {(voiceRunError ?? meeting.voiceError) && !voicePhase && (
                  <span className="field-note error" role="alert">
                    Voice recognition: {voiceRunError ?? meeting.voiceError}
                  </span>
                )}
                {transcriptEdited && meeting.summary && (
                  <span className="field-note ok" role="status">
                    Transcript changed. Use Regenerate summary to update the notes.
                  </span>
                )}
              </div>
              <div className="transcript">
                {meeting.transcript.map((seg, i) => {
                  const prev = meeting.transcript![i - 1]
                  const showChip = seg.speaker && seg.speaker !== prev?.speaker
                  const label =
                    seg.speaker === 'me'
                      ? (meeting.speakerNames?.me ?? 'Me')
                      : seg.speaker === 'them'
                        ? (meeting.speakerNames?.them ?? 'Them')
                        : seg.speaker
                  const active = playheadMs >= seg.from && playheadMs < seg.to
                  const seekable = audible
                  return (
                    <div
                      className={`transcript-seg ${active ? 'active' : ''} ${seekable ? 'seekable' : ''} ${i === flashIdx ? 'cited' : ''}`}
                      ref={i === flashIdx ? flashRef : undefined}
                      key={i}
                      onClick={seekable ? () => playerRef.current?.seek(seg.from) : undefined}
                      title={seekable ? 'Play from here' : undefined}
                    >
                      <span className="transcript-time">{formatDuration(seg.from)}</span>
                      <span className="transcript-text">
                        {showChip && (
                          <SpeakerChip
                            speaker={seg.speaker!}
                            label={label!}
                            color={speakerColors.get(seg.speaker!)}
                            hint={voiceHint(seg.voice !== undefined ? meeting.voices?.[String(seg.voice)] : undefined)}
                            suggestions={speakerChoices}
                            onRename={async (to) => {
                              const updated = await window.scribe.meetings.renameSpeaker(
                                meeting.id,
                                seg.speaker!,
                                to
                              )
                              if (updated) setMeeting(updated)
                            }}
                          />
                        )}
                        {editIdx === i ? (
                          <textarea
                            className="text-input seg-edit-input"
                            autoFocus
                            value={editDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onBlur={saveSegmentEdit}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault()
                                ;(e.target as HTMLTextAreaElement).blur()
                              } else if (e.key === 'Escape') {
                                cancelEditRef.current = true
                                ;(e.target as HTMLTextAreaElement).blur()
                              }
                            }}
                            aria-label="Edit transcript line"
                          />
                        ) : (
                          seg.text
                        )}
                      </span>
                      {editIdx !== i && (
                        <span className="seg-tools" onClick={(e) => e.stopPropagation()}>
                          <button
                            className="seg-tool"
                            title="Edit this line"
                            onClick={() => {
                              setEditDraft(seg.text)
                              setEditIdx(i)
                            }}
                          >
                            ✎
                          </button>
                          <button
                            className="seg-tool"
                            title="Delete this line"
                            onClick={() => removeSegments(i, i)}
                          >
                            ✕
                          </button>
                          {i < meeting.transcript!.length - 1 && (
                            <button
                              className="seg-tool"
                              title="Delete from here to the end"
                              onClick={() => removeSegments(i, meeting.transcript!.length - 1)}
                            >
                              ✕↓
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="section danger-row">
        {meeting.hasAudio && meeting.transcript && meeting.transcript.length > 0 && (
          <button
            className="btn"
            title="Frees disk space; the transcript, summary, and Q&A stay"
            onClick={async () => {
              const sure = await confirm({
                title: 'Delete the audio recording?',
                body: 'The transcript, summary, and Q&A are kept. This frees disk space but the audio cannot be recovered.',
                confirmLabel: 'Delete audio',
                danger: true
              })
              if (!sure) return
              const updated = await window.scribe.meetings.deleteAudio(meeting.id)
              if (updated) setMeeting(updated)
            }}
          >
            Delete audio, keep notes
          </button>
        )}
        <button className="btn btn-danger" onClick={remove}>
          Delete meeting
        </button>
      </section>
      {confirmEl}
      {pushIdx !== null && meeting.summary?.actionItems[pushIdx] && (
        <ClickupPushDialog
          task={meeting.summary.actionItems[pushIdx].task}
          owner={meeting.summary.actionItems[pushIdx].owner}
          dueDate={
            meeting.summary.actionItems[pushIdx].dueDate ??
            parseDueDate(meeting.summary.actionItems[pushIdx].due, meeting.createdAt) ??
            null
          }
          meetingTitle={meeting.title}
          onDone={async (url) => {
            const updated = await window.scribe.actions.setClickupUrl(meeting.id, pushIdx, url)
            if (updated) setMeeting(updated)
            setPushIdx(null)
          }}
          onClose={() => setPushIdx(null)}
        />
      )}
      {editingAttendees && (
        <AttendeesDialog
          meeting={meeting}
          suggestions={speakerChoices}
          onSaved={setMeeting}
          onClose={() => setEditingAttendees(false)}
        />
      )}
      {instructionsOpen && (
        <InstructionsDialog
          standing={standingInstructions}
          edited={!!meeting.summaryEdited}
          onRun={(text) => regenerate(undefined, undefined, text)}
          onClose={() => setInstructionsOpen(false)}
        />
      )}
    </div>
  )
}

/**
 * What happens to a fresh recording, step by step: done steps ticked, the
 * current one spinning (with progress when there is any), later ones waiting.
 */
function ProcessingSteps({
  stage,
  progress,
  voices,
  summarize
}: {
  stage: Meeting['stage']
  progress?: number
  /** voice recognition runs on this meeting */
  voices: boolean
  summarize: boolean
}): React.JSX.Element {
  const pastTranscribing = stage === 'identifying' || stage === 'summarizing'
  const steps: { key: string; label: string; state: 'done' | 'now' | 'later'; progress?: number }[] = [
    {
      key: 'transcribe',
      label: 'Transcribing on this machine',
      state: pastTranscribing ? 'done' : 'now',
      progress: stage === 'transcribing' && typeof progress === 'number' ? progress : undefined
    }
  ]
  if (voices) {
    steps.push({
      key: 'voices',
      label: 'Identifying voices',
      state: stage === 'summarizing' ? 'done' : stage === 'identifying' ? 'now' : 'later',
      progress: stage === 'identifying' && typeof progress === 'number' ? progress : undefined
    })
  }
  if (summarize) {
    steps.push({
      key: 'summary',
      label: 'Writing the summary',
      state: stage === 'summarizing' ? 'now' : 'later'
    })
  }
  return (
    <div className="stage-banner proc-steps" aria-live="polite">
      <ol>
        {steps.map((s) => (
          <li key={s.key} className={`proc-step ${s.state}`}>
            <span className="proc-icon" aria-hidden="true">
              {s.state === 'done' ? '✓' : s.state === 'now' ? <span className="spinner" /> : '○'}
            </span>
            <span className="proc-label">
              {s.label}
              {s.progress !== undefined && <span className="proc-pct">{s.progress}%</span>}
            </span>
            {s.progress !== undefined && (
              <span className="progress-track proc-track">
                <span className="progress-fill" style={{ width: `${s.progress}%` }} />
              </span>
            )}
          </li>
        ))}
      </ol>
      <span className="opt-desc">You can leave this page; it carries on in the background.</span>
    </div>
  )
}

/** speaker dot colors: yours is the accent, others take the tag palette in order of first appearance */
function speakerColorMap(transcript: Meeting['transcript']): Map<string, string> {
  const colors = new Map<string, string>([['me', 'var(--accent)']])
  let next = 0
  for (const seg of transcript ?? []) {
    if (seg.speaker && !colors.has(seg.speaker)) {
      colors.set(seg.speaker, TAG_COLORS[next++ % TAG_COLORS.length])
    }
  }
  return colors
}

/** how a voice's name was settled, for the chip's tooltip */
function voiceHint(meta: VoiceMeta | undefined): string | undefined {
  if (!meta) return undefined
  switch (meta.source) {
    case 'mic':
      return 'Your voice, from your microphone'
    case 'you':
      return 'Named by you; this voice is remembered'
    case 'voice':
      return `Recognized by voice${meta.match ? ` (match ${Math.round((1 - meta.match.distance) * 100)}%)` : ''}`
    case 'ai':
      return 'Named by the AI from the conversation; rename it if that is wrong'
    default:
      return meta.match
        ? `Might be ${meta.match.name} by voice; rename to confirm`
        : 'A voice not heard before; rename it and Rowan will remember it'
  }
}

/** an action item's wording, editable while the summary is being edited */
function ActionTaskEdit({
  task,
  onSave
}: {
  task: string
  onSave: (text: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(task)
  useEffect(() => setDraft(task), [task])
  return (
    <input
      className="text-input action-task-input"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft.trim() && draft.trim() !== task.trim()) onSave(draft)
        else setDraft(task)
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      aria-label="Action item"
    />
  )
}

/** editable recap draft the user copies into their own email */
function EmailDraft({
  draft,
  attendees,
  onChange,
  onClose
}: {
  draft: { subject: string; body: string }
  attendees: string[]
  onChange: (d: { subject: string; body: string }) => void
  onClose: () => void
}): React.JSX.Element {
  const [copiedWhat, setCopiedWhat] = useState<'subject' | 'body' | null>(null)
  // Outlook path: only offered when the mail bridge is set up. Recipients
  // come from the participants list via the people directory.
  const [mailReady, setMailReady] = useState(false)
  const [to, setTo] = useState('')
  const [unmatched, setUnmatched] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [queued, setQueued] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    ;(async () => {
      const st = await window.scribe.mail.status()
      if (!live || !st.connected) return
      setMailReady(true)
      const found = await window.scribe.mail.recipientsFor(attendees)
      if (!live) return
      setTo(found.matched.map((m) => m.email).join('; '))
      setUnmatched(found.unmatched)
    })()
    return () => {
      live = false
    }
    // resolve once per open; the picker re-opens the panel when attendees change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function copy(what: 'subject' | 'body'): Promise<void> {
    await navigator.clipboard.writeText(what === 'subject' ? draft.subject : draft.body)
    setCopiedWhat(what)
    setTimeout(() => setCopiedWhat(null), 1800)
  }

  const recipients = to
    .split(/[;,]/)
    .map((a) => a.trim())
    .filter(Boolean)

  async function sendToOutlook(): Promise<void> {
    if (recipients.length === 0 || !draft.body.trim()) return
    setBusy(true)
    setError(null)
    const result = await window.scribe.mail.queueNew({
      to: recipients,
      subject: draft.subject,
      body: draft.body.trim()
    })
    setBusy(false)
    if (result.ok) setQueued(true)
    else setError(result.error ?? 'Could not file the draft')
  }

  return (
    <section className="section email-draft">
      <div className="email-draft-head">
        <span className="card-subhead">Follow-up email draft</span>
        <button className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
      {mailReady && (
        <div>
          <label className="field-label" htmlFor="email-draft-to">
            To
          </label>
          <input
            id="email-draft-to"
            className="text-input"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="name@example.com; another@example.com"
            disabled={queued}
          />
          {unmatched.length > 0 && (
            <p className="field-note">
              No email on file for {unmatched.join(', ')}. Add one on their People page, or type
              it here.
            </p>
          )}
        </div>
      )}
      <div>
        <label className="field-label" htmlFor="email-draft-subject">
          Subject
        </label>
        <div className="field-row">
          <input
            id="email-draft-subject"
            className="text-input"
            value={draft.subject}
            onChange={(e) => onChange({ ...draft, subject: e.target.value })}
          />
          <button className="btn email-copy-btn" onClick={() => copy('subject')}>
            {copiedWhat === 'subject' ? 'Copied ✓' : 'Copy subject'}
          </button>
        </div>
      </div>
      <div>
        <label className="field-label" htmlFor="email-draft-body">
          Body
        </label>
        <textarea
          id="email-draft-body"
          className="text-input email-draft-body"
          value={draft.body}
          onChange={(e) => onChange({ ...draft, body: e.target.value })}
        />
      </div>
      {error && <p className="field-note error">{error}</p>}
      {queued && (
        <p className="field-note ok">
          Filed. It becomes a draft in Outlook within about a minute. Review and send it from
          there.
        </p>
      )}
      <div className="email-draft-actions">
        <span className="opt-desc">
          {mailReady
            ? 'Edit freely, then send it to Outlook as a draft or copy it.'
            : 'Edit freely, then paste into a new email.'}
        </span>
        <div className="email-draft-buttons">
          <button className="btn email-copy-btn" onClick={() => copy('body')}>
            {copiedWhat === 'body' ? 'Copied ✓' : 'Copy body'}
          </button>
          {mailReady && (
            <button
              className="btn btn-primary email-copy-btn"
              onClick={sendToOutlook}
              disabled={busy || queued || recipients.length === 0 || !draft.body.trim()}
              title={recipients.length === 0 ? 'Add a recipient first' : undefined}
            >
              {busy ? 'Filing…' : queued ? 'Filed ✓' : 'Send to Outlook'}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

/** typed notes attached to the meeting; edits feed the next summary regeneration */
function NotesEditor({
  meeting,
  onSaved,
  onSeek
}: {
  meeting: Meeting
  onSaved: (m: Meeting) => void
  /** play the recording from a note's time stamp */
  onSeek?: (ms: number) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(meeting.notes ?? '')
  // notes read as text with clickable stamps; editing is one click away
  const [editing, setEditing] = useState(!meeting.notes)

  async function save(): Promise<void> {
    if (draft.trim()) setEditing(false)
    if (draft.trim() === (meeting.notes ?? '').trim()) return
    const updated = await window.scribe.meetings.setNotes(meeting.id, draft)
    if (updated) onSaved(updated)
  }

  if (!editing && draft.trim()) {
    return (
      <div className="notes-editor">
        <NotesView text={draft} onSeek={onSeek} onEdit={() => setEditing(true)} />
        <p className="opt-desc">
          Click a time to play from that moment, or click the notes to edit them. Notes are folded
          into the summary; regenerate it after big edits.
        </p>
      </div>
    )
  }

  return (
    <div className="notes-editor">
      <textarea
        className="text-input notes-input"
        placeholder="Notes typed during the meeting land here. You can also add them after the fact."
        value={draft}
        autoFocus={!!meeting.notes}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        aria-label="Meeting notes"
      />
      <p className="opt-desc">
        Notes are folded into the summary. Regenerate it after big edits.
      </p>
    </div>
  )
}

const OPENAI_REGEN_MODELS: { id: string; label: string }[] = [
  { id: 'gpt-5.1', label: 'GPT-5.1' },
  { id: 'gpt-5.1-mini', label: 'GPT-5.1 mini' }
]

/** the Claude choices are the newest Haiku, Sonnet and Opus */
const claudeRegenModels = (lineup: ClaudeLineup): { id: string; label: string }[] =>
  CLAUDE_FAMILIES.map((f) => ({ id: lineup[f].id, label: lineup[f].name }))

/**
 * Split button: the main half regenerates with the default model from
 * Settings; the arrow opens a menu to run this one meeting on a specific
 * (usually stronger) model without changing the default.
 */
function RegenerateButton({
  onRegenerate,
  onInstructions,
  provider
}: {
  onRegenerate: (model?: string, label?: string) => void
  /** open the one-off instructions dialog */
  onInstructions: () => void
  provider: 'claude' | 'openai'
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [lineup, setLineup] = useState<ClaudeLineup>(CLAUDE_FALLBACK)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const arrowRef = useRef<HTMLButtonElement>(null)
  useMenu(open, () => setOpen(false), wrapRef, arrowRef)

  useEffect(() => {
    if (provider === 'claude') window.scribe.ai.claudeModels().then(setLineup)
  }, [provider])

  return (
    <span className="split-btn" ref={wrapRef}>
      <button
        className="btn split-btn-main"
        onClick={() => {
          setOpen(false)
          onRegenerate(undefined, undefined)
        }}
      >
        Regenerate summary
      </button>
      <button
        ref={arrowRef}
        className="btn split-btn-arrow"
        aria-label="Regenerate with a specific model"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Regenerate this meeting with a specific model"
        onClick={() => setOpen(!open)}
      >
        <ChevronIcon />
      </button>
      {open && (
        <div className="split-menu" role="menu">
          {(provider === 'claude' ? claudeRegenModels(lineup) : OPENAI_REGEN_MODELS).map((m) => (
            <button
              key={m.id}
              className="split-menu-item"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onRegenerate(m.id, m.label)
              }}
            >
              With {m.label}
            </button>
          ))}
          <button
            className="split-menu-item"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onInstructions()
            }}
          >
            With instructions…
          </button>
        </div>
      )}
    </span>
  )
}

/**
 * A transcript speaker label. Identified labels ("Speaker 1", or a name the
 * model got wrong) are clickable: pick a person from the directory (or type
 * one) and every segment attributed to that label is reassigned. The mic
 * channels ('me'/'them') are renamed via SpeakerNames instead.
 */
function SpeakerChip({
  speaker,
  label,
  color,
  hint,
  suggestions,
  onRename
}: {
  speaker: string
  label: string
  /** this speaker's dot color in the transcript */
  color?: string
  /** how the voice engine settled the name */
  hint?: string
  suggestions: string[]
  onRename: (to: string) => void
}): React.JSX.Element {
  const dot = color ? <span className="speaker-dot" style={{ background: color }} aria-hidden="true" /> : null
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [typed, setTyped] = useState(false)
  const [hi, setHi] = useState(-1)

  const editable = speaker !== 'me' && speaker !== 'them'
  if (!editable) {
    return (
      <span className={`speaker-chip ${speaker === 'me' ? 'me' : 'them'}`} title={hint}>
        {dot}
        {label}
      </span>
    )
  }

  if (!editing) {
    return (
      <button
        className="speaker-chip them speaker-chip-btn"
        title={`${hint ? `${hint}. ` : ''}Click to replace “${label}” with a person everywhere in this transcript`}
        onClick={(e) => {
          e.stopPropagation()
          setDraft('')
          setTyped(false)
          setHi(-1)
          setEditing(true)
        }}
      >
        {dot}
        {label}
      </button>
    )
  }

  // full list until the user types; then filter by what they typed
  const query = draft.trim().toLowerCase()
  const options =
    typed && query ? suggestions.filter((s) => s.toLowerCase().includes(query)) : suggestions

  function pick(next: string): void {
    setEditing(false)
    const name = next.trim()
    if (name && name !== speaker) onRename(name)
  }

  return (
    <span className="owner-wrap speaker-chip-edit" onClick={(e) => e.stopPropagation()}>
      <input
        autoFocus
        className="text-input owner-input"
        placeholder={label}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          setTyped(true)
          setHi(e.target.value.trim() ? 0 : -1)
        }}
        onBlur={() => pick(draft)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setHi((h) => (h + 1) % Math.max(options.length, 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHi((h) => (h <= 0 ? options.length - 1 : h - 1))
          } else if (e.key === 'Enter') {
            if (hi >= 0 && options[hi]) pick(options[hi])
            else pick(draft)
          } else if (e.key === 'Escape') {
            setEditing(false)
          }
        }}
        role="combobox"
        aria-expanded="true"
        aria-label={`Assign ${label} to a person`}
      />
      <div className="owner-pop" role="listbox">
        {options.map((s, i) => (
          <button
            className={`owner-opt ${i === hi ? 'hi' : ''}`}
            role="option"
            aria-selected={i === hi}
            key={s}
            onMouseDown={(e) => {
              e.preventDefault()
              pick(s)
            }}
          >
            {s}
          </button>
        ))}
      </div>
    </span>
  )
}

function SpeakerNames({
  meeting,
  onSaved
}: {
  meeting: Meeting
  onSaved: (m: Meeting) => void
}): React.JSX.Element {
  const [me, setMe] = useState(meeting.speakerNames?.me ?? 'Me')
  const [them, setThem] = useState(meeting.speakerNames?.them ?? 'Them')

  async function save(): Promise<void> {
    const updated = await window.scribe.meetings.setSpeakers(meeting.id, { me, them })
    if (updated) onSaved(updated)
  }

  return (
    <div className="speaker-names">
      <span className="speaker-chip me">Mic</span>
      <input
        className="text-input speaker-input"
        value={me}
        onChange={(e) => setMe(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Name for your own lines"
      />
      <span className="speaker-chip them">Call audio</span>
      <input
        className="text-input speaker-input"
        value={them}
        onChange={(e) => setThem(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Name for the other participants' lines"
      />
    </div>
  )
}
