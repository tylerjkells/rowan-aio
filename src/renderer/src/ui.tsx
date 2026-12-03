import { useCallback, useEffect, useRef, useState } from 'react'
import type { MeetingStage } from '../../shared/types'

export interface ConfirmOptions {
  title: string
  body?: string
  /** label for the confirming button, e.g. "Delete" */
  confirmLabel?: string
  /** destructive actions get the danger-solid treatment */
  danger?: boolean
}

/**
 * In-app replacement for window.confirm. Returns the dialog element (render
 * it anywhere in the view) and an async confirm(opts) that resolves true on
 * confirm, false on cancel/Escape/backdrop click.
 */
export function useConfirm(): [React.JSX.Element, (opts: ConfirmOptions) => Promise<boolean>] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((v: boolean) => void) | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const confirm = useCallback((o: ConfirmOptions): Promise<boolean> => {
    setOpts(o)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  useEffect(() => {
    if (opts) dialogRef.current?.showModal()
  }, [opts])

  function settle(value: boolean): void {
    resolver.current?.(value)
    resolver.current = null
    dialogRef.current?.close()
    setOpts(null)
  }

  const element = opts ? (
    <dialog
      ref={dialogRef}
      className="confirm"
      onClose={() => settle(false)}
      onClick={(e) => {
        // click on the backdrop (the dialog element itself) cancels
        if (e.target === dialogRef.current) settle(false)
      }}
    >
      <h3>{opts.title}</h3>
      {opts.body && <p>{opts.body}</p>}
      <div className="confirm-actions">
        <button className="btn" onClick={() => settle(false)}>
          Cancel
        </button>
        <button
          className={`btn ${opts.danger ? 'btn-solid-danger' : 'btn-primary'}`}
          autoFocus
          onClick={() => settle(true)}
        >
          {opts.confirmLabel ?? 'OK'}
        </button>
      </div>
    </dialog>
  ) : (
    <></>
  )

  return [element, confirm]
}

export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

/** a running total, read as time spent rather than a clock: "48 min", "5 h 8 min" */
export function formatTotal(ms: number): string {
  const min = Math.round(ms / 60000)
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** a dated, not-done action item whose due day has passed */
export function isOverdue(item: { dueDate?: string; done?: boolean }): boolean {
  if (!item.dueDate || item.done) return false
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return item.dueDate < today
}

function isoDay(offset = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * How a due date should read: overdue (danger), due today or tomorrow
 * (warn), or later (plain). Only the first two are colored, so color keeps
 * meaning something.
 */
export function dueTone(item: { dueDate?: string | null; done?: boolean }): 'overdue' | 'soon' | '' {
  if (!item.dueDate || item.done) return ''
  if (item.dueDate < isoDay()) return 'overdue'
  return item.dueDate <= isoDay(1) ? 'soon' : ''
}

export function formatWhen(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const sameYear = d.getFullYear() === now.getFullYear()
  const date = d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric'
  })
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return `${date} · ${time}`
}

export function StageBadge({
  stage,
  progress
}: {
  stage: MeetingStage
  progress?: number
}): React.JSX.Element | null {
  switch (stage) {
    case 'transcribing':
      return (
        <span className="badge badge-working">
          <span className="spinner" aria-hidden="true" />
          Transcribing{typeof progress === 'number' && progress > 0 ? ` ${progress}%` : '…'}
        </span>
      )
    case 'identifying':
      return (
        <span className="badge badge-working">
          <span className="spinner" aria-hidden="true" />
          Identifying voices{typeof progress === 'number' && progress > 0 ? ` ${progress}%` : '…'}
        </span>
      )
    case 'summarizing':
      return (
        <span className="badge badge-working">
          <span className="spinner" aria-hidden="true" />
          Summarizing…
        </span>
      )
    case 'recorded':
      return <span className="badge badge-quiet">Queued</span>
    case 'uploaded':
      return <span className="badge badge-quiet">From your phone · waiting</span>
    case 'transcript-only':
      return <span className="badge badge-quiet">Transcript only</span>
    case 'error':
      return <span className="badge badge-error">Needs attention</span>
    default:
      return null
  }
}

/**
 * Click-to-edit owner chip for action items. Opens a combobox that shows the
 * whole directory up front (no pre-filtering by the current owner) and only
 * narrows once the user actually types.
 */
export function OwnerEditor({
  owner,
  suggestions,
  onSave,
  label
}: {
  owner: string | null
  suggestions: string[]
  onSave: (owner: string | null) => void
  /** display text for the chip; defaults to the raw owner */
  label?: string | null
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [typed, setTyped] = useState(false)
  const [hi, setHi] = useState(-1)
  const display = label ?? owner

  if (!editing) {
    return (
      <button
        className={`owner-btn ${display ? '' : 'unassigned'}`}
        title={display ? `Assigned to ${display} (click to change)` : 'Assign to someone'}
        onClick={() => {
          setDraft(owner ?? '')
          setTyped(false)
          setHi(-1)
          setEditing(true)
        }}
      >
        {display ?? '+ Assign'}
      </button>
    )
  }

  // comma-aware: complete only the segment being typed, so shared items can
  // list several people ("Carol Primas-Young, Andrew Bunoza")
  const lastComma = draft.lastIndexOf(',')
  const head = lastComma >= 0 ? draft.slice(0, lastComma + 1) : ''
  const tail = draft.slice(lastComma + 1).trim()
  const already = new Set(
    head
      .split(',')
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean)
  )
  const query = tail.toLowerCase()
  const options = suggestions
    .filter((s) => !already.has(s.toLowerCase()))
    .filter((s) => (typed && query ? s.toLowerCase().includes(query) : true))

  /** trim segments, drop empties and duplicates, join back "A, B" */
  function normalize(value: string): string | null {
    const seen = new Set<string>()
    const parts = value
      .split(',')
      .map((p) => p.trim())
      .filter((p) => {
        if (!p || seen.has(p.toLowerCase())) return false
        seen.add(p.toLowerCase())
        return true
      })
    return parts.length > 0 ? parts.join(', ') : null
  }

  function pick(next: string | null): void {
    setEditing(false)
    const final = next === null ? null : normalize(head ? `${head} ${next}` : next)
    if (final !== owner) onSave(final)
  }

  function commitTyped(): void {
    setEditing(false)
    const final = normalize(draft)
    if (final !== owner) onSave(final)
  }

  return (
    <span className="owner-wrap">
      <input
        autoFocus
        className="text-input owner-input"
        placeholder="Name (comma for several)"
        value={draft}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value)
          setTyped(true)
          setHi(e.target.value.trim() ? 0 : -1)
        }}
        onBlur={commitTyped}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setHi((h) => (h + 1) % Math.max(options.length, 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHi((h) => (h <= 0 ? options.length - 1 : h - 1))
          } else if (e.key === 'Enter') {
            if (hi >= 0 && options[hi]) pick(options[hi])
            else commitTyped()
          } else if (e.key === 'Escape') {
            setEditing(false)
          }
        }}
        role="combobox"
        aria-expanded="true"
        aria-label="Action item owner"
      />
      <div className="owner-pop" role="listbox">
        {owner && (
          <button
            className="owner-opt owner-opt-clear"
            role="option"
            aria-selected="false"
            onMouseDown={(e) => {
              e.preventDefault()
              pick(null)
            }}
          >
            Unassign
          </button>
        )}
        {options.map((s, i) => (
          <button
            className={`owner-opt ${i === hi ? 'hi' : ''} ${s === owner ? 'current' : ''}`}
            role="option"
            aria-selected={s === owner}
            key={s}
            onMouseDown={(e) => {
              e.preventDefault()
              pick(s)
            }}
            onMouseEnter={() => setHi(i)}
          >
            {s}
          </button>
        ))}
        {options.length === 0 && <span className="owner-opt-empty">New name (press Enter)</span>}
      </div>
    </span>
  )
}

