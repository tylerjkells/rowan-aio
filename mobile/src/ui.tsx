import { useEffect, useState, type ReactNode } from 'react'

/** follows a CSS media query, e.g. whether the screen is wide enough for two panes */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = (): void => setOn(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return on
}

/** wide enough to show a list and the item it opens side by side (unfolded, iPad, landscape) */
export const WIDE = '(min-width: 760px)'

// small shared pieces: icons, dates and durations, status lines

type IconProps = { size?: number }

function Svg({ size = 24, children }: IconProps & { children: ReactNode }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const TodayIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    <circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" />
  </Svg>
)

export const MeetingsIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="M8 6.5h12M8 12h12M8 17.5h12" />
    <circle cx="4" cy="6.5" r="1" fill="currentColor" />
    <circle cx="4" cy="12" r="1" fill="currentColor" />
    <circle cx="4" cy="17.5" r="1" fill="currentColor" />
  </Svg>
)

export const MicIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11.5" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Svg>
)

export const ActionsIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m8.5 12.2 2.3 2.3 4.7-4.9" />
  </Svg>
)

export const PlannerIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <rect x="3.5" y="4" width="5" height="16" rx="1.5" />
    <rect x="10" y="4" width="5" height="10" rx="1.5" />
    <rect x="16.5" y="4" width="4" height="13" rx="1.5" />
  </Svg>
)

export const PeopleIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <circle cx="9" cy="8.5" r="3.2" />
    <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
    <circle cx="16.8" cy="9.5" r="2.4" />
    <path d="M15.8 14.2c2.4 0 4.2 1.6 4.7 4.3" />
  </Svg>
)

export const TicketIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4Z" />
    <path d="M14 6.5v11" strokeDasharray="1.6 2" />
  </Svg>
)

export const LinkIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Svg>
)

export const GaugeIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="M4.5 17a8 8 0 1 1 15 0" />
    <path d="m12 13 3.5-4" />
    <circle cx="12" cy="13.5" r="1.2" fill="currentColor" stroke="none" />
  </Svg>
)

export const ToolboxIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <rect x="3.5" y="8" width="17" height="11" rx="2" />
    <path d="M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8M3.5 12.5h17" />
  </Svg>
)

export const PaletteIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.1-.9-1.5-.9-2.5 0-.9.7-1.6 1.7-1.6h2.1a3.8 3.8 0 0 0 3.8-3.8C20.5 6.8 16.7 3.5 12 3.5Z" />
    <circle cx="7.8" cy="11" r="1" fill="currentColor" stroke="none" />
    <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="7.8" r="1" fill="currentColor" stroke="none" />
  </Svg>
)

export const MoreIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="8.3" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="15.7" cy="12" r="1" fill="currentColor" stroke="none" />
  </Svg>
)

export const BackIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="m14.5 5-7 7 7 7" />
  </Svg>
)

export const ChevronIcon = (p: IconProps): React.JSX.Element => (
  <Svg {...p}>
    <path d="m9.5 6 6 6-6 6" />
  </Svg>
)

export function Check({ done }: { done: boolean }): React.JSX.Element {
  return (
    <span className={`check ${done ? 'on' : ''}`} aria-hidden="true">
      {done && (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  )
}

export function Spinner(): React.JSX.Element {
  return <span className="spinner" aria-hidden="true" />
}

export function Stale({ show }: { show: boolean }): React.JSX.Element | null {
  return show ? <p className="stale">Offline · showing what was last loaded</p> : null
}

export function Problem({ error }: { error: string | null }): React.JSX.Element | null {
  return error ? (
    <p className="problem" role="alert">
      {error}
    </p>
  ) : null
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// ---- time -------------------------------------------------------------------

/** YYYY-MM-DD on this phone's calendar, `days` from today (not UTC's) */
export function localDay(days = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function dayLabel(iso: string): string {
  const d = new Date(iso)
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 864e5)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  })
}

/** dayLabel inside a sentence: "today", "yesterday", but "Saturday" keeps its capital */
export function dayInSentence(iso: string): string {
  const d = dayLabel(iso)
  return d === 'Today' || d === 'Yesterday' ? d.toLowerCase() : d
}

export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function duration(ms: number | null | undefined): string {
  if (!ms || ms < 1000) return ''
  const min = Math.round(ms / 60_000)
  if (min < 1) return `${Math.round(ms / 1000)} sec`
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${min % 60} min`
}

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** "Due today", "Due Fri", "Overdue · Nov 12" for an action item */
export function dueLabel(due: string | null, raw: string | null): string | null {
  if (!due) return raw ? `Due ${raw}` : null
  const d = new Date(`${due}T12:00:00`)
  const days = Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5)
  if (days < 0) return `Overdue · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days < 7) return `Due ${d.toLocaleDateString(undefined, { weekday: 'short' })}`
  return `Due ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
}

/** a Planner item's date ("2026-12-05") worded the way action items word theirs */
export function planDueLabel(due: string | null | undefined): string | null {
  if (!due) return null
  return /^\d{4}-\d{2}-\d{2}$/.test(due) ? dueLabel(due, null) : `Due ${due}`
}

/** how loud a stage note is, as on the desktop: quiet, working (accent) or an error */
export function stageTone(stage: string): string {
  return stage === 'transcript-only' ? 'quiet' : stage === 'error' ? 'error' : ''
}

/** where a phone recording is, in words */
export function stageNote(stage: string, claimedBy: string | null | undefined): string | null {
  switch (stage) {
    case 'uploaded':
      return claimedBy ? 'Your PC is transcribing it' : 'Waiting for one of your PCs to transcribe it'
    case 'recorded':
    case 'transcribing':
    case 'identifying':
    case 'summarizing':
      return 'Being processed on your PC'
    case 'transcript-only':
      return 'Transcript only (no summary)'
    case 'error':
      return 'Needs attention on your PC'
    default:
      return null
  }
}
