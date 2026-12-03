import { useEffect, useRef, useState } from 'react'
import { MailGuideDialog } from '../MailGuide'
import { VersionHistory } from '../WhatsNew'
import { SyncSettings, useSyncStatus } from './SyncSettings'
import { sanitizeSignatureHtml } from '../../../shared/signature'
import { NAV_TABS } from '../../../shared/tabs'
import { CLAUDE_FALLBACK, CLAUDE_FAMILIES, type ClaudeFamily, type ClaudeLineup } from '../../../shared/claudeModels'
import type {
  AppSettings,
  AppTheme,
  EngineProgress,
  EngineStatus,
  MicApp,
  UsageSummary,
  VoiceEngineStatus,
  WhisperModel
} from '../../../shared/types'
import type { VoiceSetupProgress } from '../../../preload/index'

const THEMES: { id: AppTheme; title: string; desc: string; bg: string; accent: string }[] = [
  { id: 'studio', title: 'Studio', desc: 'Warm dark, signal red. The default.', bg: '#1b1717', accent: '#dc5546' },
  { id: 'rowan', title: 'Rowan', desc: 'Brown & gold, after the Profs.', bg: '#211a10', accent: '#e5b52e' },
  { id: 'slate', title: 'Slate', desc: 'Cool graphite, steel blue.', bg: '#16181d', accent: '#5e95dd' },
  { id: 'paper', title: 'Paper', desc: 'Light, for bright offices.', bg: '#f8f6f3', accent: '#c33e2e' },
  { id: 'notion', title: 'Notion', desc: 'Flat white, calm grays, familiar blue.', bg: '#ffffff', accent: '#2383e2' },
  { id: 'ios', title: 'iOS', desc: 'Grouped cards, pill buttons, Apple blue.', bg: '#f2f2f7', accent: '#007aff' }
]

const OPENAI_MODELS = [
  {
    id: 'gpt-5.1',
    title: 'GPT-5.1',
    desc: 'OpenAI’s flagship: strong summaries at moderate cost.'
  },
  {
    id: 'gpt-5.1-mini',
    title: 'GPT-5.1 mini',
    desc: 'Cheaper and faster; fine for routine meetings.'
  }
]

const WHISPER_MODELS: { id: WhisperModel; title: string; desc: string }[] = [
  { id: 'base.en', title: 'Base', desc: 'Fastest, ~140 MB. Fine for clear audio.' },
  { id: 'small.en', title: 'Small', desc: 'Recommended: good accuracy, ~470 MB.' },
  { id: 'medium.en', title: 'Medium', desc: 'Most accurate, ~1.5 GB, slower.' },
  {
    id: 'small.en-tdrz',
    title: 'Small + speaker turns',
    desc: 'Experimental: marks where the speaker changes for cleaner labels. ~470 MB.'
  }
]

/** what each family is for; which version that is comes from the Models API */
const CLAUDE_FAMILY_DESC: Record<ClaudeFamily, string> = {
  haiku:
    'Recommended default: good summaries for pennies. On long meetings small details can slip; upgrade those from the Regenerate menu.',
  sonnet: 'Far more reliable on details, at a higher cost. Worth it when every meeting matters.',
  opus: 'Highest quality, highest cost.'
}

function formatUsd(v: number): string {
  if (v > 0 && v < 0.005) return 'under $0.01'
  return `$${v.toFixed(2)}`
}

function SwitchRow({
  title,
  desc,
  checked,
  onToggle
}: {
  title: string
  desc: string
  checked: boolean
  onToggle: (value: boolean) => void
}): React.JSX.Element {
  return (
    <div className="switch-row">
      <span className="switch-label">
        <span className="opt-title">{title}</span>
        <span className="opt-desc">{desc}</span>
      </span>
      <button
        className={`switch ${checked ? 'on' : ''}`}
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onToggle(!checked)}
      >
        <span className="switch-knob" aria-hidden="true" />
      </button>
    </div>
  )
}

/** a minutes field that only saves once the user is done typing */
function MinutesRow({
  label,
  value,
  onCommit
}: {
  label: string
  value: number
  onCommit: (minutes: number) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => setDraft(String(value)), [value])

  function commit(): void {
    const n = Math.round(Number(draft))
    if (!Number.isFinite(n) || n === value) {
      setDraft(String(value))
      return
    }
    onCommit(Math.min(240, Math.max(1, n)))
  }

  return (
    <div className="field-row minutes-row">
      <label className="switch-label" htmlFor={`minutes-${label}`}>
        <span className="opt-title">{label}</span>
      </label>
      <input
        id={`minutes-${label}`}
        className="text-input minutes-input"
        type="number"
        min={1}
        max={240}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <span className="opt-desc">minutes</span>
    </div>
  )
}

function OptRow({
  title,
  desc,
  tag,
  selected,
  disabled,
  onSelect
}: {
  title: string
  desc: string
  tag?: string
  selected: boolean
  disabled?: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      className={`opt-row ${selected ? 'selected' : ''}`}
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className="radio-dot" aria-hidden="true" />
      <span className="opt-body">
        <span className="opt-title">{title}</span>
        <span className="opt-desc">{desc}</span>
      </span>
      {tag && <span className="opt-tag">{tag}</span>}
    </button>
  )
}

/**
 * Voice recognition: switching it on downloads the voice engine the first
 * time (with progress); once ready it says how many people it knows, and
 * every voiceprint can be forgotten in one go.
 */
function VoiceRecognition({
  settings,
  onChange
}: {
  settings: AppSettings
  onChange: (s: AppSettings) => void
}): React.JSX.Element {
  const [status, setStatus] = useState<VoiceEngineStatus | null>(null)
  const [progress, setProgress] = useState<VoiceSetupProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [forgetArmed, setForgetArmed] = useState(false)

  useEffect(() => {
    window.scribe.voice.status().then(setStatus)
    return window.scribe.voice.onProgress(setProgress)
  }, [])

  async function toggle(on: boolean): Promise<void> {
    setError(null)
    if (!on) {
      onChange(await window.scribe.settings.update({ voiceId: false }))
      return
    }
    if (!status?.ready) {
      setBusy(true)
      try {
        setStatus(await window.scribe.voice.setup())
      } catch (err) {
        setError(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Setup failed')
        setBusy(false)
        return
      }
      setBusy(false)
    }
    onChange(await window.scribe.settings.update({ voiceId: true }))
  }

  async function forget(): Promise<void> {
    if (!forgetArmed) {
      setForgetArmed(true)
      return
    }
    setForgetArmed(false)
    setStatus(await window.scribe.voice.forget())
  }

  if (status && !status.supported) {
    return <p className="opt-desc">Voice recognition needs 64-bit Windows.</p>
  }

  return (
    <>
      <SwitchRow
        title="Recognize voices"
        desc="After each recording, tell the voices apart and name the ones you have named before. In-person meetings get real speakers instead of guesses. The first time, this downloads the voice engine (about 55 MB)."
        checked={settings.voiceId && !!status?.ready}
        onToggle={toggle}
      />
      {busy && progress && (
        <div className="setup-progress" aria-live="polite">
          {progress.detail}
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: progress.percent >= 0 ? `${progress.percent}%` : '100%',
                opacity: progress.percent >= 0 ? 1 : 0.35
              }}
            />
          </div>
        </div>
      )}
      {error && (
        <p className="field-note error" role="alert">
          {error}
        </p>
      )}
      {settings.voiceId && status?.ready && (
        <>
          <p className="opt-desc">
            {status.people > 0
              ? `Knows ${status.people} ${status.people === 1 ? 'voice' : 'voices'} so far.`
              : 'No voices remembered yet.'}{' '}
            Rename a &ldquo;Speaker 2&rdquo; in a transcript and that voice is remembered for next
            time; on calls, your own voice is learned from your microphone. Older meetings can be
            run from their transcript with Identify voices.
          </p>
          <div className="field-row">
            <button className={`btn ${forgetArmed ? 'btn-solid-danger' : 'btn-ghost btn-danger'}`} onClick={forget}>
              {forgetArmed ? 'Click again to forget every voiceprint' : 'Forget all voiceprints'}
            </button>
          </div>
        </>
      )}
    </>
  )
}