/** "Jul 21", with the year only when it isn't this year */
export function formatDueLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: y === new Date().getFullYear() ? undefined : 'numeric'
  })
}

/**
 * Click-to-edit due date for action items. Shows the summarizer's free text
 * with the date it resolved to ("before Monday · Jul 21"); once the user sets
 * a date explicitly, the date alone is the truth.
 */
/**
 * "August 24 · Aug 24" says nothing twice: when the summary's free-text due
 * is itself just the date the chip already shows, drop the text and keep the
 * label. Relative phrasings ("before Monday · Sep 9") still show both.
 */
function dueTextRedundant(due: string, dueDate: string): boolean {
  const d = new Date(`${dueDate}T12:00:00`)
  const day = d.getDate()
  const year = d.getFullYear()
  const long = d.toLocaleDateString('en-US', { month: 'long' })
  const short = d.toLocaleDateString('en-US', { month: 'short' })
  const clean = due
    .toLowerCase()
    .replace(/^(due|by|on)\s+/g, '')
    .replace(/(\d)(st|nd|rd|th)\b/g, '$1')
    .replace(/[.,]/g, '')
    .trim()
  return [
    `${long} ${day}`,
    `${short} ${day}`,
    `${long} ${day} ${year}`,
    `${short} ${day} ${year}`,
    `${d.getMonth() + 1}/${day}`,
    `${d.getMonth() + 1}/${day}/${year}`,
    dueDate
  ].some((f) => f.toLowerCase() === clean)
}