/**
 * The vocabulary as a list of words and phrases: add one (or several,
 * comma-separated), remove with ×. Stored as the same comma-separated text
 * the transcriber and summarizer have always read.
 */
function VocabList({
  settings,
  onChange
}: {
  settings: AppSettings
  onChange: (s: AppSettings) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const words = settings.vocabulary
    .split(/[,;\n]+/)
    .map((w) => w.trim())
    .filter(Boolean)

  async function save(next: string[]): Promise<void> {
    onChange(await window.scribe.settings.update({ vocabulary: next.join(', ') }))
  }

  async function add(): Promise<void> {
    const fresh = draft
      .split(/[,;\n]+/)
      .map((w) => w.trim())
      .filter((w) => w && !words.some((x) => x.toLowerCase() === w.toLowerCase()))
    setDraft('')
    if (fresh.length > 0) await save([...words, ...fresh])
  }

  return (
    <div>
      <div className="field-label">Vocabulary list</div>
      <p className="opt-desc">
        Names, acronyms, and jargon that speech recognition tends to mangle, watched for in every
        meeting. Applied to future transcriptions and summaries.
      </p>
      {words.length > 0 && (
        <ul className="vocab-list">
          {words.map((w) => (
            <li key={w}>
              <span>{w}</span>
              <button
                className="seg-tool"
                onClick={() => save(words.filter((x) => x !== w))}
                aria-label={`Remove ${w}`}
                title="Remove"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="field-row">
        <input
          className="text-input"
          placeholder="Add a word or phrase, e.g. Banner, NJWELL, Dr. Okafor"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          aria-label="Add to the vocabulary"
        />
        <button className="btn" onClick={add} disabled={!draft.trim()}>
          Add
        </button>
      </div>
    </div>
  )
}

/**
 * Call detection: what Windows says is holding the mic right now (so it is
 * easy to see the feature working), and the apps that should never count.
 */
function CallDetection({
  settings,
  onChange
}: {
  settings: AppSettings
  onChange: (s: AppSettings) => void
}): React.JSX.Element {
  const [apps, setApps] = useState<MicApp[]>([])
  const [draft, setDraft] = useState('')

  useEffect(() => {
    window.scribe.mic
      .state()
      .then((c) => setApps(c.active))
      .catch(() => {})
    return window.scribe.mic.onChange((c) => setApps(c.active))
  }, [])

  async function ignore(name: string): Promise<void> {
    const t = name.trim()
    if (!t) return
    onChange(
      await window.scribe.settings.update({ micIgnoreApps: [...settings.micIgnoreApps, t] })
    )
    setDraft('')
  }

  async function unignore(name: string): Promise<void> {
    onChange(
      await window.scribe.settings.update({
        micIgnoreApps: settings.micIgnoreApps.filter((x) => x !== name)
      })
    )
  }

  return (
    <>
      <SwitchRow
        title="Offer to record calls"
        desc="When Webex, Teams, Zoom or a browser picks up your microphone and nothing is recording, a notification offers to record it. Click it and recording starts. Nothing is listened to: Windows only reports which app has the mic."
        checked={settings.callDetect}
        onToggle={async (v) => onChange(await window.scribe.settings.update({ callDetect: v }))}
      />
      <p className="opt-desc mic-now" role="status">
        {apps.length === 0 ? (
          'No app is using your microphone right now.'
        ) : (
          <>
            Using your microphone right now:{' '}
            {apps.map((a, i) => (
              <span key={a.id}>
                {i > 0 && ', '}
                <strong>{a.name}</strong>{' '}
                <button className="link-btn" onClick={() => ignore(a.name)} title={a.id}>
                  ignore
                </button>
              </span>
            ))}
          </>
        )}
      </p>
      {settings.micIgnoreApps.length > 0 && (
        <div className="cal-ignore-chips">
          {settings.micIgnoreApps.map((t) => (
            <span className="cal-ignore-chip" key={t}>
              {t}
              <button
                onClick={() => unignore(t)}
                aria-label={`Count ${t} as a call again`}
                title="Count this app as a call again"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="field-row">
        <input
          className="text-input"
          placeholder="An app that should never count as a call"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ignore(draft)}
          aria-label="App to ignore for call detection"
        />
        <button className="btn" onClick={() => ignore(draft)} disabled={!draft.trim()}>
          Ignore app
        </button>
      </div>
    </>
  )
}

/**
 * The signature Rowan puts on every reply draft.
 *
 * Outlook only applies a signature to a message you compose yourself, so a
 * draft the bridge flow creates arrives without one. Pasting the real thing
 * here keeps its formatting — the clipboard carries Outlook's HTML, which is
 * stripped back to inline markup a mail client will actually render.
 */
function MailSignature({
  settings,
  onChange
}: {
  settings: AppSettings
  onChange: (s: AppSettings) => void
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [saved, setSaved] = useState(false)

  // uncontrolled on purpose: React must not re-render a box the user is typing
  // in, so the saved value is only pushed in on mount and after a clear
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = settings.mailSignatureHtml
  }, [])

  async function save(html: string): Promise<void> {
    if (html === settings.mailSignatureHtml) return
    onChange(await window.scribe.settings.update({ mailSignatureHtml: html }))
    setSaved(true)
    setTimeout(() => setSaved(false), 1800)
  }

  function paste(e: React.ClipboardEvent<HTMLDivElement>): void {
    const html = e.clipboardData.getData('text/html')
    const plain = e.clipboardData.getData('text/plain')
    if (!html && !plain) return
    e.preventDefault()
    const clean = html
      ? sanitizeSignatureHtml(html)
      : plain
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\r\n|\r|\n/g, '<br>')
    document.execCommand('insertHTML', false, clean)
  }

  async function clear(): Promise<void> {
    if (ref.current) ref.current.innerHTML = ''
    onChange(await window.scribe.settings.update({ mailSignatureHtml: '' }))
  }

  return (
    <div className="sig-block">
      <div className="sig-head">
        <span className="card-subhead">Signature</span>
        {settings.mailSignatureHtml && (
          <button className="btn btn-ghost sig-clear" onClick={clear}>
            Clear
          </button>
        )}
      </div>
      <p className="opt-desc">
        Open a new message in Outlook, select your signature, copy it, and paste it here.
        Rowan appends it to every reply draft it files. Formatting comes across; images
        don&rsquo;t, because a logo would arrive in the draft as a broken reference.
      </p>
      <div
        ref={ref}
        className="sig-box"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Email signature"
        onPaste={paste}
        onBlur={(e) => save(sanitizeSignatureHtml(e.currentTarget.innerHTML))}
      />
      <p className="field-note">
        {saved
          ? 'Saved ✓'
          : settings.mailSignatureHtml
            ? 'Edit it here like any text box. It saves when you click away.'
            : 'Nothing set, so drafts go out with just the reply.'}
      </p>
    </div>
  )
}

export function SettingsView({
  settings,
  onChange,
  engine
}: {
  settings: AppSettings
  onChange: (s: AppSettings) => void
  engine: EngineStatus | null
}): React.JSX.Element {
  const [keyDraft, setKeyDraft] = useState('')
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [savingKey, setSavingKey] = useState(false)
  const [dlProgress, setDlProgress] = useState<EngineProgress | null>(null)
  const [downloading, setDownloading] = useState<WhisperModel | null>(null)
  const [personDraft, setPersonDraft] = useState('')
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [cuDraft, setCuDraft] = useState('')
  const [cuStatus, setCuStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [connectingCu, setConnectingCu] = useState(false)
  const [okDraft, setOkDraft] = useState('')
  const [okStatus, setOkStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [savingOKey, setSavingOKey] = useState(false)
  const [customModelDraft, setCustomModelDraft] = useState('')
  const [guideOpen, setGuideOpen] = useState(false)
  const sync = useSyncStatus()
  const syncing = !!sync?.signedIn
  const [toc, setToc] = useState<{ id: string; label: string }[]>([])
  const [activeToc, setActiveToc] = useState('')
  const tocLockUntil = useRef(0)

  // the jump-nav discovers sections from the DOM, so new sections join it
  // automatically
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>('.settings-section')]
    const list = els.map((el) => {
      const label = el.querySelector('h2')?.textContent ?? ''
      const id = 'sec-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      el.id = id
      return { id, label }
    })
    setToc(list)
    const root = document.querySelector('.main')
    const obs = new IntersectionObserver(
      (entries) => {
        // a just-clicked entry owns the highlight until its scroll settles —
        // bottom sections can never reach the observation band, and without
        // this the section above them would steal the highlight back
        if (Date.now() < tocLockUntil.current) return
        const hit = entries.find((e) => e.isIntersecting)
        if (hit) setActiveToc(hit.target.id)
      },
      { root, rootMargin: '-8% 0px -78% 0px' }
    )
    els.forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [])
  const [yourNameDraft, setYourNameDraft] = useState(settings.yourName)
  const [instrDraft, setInstrDraft] = useState(settings.summaryInstructions)
  const [backingUp, setBackingUp] = useState(false)
  const [claude, setClaude] = useState<{
    claudeFound: boolean
    configured: boolean
    claudeRunning: boolean
  } | null>(null)
  const [claudeNote, setClaudeNote] = useState<{ ok: boolean; msg: string } | null>(null)
  const [backupNote, setBackupNote] = useState<{ ok: boolean; msg: string } | null>(null)
  const [calDraft, setCalDraft] = useState('')
  const [ignoreDraft, setIgnoreDraft] = useState('')
  const [calStatus, setCalStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [connectingCal, setConnectingCal] = useState(false)
  const [storage, setStorage] = useState<{ count: number; totalBytes: number; audioBytes: number } | null>(null)
  const [usage, setUsage] = useState<UsageSummary | null>(null)
  // the newest Claude model in each family, so the choices name current versions
  const [lineup, setLineup] = useState<ClaudeLineup>(CLAUDE_FALLBACK)

  useEffect(() => {
    window.scribe.usage.get().then(setUsage)
    window.scribe.ai.claudeModels().then(setLineup)
  }, [])
  const [version, setVersion] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [updateBusy, setUpdateBusy] = useState(false)
  const [updateNote, setUpdateNote] = useState<{ ok: boolean; msg: string } | null>(null)
  const [updateReady, setUpdateReady] = useState(false)

  useEffect(() => {
    window.scribe.meetings.storageStats().then(setStorage)
    window.scribe.appVersion().then(setVersion)
    return window.scribe.update.onReady(() => setUpdateReady(true))
    window.scribe.claude.status().then(setClaude)
  }, [])

  useEffect(() => window.scribe.engine.onProgress(setDlProgress), [])

  function formatBytes(n: number): string {
    if (n >= 1073741824) return `${(n / 1073741824).toFixed(1)} GB`
    if (n >= 1048576) return `${(n / 1048576).toFixed(0)} MB`
    return `${Math.max(1, Math.round(n / 1024))} KB`
  }

  async function saveKey(): Promise<void> {
    const key = keyDraft.trim()
    if (!key) return
    setSavingKey(true)
    setKeyStatus(null)
    const test = await window.scribe.settings.testApiKey(key)
    if (!test.ok) {
      setKeyStatus({ ok: false, msg: test.error ?? 'Key check failed' })
      setSavingKey(false)
      return
    }
    const next = await window.scribe.settings.setApiKey(key)
    onChange(next)
    setKeyDraft('')
    setKeyStatus({ ok: true, msg: 'Key verified and saved securely.' })
    setSavingKey(false)
  }

  async function removeKey(): Promise<void> {
    const next = await window.scribe.settings.setApiKey(null)
    onChange(next)
    setKeyStatus(null)
  }

  async function saveOpenaiKey(): Promise<void> {
    const key = okDraft.trim()
    if (!key) return
    setSavingOKey(true)
    setOkStatus(null)
    const test = await window.scribe.settings.testOpenaiKey(key)
    if (!test.ok) {
      setOkStatus({ ok: false, msg: test.error ?? 'Key check failed' })
      setSavingOKey(false)
      return
    }
    onChange(await window.scribe.settings.setOpenaiKey(key))
    setOkDraft('')
    setOkStatus({ ok: true, msg: 'Key verified and saved securely.' })
    setSavingOKey(false)
  }

  async function removeOpenaiKey(): Promise<void> {
    onChange(await window.scribe.settings.setOpenaiKey(null))
    setOkStatus(null)
  }

  async function pickWhisper(model: WhisperModel): Promise<void> {
    const hasModel = engine?.models.includes(model)
    const next = await window.scribe.settings.update({ whisperModel: model })
    onChange(next)
    if (!hasModel) {
      setDownloading(model)
      try {
        await window.scribe.engine.setup(model)
      } finally {
        setDownloading(null)
        setDlProgress(null)
      }
    }
  }

  async function backupNow(): Promise<void> {
    setBackingUp(true)
    setBackupNote(null)
    try {
      const result = await window.scribe.backup.run()
      if (result) {
        setBackupNote({
          ok: true,
          msg: `Backed up to ${result.path} (${formatBytes(result.bytes)}).`
        })
      }
    } catch (err) {
      setBackupNote({
        ok: false,
        msg: err instanceof Error ? err.message : 'Backup failed.'
      })
    } finally {
      setBackingUp(false)
    }
  }

  async function connectClickupToken(): Promise<void> {
    const token = cuDraft.trim()
    if (!token) return
    setConnectingCu(true)
    setCuStatus(null)
    const st = await window.scribe.clickup.connect(token)
    setConnectingCu(false)
    if (st.connected) {
      onChange(await window.scribe.settings.get())
      setCuDraft('')
      setCuStatus({ ok: true, msg: `Connected as ${st.userName} · ${st.teamName}` })
    } else {
      setCuStatus({ ok: false, msg: st.error ?? 'Could not connect. Check the token.' })
    }
  }

  async function connectCalendar(): Promise<void> {
    const url = calDraft.trim()
    if (!url) return
    setConnectingCal(true)
    setCalStatus(null)
    const result = await window.scribe.calendar.connect(url)
    if (result.ok) {
      onChange(await window.scribe.settings.get())
      setCalDraft('')
      setCalStatus({
        ok: true,
        msg: `Connected: ${result.countThisWeek ?? 0} event${result.countThisWeek === 1 ? '' : 's'} in the next 7 days.`
      })
    } else {
      setCalStatus({ ok: false, msg: result.error ?? 'Could not read that feed.' })
    }
    setConnectingCal(false)
  }

  async function disconnectCalendar(): Promise<void> {
    onChange(await window.scribe.calendar.disconnect())
    setCalStatus(null)
  }

  async function addCalendarIgnore(): Promise<void> {
    const text = ignoreDraft.trim()
    if (!text || !settings) return
    onChange(await window.scribe.settings.update({
      calendarIgnores: [...settings.calendarIgnores, text]
    }))
    setIgnoreDraft('')
  }

  async function removeCalendarIgnore(text: string): Promise<void> {
    if (!settings) return
    onChange(await window.scribe.settings.update({
      calendarIgnores: settings.calendarIgnores.filter((t) => t !== text)
    }))
  }

  async function addPersonToDirectory(): Promise<void> {
    const name = personDraft.trim()
    if (!name) return
    onChange(await window.scribe.settings.update({ people: [...settings.people, name] }))
    setPersonDraft('')
  }

  return (
    <div className="settings-wrap">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <nav className="settings-toc" aria-label="Settings sections">
        {toc.map((s) => (
          <button
            key={s.id}
            className={activeToc === s.id ? 'active' : ''}
            onClick={() => {
              setActiveToc(s.id)
              tocLockUntil.current = Date.now() + 1000
              document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
          >
            {s.label}
          </button>
        ))}
      </nav>

      <div className="settings-sections">
      <section className="settings-section">
        <header className="settings-label">
          <h2>Appearance</h2>
          <p className="hint">Applies immediately, everywhere in the app.</p>
        </header>
        <div className="settings-body">
          <div className="theme-grid" role="radiogroup" aria-label="Color scheme">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`theme-opt ${settings.theme === t.id ? 'selected' : ''}`}
                role="radio"
                aria-checked={settings.theme === t.id}
                onClick={async () => {
                  document.documentElement.dataset.theme = t.id
                  onChange(await window.scribe.settings.update({ theme: t.id }))
                }}
              >
                <span className="theme-swatch" style={{ background: t.bg }} aria-hidden="true">
                  <span className="theme-swatch-dot" style={{ background: t.accent }} />
                </span>
                <span className="theme-name">{t.title}</span>
                <span className="opt-desc">{t.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Tabs</h2>
          <p className="hint">
            Choose which tabs show in the sidebar, so tools you haven&apos;t set up stay out of the
            way. Hiding a tab keeps everything in it; switch it back on anytime. Today and Settings
            always show.
          </p>
        </header>
        <div className="settings-body">
          {NAV_TABS.map((t) => (
            <SwitchRow
              key={t.id}
              title={t.label}
              desc={t.desc}
              checked={!settings.hiddenTabs.includes(t.id)}
              onToggle={async (on) =>
                onChange(
                  await window.scribe.settings.update({
                    hiddenTabs: on
                      ? settings.hiddenTabs.filter((id) => id !== t.id)
                      : [...settings.hiddenTabs, t.id]
                  })
                )
              }
            />
          ))}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>AI provider</h2>
          <p className="hint">
            Powers summaries, Ask, and speaker identification. Billed per use by the provider,
            typically 1–5 cents per meeting. Claude keys come from console.anthropic.com; ChatGPT
            keys from platform.openai.com. Keys are stored encrypted on this machine, and you can
            save both and switch anytime.
          </p>
        </header>
        <div className="settings-body">
          <div className="mode-toggle view-toggle" role="radiogroup" aria-label="AI service">
            <button
              className={settings.aiProvider === 'claude' ? 'active' : ''}
              role="radio"
              aria-checked={settings.aiProvider === 'claude'}
              onClick={async () =>
                onChange(await window.scribe.settings.update({ aiProvider: 'claude' }))
              }
            >
              Claude
            </button>
            <button
              className={settings.aiProvider === 'openai' ? 'active' : ''}
              role="radio"
              aria-checked={settings.aiProvider === 'openai'}
              onClick={async () =>
                onChange(await window.scribe.settings.update({ aiProvider: 'openai' }))
              }
            >
              ChatGPT
            </button>
          </div>
          {settings.aiProvider === 'openai' && !settings.hasOpenaiKey && (
            <p className="field-note error">ChatGPT is selected but has no key yet. Add one below.</p>
          )}

          <div className="card-subhead">Claude API key</div>
          {settings.hasApiKey ? (
            <div className="field-row">
              <span className="badge badge-quiet">API key saved ✓</span>
              <button className="btn btn-ghost btn-danger" onClick={removeKey}>
                Remove
              </button>
            </div>
          ) : (
            <div className="field-row">
              <input
                className="text-input"
                type="password"
                placeholder="sk-ant-…"
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveKey()}
                aria-label="Claude API key"
              />
              <button className="btn btn-primary" onClick={saveKey} disabled={savingKey || !keyDraft.trim()}>
                {savingKey ? 'Checking…' : 'Save'}
              </button>
            </div>
          )}
          {keyStatus && (
            <p className={`field-note ${keyStatus.ok ? 'ok' : 'error'}`} role="status">
              {keyStatus.msg}
            </p>
          )}

          <div className="card-subhead">ChatGPT API key</div>
          {settings.hasOpenaiKey ? (
            <div className="field-row">
              <span className="badge badge-quiet">API key saved ✓</span>
              <button className="btn btn-ghost btn-danger" onClick={removeOpenaiKey}>
                Remove
              </button>
            </div>
          ) : (
            <div className="field-row">
              <input
                className="text-input"
                type="password"
                placeholder="sk-…"
                value={okDraft}
                onChange={(e) => setOkDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveOpenaiKey()}
                aria-label="ChatGPT API key"
              />
              <button
                className="btn btn-primary"
                onClick={saveOpenaiKey}
                disabled={savingOKey || !okDraft.trim()}
              >
                {savingOKey ? 'Checking…' : 'Save'}
              </button>
            </div>
          )}
          {okStatus && (
            <p className={`field-note ${okStatus.ok ? 'ok' : 'error'}`} role="status">
              {okStatus.msg}
            </p>
          )}

          {usage && (usage.thisMonth.calls > 0 || usage.lastMonth) && (
            <p className="opt-desc">
              {formatUsd(usage.thisMonth.costUsd)} in AI usage this month
              {usage.lastMonth ? ` · ${formatUsd(usage.lastMonth.costUsd)} last month` : ''},
              estimated from token counts, tracked on this machine.
            </p>
          )}

          <div className="card-subhead">
            Default model · {settings.aiProvider === 'openai' ? 'ChatGPT' : 'Claude'}
          </div>
          {settings.aiProvider === 'claude' ? (
            <>
              <div className="opt-list" role="radiogroup" aria-label="Default summary model">
                {CLAUDE_FAMILIES.map((f) => (
                  <OptRow
                    key={f}
                    title={lineup[f].name}
                    desc={CLAUDE_FAMILY_DESC[f]}
                    selected={settings.claudeModel === f}
                    onSelect={async () => onChange(await window.scribe.settings.update({ claudeModel: f }))}
                  />
                ))}
              </div>
              <p className="opt-desc">
                Always the newest of each: Rowan checks with Anthropic once a day and moves to a new
                Haiku, Sonnet or Opus as soon as it&apos;s released.
              </p>
            </>
          ) : (
            <>
              <div className="opt-list" role="radiogroup" aria-label="Default summary model">
                {OPENAI_MODELS.map((m) => (
                  <OptRow
                    key={m.id}
                    title={m.title}
                    desc={m.desc}
                    selected={settings.openaiModel === m.id}
                    onSelect={async () =>
                      onChange(await window.scribe.settings.update({ openaiModel: m.id }))
                    }
                  />
                ))}
              </div>
              <div className="field-row">
                <input
                  className="text-input"
                  placeholder="Custom model id (for newer releases)"
                  value={customModelDraft}
                  onChange={(e) => setCustomModelDraft(e.target.value)}
                  aria-label="Custom ChatGPT model id"
                />
                <button
                  className="btn"
                  disabled={!customModelDraft.trim()}
                  onClick={async () => {
                    onChange(
                      await window.scribe.settings.update({ openaiModel: customModelDraft.trim() })
                    )
                    setCustomModelDraft('')
                  }}
                >
                  Use
                </button>
              </div>
              {!OPENAI_MODELS.some((m) => m.id === settings.openaiModel) && (
                <p className="opt-desc">Using custom model: {settings.openaiModel}</p>
              )}
            </>
          )}

          <div className="switch-row">
            <span className="switch-label">
              <span className="opt-title">Summarize automatically</span>
              <span className="opt-desc">
                {settings.autoSummarize
                  ? 'Every recording is summarized right after transcription.'
                  : 'Transcripts only; summarize meetings by hand.'}
              </span>
            </span>
            <button
              className={`switch ${settings.autoSummarize ? 'on' : ''}`}
              role="switch"
              aria-checked={settings.autoSummarize}
              aria-label="Summarize automatically"
              onClick={async () =>
                onChange(
                  await window.scribe.settings.update({ autoSummarize: !settings.autoSummarize })
                )
              }
            >
              <span className="switch-knob" aria-hidden="true" />
            </button>
          </div>

          <div>
            <label className="field-label" htmlFor="summary-instructions">
              Summary instructions
            </label>
            <textarea
              id="summary-instructions"
              className="text-input vocab-input"
              placeholder="e.g. Always list budget figures with what they are for. Call students “learners”. Keep action items to tasks for my team."
              value={instrDraft}
              onChange={(e) => setInstrDraft(e.target.value)}
              onBlur={async () => {
                if (instrDraft.trim() !== settings.summaryInstructions) {
                  onChange(await window.scribe.settings.update({ summaryInstructions: instrDraft }))
                }
              }}
            />
            <p className="opt-desc">
              Added to every summary from now on. For a one-off, open the menu next to Regenerate
              summary on a meeting and choose With instructions.
            </p>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Transcription</h2>
          <p className="hint">
            Runs entirely on this machine; audio never leaves it. Picking a model you haven&apos;t
            downloaded fetches it first.
          </p>
        </header>
        <div className="settings-body">
          <div className="opt-list" role="radiogroup" aria-label="Transcription model">
            {WHISPER_MODELS.map((m) => (
              <OptRow
                key={m.id}
                title={m.title}
                desc={m.desc}
                tag={
                  downloading === m.id
                    ? 'downloading…'
                    : engine?.models.includes(m.id)
                      ? 'downloaded'
                      : undefined
                }
                selected={settings.whisperModel === m.id}
                disabled={downloading !== null}
                onSelect={() => pickWhisper(m.id)}
              />
            ))}
          </div>
          {downloading && dlProgress && (
            <div className="setup-progress" aria-live="polite">
              {dlProgress.detail}
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: dlProgress.percent >= 0 ? `${dlProgress.percent}%` : '100%',
                    opacity: dlProgress.percent >= 0 ? 1 : 0.35
                  }}
                />
              </div>
            </div>
          )}
          <VocabList settings={settings} onChange={onChange} />
          <SwitchRow
            title="Add words from the calendar invite"
            desc="Each meeting also gets the invitees' names and the unusual words in its title (product names, acronyms, codenames), for that meeting only."
            checked={settings.vocabFromCalendar}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ vocabFromCalendar: v }))
            }
          />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Voice recognition</h2>
          <p className="hint">
            Works out who is speaking from how they sound, on this machine. Voiceprints (a few
            hundred numbers per voice) are kept only here and never leave it; transcripts keep
            their names if you forget them.
          </p>
        </header>
        <div className="settings-body">
          <VoiceRecognition settings={settings} onChange={onChange} />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Auto-end recordings</h2>
          <p className="hint">
            For the meetings you walk away from. Either rule shows a 30-second warning first, with
            a &ldquo;Keep recording&rdquo; button, and pausing on purpose never counts as silence.
          </p>
        </header>
        <div className="settings-body">
          <SwitchRow
            title="Stop when the audio goes quiet"
            desc="Nothing on your mic or from the call for a stretch: the meeting is over and the recorder is still running."
            checked={settings.autoEndSilence}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ autoEndSilence: v }))
            }
          />
          {settings.autoEndSilence && (
            <MinutesRow
              label="Silence before stopping"
              value={settings.autoEndSilenceMinutes}
              onCommit={async (v) =>
                onChange(await window.scribe.settings.update({ autoEndSilenceMinutes: v }))
              }
            />
          )}
          <SwitchRow
            title="Stop after the scheduled end"
            desc={
              settings.hasCalendar
                ? 'Recordings started inside a calendar event stop once they run well past its end time.'
                : 'Needs a connected calendar. The scheduled end comes from the event the recording started in.'
            }
            checked={settings.autoEndOverrun}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ autoEndOverrun: v }))
            }
          />
          {settings.autoEndOverrun && (
            <MinutesRow
              label="Grace past the scheduled end"
              value={settings.autoEndOverrunMinutes}
              onCommit={async (v) =>
                onChange(await window.scribe.settings.update({ autoEndOverrunMinutes: v }))
              }
            />
          )}
          <SwitchRow
            title="Stop when the call ends"
            desc="Virtual meetings stop once Webex, Teams, or whichever app ran the call lets go of your microphone. Uses the call detection below."
            checked={settings.autoEndCallEnded}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ autoEndCallEnded: v }))
            }
          />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Call detection</h2>
          <p className="hint">
            Catches the calls your calendar never knew about, and tells the recorder when a call
            is over. Rowan watches which app holds your microphone, the same thing the mic icon in
            the taskbar shows; it never listens to another app&apos;s audio.
          </p>
        </header>
        <div className="settings-body">
          <CallDetection settings={settings} onChange={onChange} />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Workday</h2>
          <p className="hint">
            Times the three daily briefs on Today: the morning brief when your day starts, a
            midday check-in at noon, and an end-of-day wrap half an hour before your day ends.
            Each replaces the one before it.
          </p>
        </header>
        <div className="settings-body">
          <div className="field-row">
            <label className="cu-control">
              Start
              <input
                type="time"
                className="text-input"
                value={settings.workdayStart}
                onChange={async (e) =>
                  onChange(await window.scribe.settings.update({ workdayStart: e.target.value }))
                }
              />
            </label>
            <label className="cu-control">
              End
              <input
                type="time"
                className="text-input"
                value={settings.workdayEnd}
                onChange={async (e) =>
                  onChange(await window.scribe.settings.update({ workdayEnd: e.target.value }))
                }
              />
            </label>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Calendar</h2>
          <p className="hint">
            Read-only, via your calendar&apos;s secret iCal address, stored encrypted on this
            machine. Powers the Today view and titles recordings after their events. In Outlook on
            the web: Settings → Calendar → Shared calendars → Publish a calendar, then copy the ICS
            link. In Google Calendar: your calendar&apos;s settings → Integrate calendar → Secret
            address in iCal format.
          </p>
        </header>
        <div className="settings-body">
          {settings.hasCalendar ? (
            <div className="field-row">
              <span className="badge badge-quiet">Calendar connected ✓</span>
              <button className="btn btn-ghost btn-danger" onClick={disconnectCalendar}>
                Remove
              </button>
            </div>
          ) : (
            <div className="field-row">
              <input
                className="text-input"
                type="password"
                placeholder="https://…/calendar.ics"
                value={calDraft}
                onChange={(e) => setCalDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && connectCalendar()}
                aria-label="Calendar iCal address"
              />
              <button
                className="btn btn-primary"
                onClick={connectCalendar}
                disabled={connectingCal || !calDraft.trim()}
              >
                {connectingCal ? 'Checking…' : 'Connect'}
              </button>
            </div>
          )}
          {settings.hasCalendar && (
            <div className="cal-ignores">
              <p className="hint">
                Hide events whose title contains any of these (planning blocks, lunch, focus
                time). Hidden events disappear from Today, the calendar, briefs, recaps, and the
                record nudge, and recordings never take their names. You can also hover an event
                on Today and click Hide.
              </p>
              {settings.calendarIgnores.length > 0 && (
                <div className="cal-ignore-chips">
                  {settings.calendarIgnores.map((t) => (
                    <span className="cal-ignore-chip" key={t}>
                      {t}
                      <button
                        onClick={() => removeCalendarIgnore(t)}
                        aria-label={`Stop hiding "${t}"`}
                        title="Stop hiding these events"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="field-row">
                <input
                  className="text-input"
                  placeholder="e.g. Lunch, Plan the day"
                  value={ignoreDraft}
                  onChange={(e) => setIgnoreDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addCalendarIgnore()}
                  aria-label="Hide events whose title contains"
                />
                <button className="btn" onClick={addCalendarIgnore} disabled={!ignoreDraft.trim()}>
                  Hide events
                </button>
              </div>
            </div>
          )}
          {calStatus && (
            <p className={`field-note ${calStatus.ok ? 'ok' : 'error'}`} role="status">
              {calStatus.msg}
            </p>
          )}
          {settings.hasCalendar && (
            <div className="switch-row">
              <span className="switch-label">
                <span className="opt-title">Nudge to record</span>
                <span className="opt-desc">
                  Notify as a meeting with a call link or room starts and nothing is recording.
                  Clicking the notification joins the call and starts recording.
                </span>
              </span>
              <button
                className={`switch ${settings.recordNudge ? 'on' : ''}`}
                role="switch"
                aria-checked={settings.recordNudge}
                aria-label="Nudge to record"
                onClick={async () =>
                  onChange(
                    await window.scribe.settings.update({ recordNudge: !settings.recordNudge })
                  )
                }
              >
                <span className="switch-knob" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>ClickUp</h2>
          <p className="hint">
            Powers the ClickUp page and “Send to ClickUp” on meeting action items. Uses your
            personal API token, stored encrypted on this machine: in ClickUp, click your avatar →
            Settings → Apps → API Token → Generate/Copy.
          </p>
        </header>
        <div className="settings-body">
          {settings.hasClickup ? (
            <div className="field-row">
              <span className="badge badge-quiet">ClickUp connected ✓</span>
              <button
                className="btn btn-ghost btn-danger"
                onClick={async () => {
                  onChange(await window.scribe.clickup.disconnect())
                  setCuStatus(null)
                }}
              >
                Remove
              </button>
            </div>
          ) : (
            <div className="field-row">
              <input
                className="text-input"
                type="password"
                placeholder="pk_…"
                value={cuDraft}
                onChange={(e) => setCuDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && connectClickupToken()}
                aria-label="ClickUp personal API token"
              />
              <button
                className="btn btn-primary"
                onClick={connectClickupToken}
                disabled={connectingCu || !cuDraft.trim()}
              >
                {connectingCu ? 'Checking…' : 'Connect'}
              </button>
            </div>
          )}
          {cuStatus && (
            <p className={`field-note ${cuStatus.ok ? 'ok' : 'error'}`} role="status">
              {cuStatus.msg}
            </p>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Team directory</h2>
          <p className="hint">
            Offered when assigning action items. Assigning a new name or naming a speaker adds
            people here automatically. The People page is the full directory: titles, contact
            info, reporting lines, and CSV import live there.
          </p>
        </header>
        <div className="settings-body">
          <label className="field-label" htmlFor="your-name-input">
            Your name
          </label>
          <input
            id="your-name-input"
            className="text-input"
            placeholder="e.g. Tyler"
            value={yourNameDraft}
            onChange={(e) => setYourNameDraft(e.target.value)}
            onBlur={async () => {
              if (yourNameDraft.trim() !== settings.yourName) {
                onChange(await window.scribe.settings.update({ yourName: yourNameDraft }))
              }
            }}
            aria-label="Your name"
          />
          <p className="opt-desc">
            So action items assigned to your name in a meeting count as yours (“Me”), not as a
            separate person.
          </p>
          <div className="field-row">
            <input
              className="text-input"
              placeholder="Add a name"
              value={personDraft}
              onChange={(e) => setPersonDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addPersonToDirectory()}
              aria-label="Add a person to the team directory"
            />
            <button className="btn" onClick={addPersonToDirectory} disabled={!personDraft.trim()}>
              Add
            </button>
          </div>
          {settings.people.length > 0 ? (
            <>
              <button
                className="cu-section-head dir-toggle"
                onClick={() => setPeopleOpen(!peopleOpen)}
                aria-expanded={peopleOpen}
              >
                <span className={`cu-section-chevron ${peopleOpen ? 'open' : ''}`}>›</span>
                <span className="card-subhead">
                  {settings.people.length} {settings.people.length === 1 ? 'person' : 'people'}
                </span>
              </button>
              {peopleOpen && (
                <div className="dir-list" role="list">
                  {settings.people.map((p) => (
                    <div className="dir-row" role="listitem" key={p}>
                      <span className="dir-name">{p}</span>
                      <button
                        className="dir-remove"
                        aria-label={`Remove ${p} from directory`}
                        onClick={async () =>
                          onChange(
                            await window.scribe.settings.update({
                              people: settings.people.filter((x) => x !== p)
                            })
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="opt-desc">Nobody yet. Add your usual meeting crowd.</p>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Storage</h2>
          <p className="hint">
            {syncing
              ? 'Meetings live on this PC and sync to your hub. '
              : 'Meetings live on this machine only. '}
            Reclaim space from any meeting&apos;s page with &ldquo;Delete audio, keep notes&rdquo;.
          </p>
        </header>
        <div className="settings-body">
          {storage && storage.count > 0 ? (
            <>
              <p className="hint">
                {storage.count} {storage.count === 1 ? 'meeting' : 'meetings'} ·{' '}
                {formatBytes(storage.totalBytes)} total
              </p>
              <div className="storage-bar" aria-hidden="true">
                <div
                  className="storage-audio"
                  style={{
                    width: `${storage.totalBytes ? Math.round((storage.audioBytes / storage.totalBytes) * 100) : 0}%`
                  }}
                />
              </div>
              <p className="opt-desc storage-legend">
                <span className="legend-dot audio" /> Audio {formatBytes(storage.audioBytes)}
                <span className="legend-dot rest" /> Transcripts &amp; notes{' '}
                {formatBytes(Math.max(0, storage.totalBytes - storage.audioBytes))}
              </p>
            </>
          ) : (
            <p className="opt-desc">No meetings stored yet.</p>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Claude app</h2>
          <p className="hint">
            Connect the Claude Desktop app to your meeting library (read-only, via a local MCP
            server). Then Claude can answer questions about your meetings, build reports and
            spreadsheets from them, or create tasks in tools like ClickUp. Your data only goes
            where you send it in a conversation. Order matters: quit Claude Desktop fully (tray →
            Quit), connect here, then start it.
          </p>
        </header>
        <div className="settings-body">
          {claude?.configured ? (
            <div className="field-row">
              <span className="badge badge-quiet">Connected to Claude Desktop ✓</span>
              <button
                className="btn btn-ghost btn-danger"
                onClick={async () => {
                  setClaude(await window.scribe.claude.disconnect())
                  setClaudeNote(null)
                }}
              >
                Disconnect
              </button>
            </div>
          ) : (
            <div className="field-row">
              <button
                className="btn btn-primary"
                onClick={async () => {
                  setClaudeNote(null)
                  try {
                    setClaude(await window.scribe.claude.connect())
                    setClaudeNote({
                      ok: true,
                      msg: 'Connected. Now start Claude Desktop. It lists meetingscribe under Settings → Developer and in the chat tools menu.'
                    })
                  } catch (err) {
                    setClaudeNote({
                      ok: false,
                      msg: err instanceof Error ? err.message : 'Could not update the Claude config.'
                    })
                  }
                }}
              >
                Connect Claude Desktop
              </button>
              {claude && !claude.claudeFound && (
                <span className="opt-desc">Claude Desktop not detected on this PC.</span>
              )}
            </div>
          )}
          {claudeNote && (
            <p className={`field-note ${claudeNote.ok ? 'ok' : 'error'}`} role="status">
              {claudeNote.msg}
            </p>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>System</h2>
          <p className="hint">
            Keep Rowan AIO on duty in the background. The record nudge and calendar only
            work while the app is running.
          </p>
        </header>
        <div className="settings-body">
          <SwitchRow
            title="Close to tray"
            desc="The ✕ button hides the app to the system tray instead of quitting. Quit from the tray menu."
            checked={settings.closeToTray}
            onToggle={async (v) => onChange(await window.scribe.settings.update({ closeToTray: v }))}
          />
          <SwitchRow
            title="Launch at login"
            desc="Start hidden in the tray when Windows starts. (Applies to the installed app, not dev runs.)"
            checked={settings.launchAtLogin}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ launchAtLogin: v }))
            }
          />
          <SwitchRow
            title="Global record shortcut"
            desc="Ctrl+Alt+R brings Rowan AIO forward on the Record page from anywhere."
            checked={settings.recordHotkey}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ recordHotkey: v }))
            }
          />
          <SwitchRow
            title="Keep computer awake"
            desc="Nudges the mouse by one pixel every minute or two, so Windows doesn't lock and Teams doesn't show you as Away."
            checked={settings.keepAwake}
            onToggle={async (v) => onChange(await window.scribe.settings.update({ keepAwake: v }))}
          />
          {settings.keepAwake && (
            <>
              <SwitchRow
                title="Follow a daily schedule"
                desc="Only stay awake during working hours, pausing over the break. No need to remember to switch it off at the end of the day."
                checked={settings.keepAwakeScheduled}
                onToggle={async (v) =>
                  onChange(await window.scribe.settings.update({ keepAwakeScheduled: v }))
                }
              />
              {settings.keepAwakeScheduled && (
                <div className="ka-times">
                  <label>
                    Active
                    <input
                      type="time"
                      className="text-input"
                      value={settings.keepAwakeStart}
                      onChange={async (e) =>
                        onChange(
                          await window.scribe.settings.update({ keepAwakeStart: e.target.value })
                        )
                      }
                    />
                    –
                    <input
                      type="time"
                      className="text-input"
                      value={settings.keepAwakeEnd}
                      onChange={async (e) =>
                        onChange(
                          await window.scribe.settings.update({ keepAwakeEnd: e.target.value })
                        )
                      }
                    />
                  </label>
                  <label>
                    Break
                    <input
                      type="time"
                      className="text-input"
                      value={settings.keepAwakeBreakStart}
                      onChange={async (e) =>
                        onChange(
                          await window.scribe.settings.update({
                            keepAwakeBreakStart: e.target.value
                          })
                        )
                      }
                    />
                    –
                    <input
                      type="time"
                      className="text-input"
                      value={settings.keepAwakeBreakEnd}
                      onChange={async (e) =>
                        onChange(
                          await window.scribe.settings.update({ keepAwakeBreakEnd: e.target.value })
                        )
                      }
                    />
                  </label>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Mail</h2>
          <p className="hint">
            Rowan can&rsquo;t talk to Exchange directly, because Rowan University requires an
            administrator to approve any app that reads mail. Instead a Power Automate flow
            files each new message into a OneDrive folder, and Rowan reads that folder off
            disk. No password, no tokens, nothing to approve. Point this at the synced folder
            holding the <code>in</code> subfolder.
          </p>
          <p className="hint">
            New to this?{' '}
            <button className="link-btn" onClick={() => setGuideOpen(true)}>
              Follow the setup guide
            </button>.{' '}
            It walks through both Power Automate flows step by step, with every expression
            ready to copy.
          </p>
        </header>
        <div className="settings-body">
          <div className="field-row">
            {settings.mailFolder ? (
              <>
                <span className="opt-desc backup-folder" title={settings.mailFolder}>
                  Reading {settings.mailFolder}
                </span>
                <button
                  className="btn btn-ghost"
                  onClick={async () => onChange(await window.scribe.mail.forgetFolder())}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn"
                  onClick={async () => onChange(await window.scribe.mail.chooseFolder())}
                >
                  Choose mail folder…
                </button>
                <button className="btn btn-ghost" onClick={() => setGuideOpen(true)}>
                  Setup guide
                </button>
              </>
            )}
          </div>
          <div className="switch-row">
            <span className="switch-label">
              <span className="opt-title">Mail assistant</span>
              <span className="opt-desc">
                {!settings.mailAssistant
                  ? 'Off. Mail arrives unsorted.'
                  : settings.aiReady
                    ? 'Sorts new mail into priority, normal, and low as it lands, with a one-line gist, and writes the handoff you see when no conversation is open. Uses your AI key; with Haiku it costs cents a day.'
                    : 'Turns on once an AI key is added above.'}
              </span>
            </span>
            <button
              className={`switch ${settings.mailAssistant ? 'on' : ''}`}
              role="switch"
              aria-checked={settings.mailAssistant}
              aria-label="Mail assistant"
              onClick={async () =>
                onChange(
                  await window.scribe.settings.update({ mailAssistant: !settings.mailAssistant })
                )
              }
            >
              <span className="switch-knob" aria-hidden="true" />
            </button>
          </div>
          <MailSignature settings={settings} onChange={onChange} />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Sync</h2>
          <p className="hint">
            Keep your library the same on every PC you use. Everything still lives on this PC; sync
            keeps a copy in your private hub and folds in what your other devices changed. Only
            your account can read it. API keys and this machine&apos;s own settings (folders,
            startup, the speech model) stay here.
          </p>
        </header>
        <div className="settings-body">
          <SyncSettings status={sync} />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Backup</h2>
          <p className="hint">
            The library lives in one folder on this PC. Back it up on demand, or pick a folder
            (a synced one works well) for automatic weekly backups. The last 8 are kept.
          </p>
        </header>
        <div className="settings-body">
          <div className="field-row">
            <button className="btn" onClick={backupNow} disabled={backingUp}>
              {backingUp ? 'Backing up…' : 'Back up now…'}
            </button>
            {settings.backupFolder ? (
              <>
                <span className="opt-desc backup-folder" title={settings.backupFolder}>
                  Weekly → {settings.backupFolder}
                </span>
                <button
                  className="btn btn-ghost"
                  onClick={async () =>
                    onChange(await window.scribe.settings.update({ backupFolder: null }))
                  }
                >
                  Turn off weekly
                </button>
              </>
            ) : (
              <button
                className="btn btn-ghost"
                onClick={async () => onChange(await window.scribe.backup.chooseFolder())}
              >
                Choose weekly backup folder…
              </button>
            )}
          </div>
          {backupNote && (
            <p className={`field-note ${backupNote.ok ? 'ok' : 'error'}`} role="status">
              {backupNote.msg}
            </p>
          )}
          <SwitchRow
            title="Skip audio in backups"
            desc="Transcripts, summaries, and notes only, so archives stay small. Audio is the bulky part."
            checked={settings.backupSkipAudio}
            onToggle={async (v) =>
              onChange(await window.scribe.settings.update({ backupSkipAudio: v }))
            }
          />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>Privacy</h2>
        </header>
        <div className="settings-body">
          {syncing ? (
            <p className="opt-desc">
              Audio is recorded and transcribed only on your own PCs. Sync is on, so your
              transcripts, summaries, notes and workspace (planner, tickets, links, people, toolbox
              and the rest) are kept in your private sync hub for your other devices, along with
              {sync && sync.audioDays > 0
                ? ` recordings from the last ${sync.audioDays} ${sync.audioDays === 1 ? 'day' : 'days'}`
                : ' no recordings'}
              . Only your account can read them, though the hub&apos;s administrator can see what
              is stored. Delete a meeting and it is removed from the hub and your other PCs too.
              The other things that go over the network: transcript text sent to your AI provider
              when you summarize or ask questions (not used to train models under Anthropic&apos;s
              commercial terms), and read-only fetches of your calendar feed.
            </p>
          ) : (
            <p className="opt-desc">
              Audio is recorded, transcribed, and stored only on this PC. Recordings never leave
              it. Exactly two things ever go over the network: transcript text sent to
              Anthropic&apos;s Claude API when you summarize or ask questions (not used to train
              models under Anthropic&apos;s commercial terms), and read-only fetches of your
              calendar feed. Delete a meeting and it is gone; there is no cloud copy.
            </p>
          )}
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-label">
          <h2>About</h2>
        </header>
        <div className="settings-body">
          <p className="opt-desc">
            Rowan AIO {version ? `v${version}` : ''} · updates install automatically from{' '}
            <a href="https://github.com/tylerjkells/rowan-aio/releases" target="_blank" rel="noreferrer">
              GitHub releases
            </a>
            .
          </p>
          <div className="field-row">
            <button className="btn btn-ghost" onClick={() => setHistoryOpen(true)}>
              Version history
            </button>
            {updateReady ? (
              <button className="btn btn-primary" onClick={() => window.scribe.update.install()}>
                Restart to update
              </button>
            ) : (
              <button
                className="btn"
                disabled={updateBusy}
                onClick={async () => {
                  setUpdateBusy(true)
                  setUpdateNote(null)
                  const r = await window.scribe.update.check()
                  setUpdateBusy(false)
                  if (r.status === 'downloading') {
                    setUpdateNote({
                      ok: true,
                      msg: `Version ${r.version} is downloading. The restart button appears here (and in the sidebar) when it's ready.`
                    })
                  } else if (r.status === 'current') {
                    setUpdateNote({ ok: true, msg: 'You are on the latest version.' })
                  } else {
                    setUpdateNote({ ok: false, msg: r.error ?? 'Could not check for updates.' })
                  }
                }}
              >
                {updateBusy ? 'Checking…' : 'Check for updates'}
              </button>
            )}
          </div>
          {updateNote && (
            <p className={`field-note ${updateNote.ok ? 'ok' : 'error'}`} role="status">
              {updateNote.msg}
            </p>
          )}
        </div>
      </section>
      </div>
      {guideOpen && <MailGuideDialog onClose={() => setGuideOpen(false)} />}
      {historyOpen && <VersionHistory onClose={() => setHistoryOpen(false)} />}
    </div>
  )
}