export function DueEditor({
  due,
  dueDate,
  edited,
  overdue,
  onSave
}: {
  /** free text from the summary, e.g. "before Monday" */
  due: string | null
  /** effective ISO date (user-set or parsed), if any */
  dueDate?: string
  /** the user set the date explicitly */
  edited?: boolean
  overdue?: boolean
  onSave: (isoDate: string | null) => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const cancelled = useRef(false)

  if (!editing) {
    const text = edited && dueDate
      ? formatDueLabel(dueDate)
      : due
        ? dueDate
          ? dueTextRedundant(due, dueDate)
            ? formatDueLabel(dueDate)
            : `${due} · ${formatDueLabel(dueDate)}`
          : due
        : dueDate
          ? formatDueLabel(dueDate)
          : null
    return (
      <button
        className={`due-btn ${overdue ? 'overdue' : dueTone({ dueDate })} ${text ? '' : 'no-due'}`}
        title={text ? 'Change due date' : 'Set a due date'}
        onClick={() => {
          cancelled.current = false
          setEditing(true)
        }}
      >
        {text ?? '+ Due'}
      </button>
    )
  }

  function commit(value: string): void {
    setEditing(false)
    if (cancelled.current) return
    const next = value || null
    if (next !== (dueDate ?? null)) onSave(next)
  }

  return (
    <input
      autoFocus
      type="date"
      className="text-input due-input"
      defaultValue={dueDate ?? ''}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          setEditing(false)
        }
      }}
      aria-label="Action item due date"
    />
  )
}

/* 16px stroke icons, consistent weight */

export function MicIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10v1a7 7 0 0 0 14 0v-1" />
      <path d="M12 18v4" />
    </svg>
  )
}

export function ListIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 6h13M8 12h13M8 18h13" />
      <circle cx="4" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="4" cy="18" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function GearIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z" />
    </svg>
  )
}

export function TodayIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="17" rx="2.5" />
      <path d="M3 9h18M8 2v4M16 2v4" />
      <circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function UsersIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" />
      <path d="M16 5.2a3.5 3.5 0 0 1 0 5.6M18.5 15.3c1.6.8 2.6 2.1 3 4.2" />
    </svg>
  )
}

export function WrenchIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.7 6.3a4.5 4.5 0 0 0-6 5.3L3 17.3a2.1 2.1 0 0 0 3 3l5.7-5.7a4.5 4.5 0 0 0 5.3-6L13.5 12l-1.8-.3-.3-1.8Z" />
    </svg>
  )
}

export function BoardIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <path d="M9 3v18M15 3v10" />
    </svg>
  )
}

export function PlannerIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 2.5h6v3H9z" />
      <path d="m8.5 11 1.5 1.5 2.5-2.5M14.5 11.5H16M8.5 16.5h7" />
    </svg>
  )
}

export function LinkIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  )
}

export function GaugeIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M7 16v-3" />
      <path d="M12 16V8" />
      <path d="M17 16v-5" />
    </svg>
  )
}

export function MailIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  )
}

export function TicketIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5Z" />
      <path d="M14 5v2M14 11v2M14 17v2" />
    </svg>
  )
}

export function PaletteIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21a9 9 0 1 1 9-9c0 2.6-1.9 3.3-3.4 3.3h-1.8a2 2 0 0 0-1.5 3.3c.4.5.5 1 .2 1.5-.4.7-1.4.9-2.5.9Z" />
      <circle cx="7.8" cy="11" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10.6" cy="7.4" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="7.4" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="17.3" cy="11" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function SparkIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
      <path d="M19 15.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9Z" />
    </svg>
  )
}

export function CheckIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  )
}

export function StopIcon(): React.JSX.Element {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  )
}

export function ChevronIcon(): React.JSX.Element {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}

export function BackIcon(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

/** a stable hue per name, so avatars are recognisable at a glance */
export function hueFor(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h % 360
}

export function initialsOf(name: string): string {
  const parts = name
    .replace(/<.*>/, '')
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/** initials in a coloured circle; `size` in px */
export function Avatar({
  name,
  size = 24,
  className = '',
  title
}: {
  name: string
  size?: number
  className?: string
  title?: string
}): React.JSX.Element {
  return (
    <span
      className={`avatar ${className}`}
      style={
        {
          '--avatar-hue': hueFor(name.toLowerCase()),
          width: size,
          height: size,
          fontSize: Math.round(size * 0.38)
        } as React.CSSProperties
      }
      title={title ?? name}
      aria-hidden={title ? undefined : true}
    >
      {initialsOf(name)}
    </span>
  )
}

/**
 * A dialog over the page (the weekly digest, what's new): Escape or a click
 * outside closes it, focus moves into it when it opens and goes back to
 * where it was when it closes. Escape stops here, so the page under it
 * doesn't act on the same key press.
 */
export function Overlay({
  label,
  onClose,
  className = '',
  children
}: {
  label: string
  onClose: () => void
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  const boxRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    boxRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      closeRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      before?.focus?.()
    }
  }, [])
  return (
    <div className="digest-overlay" onClick={onClose}>
      <div
        ref={boxRef}
        tabIndex={-1}
        className={`digest-box ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * What every dropdown menu does while it is open: a click outside closes it;
 * the first item takes focus; the arrow keys, Home and End move between
 * items; Escape closes it and hands focus back to the button that opened it
 * (and goes no further, so the page under it doesn't also act on Escape);
 * Tab closes it and carries on.
 */
export function useMenu(
  open: boolean,
  close: () => void,
  wrapRef: React.RefObject<HTMLElement | null>,
  btnRef: React.RefObject<HTMLButtonElement | null>
): void {
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return
    const items = (): HTMLButtonElement[] =>
      Array.from(wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    const onDown = (e: MouseEvent): void => {
      if (!wrapRef.current?.contains(e.target as Node)) closeRef.current()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeRef.current()
        btnRef.current?.focus()
        return
      }
      if (e.key === 'Tab') {
        closeRef.current()
        return
      }
      const list = items()
      if (list.length === 0) return
      const at = list.indexOf(document.activeElement as HTMLButtonElement)
      let next = -1
      if (e.key === 'ArrowDown') next = (at + 1) % list.length
      else if (e.key === 'ArrowUp') next = at <= 0 ? list.length - 1 : at - 1
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = list.length - 1
      if (next < 0) return
      e.preventDefault()
      list[next].focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    // the first item takes focus, so the keyboard can carry on into the menu
    items()[0]?.focus()
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, wrapRef, btnRef])
}

export interface MenuItem {
  label: string
  onSelect: () => void
  title?: string
}

/**
 * A button that opens a short menu of less-used actions, so a toolbar keeps
 * to one row. Closes on a pick, Escape (focus goes back to the button), or a
 * click anywhere else.
 */
export function MenuButton({
  label,
  items,
  align = 'right'
}: {
  label: string
  items: MenuItem[]
  /** which edge of the button the menu lines up with */
  align?: 'left' | 'right'
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  useMenu(open, () => setOpen(false), wrapRef, btnRef)

  return (
    <span className="menu-btn" ref={wrapRef}>
      <button
        ref={btnRef}
        className="btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {label}
        <ChevronIcon />
      </button>
      {open && (
        <div className={`split-menu ${align === 'right' ? 'align-right' : ''}`} role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              className="split-menu-item"
              role="menuitem"
              title={item.title}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
