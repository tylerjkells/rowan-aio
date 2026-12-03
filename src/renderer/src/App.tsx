import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AppSettings,
  AutoEndReason,
  EngineStatus,
  MeetingListItem,
  NavRequest,
  NavTab,
  RecordingMode
} from '../../shared/types'
import { NAV_TABS } from '../../shared/tabs'
import { startRecording, type RecorderHandles } from './recorder'
import { ResumeOffer, RESUME_OFFER_MS, type ResumeOfferInfo } from './ResumeOffer'
import { retranscribeMeeting } from './retranscribe'
import { LibraryView } from './views/Library'
import { RecordView } from './views/Record'
import { MeetingView } from './views/MeetingDetail'
import { SettingsView } from './views/Settings'
import { ActionsView } from './views/Actions'
import { ImportView } from './views/Import'
import { AutoEndWatch } from './AutoEnd'
import { TodayView } from './views/Today'
import { PeopleView, PersonView } from './views/People'
import { LinksView } from './views/Links'
import { BrandView } from './views/Brand'
import { ProjectsView } from './views/Projects'
import { PlannerView } from './views/Planner'
import { MailView } from './views/Mail'
import { ToolboxView } from './views/Toolbox'
import { SeriesView } from './views/Series'
import { TicketsView } from './views/Tickets'
import { DashboardsView } from './views/Dashboards'
import { AskWidget } from './AskWidget'
import { Digest } from './Digest'
import { WhatsNew } from './WhatsNew'
import {
  MicIcon,
  ListIcon,
  GearIcon,
  CheckIcon,
  TodayIcon,
  UsersIcon,
  LinkIcon,
  PaletteIcon,
  BoardIcon,
  PlannerIcon,
  MailIcon,
  TicketIcon,
  GaugeIcon,
  WrenchIcon,
  formatDuration
} from './ui'

export type View =
  | { name: 'today' }
  | { name: 'library'; query?: string }
  | { name: 'record'; autostart?: { mode: RecordingMode; nonce: number } }
  | { name: 'meeting'; id: string; at?: number }
  | { name: 'actions' }
  | { name: 'people' }
  | { name: 'person'; person: string }
  | { name: 'links' }
  | { name: 'brand' }
  | { name: 'projects' }
  | { name: 'planner'; id?: string }
  | { name: 'mail' }
  | { name: 'tickets' }
  | { name: 'dashboards' }
  | { name: 'toolbox' }
  | { name: 'series'; title: string }
  | { name: 'import' }
  | { name: 'settings' }

/**
 * Which synced data each page shows. When a sync pass changes any of it the
 * page is rebuilt so it reloads; pages not listed either take their data as
 * props (the library) or update themselves (a meeting, via meeting:updated).
 */
const VIEW_SYNC_AREAS: Partial<Record<View['name'], string[]>> = {
  today: ['meetings', 'planner', 'links', 'today', 'settings'],
  series: ['meetings'],
  actions: ['meetings'],
  people: ['people', 'meetings', 'settings'],
  person: ['people', 'meetings', 'settings'],
  links: ['links'],
  brand: ['brand'],
  planner: ['planner'],
  tickets: ['tickets'],
  toolbox: ['toolbox']
}

/** typing somewhere: a rebuild now would throw the draft away */
function editing(): boolean {
  const el = document.activeElement as HTMLElement | null
  if (!el) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

/** compact live timer for the sidebar recording indicator */
function RecTicker({ rec }: { rec: RecorderHandles }): React.JSX.Element {
  const [, force] = useState(0)
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 500)
    return () => clearInterval(t)
  }, [])
  return <>{formatDuration(rec.elapsedMs())}</>
}

export default function App(): React.JSX.Element {
  const [view, setView] = useState<View>({ name: 'today' })
  const [meetings, setMeetings] = useState<MeetingListItem[]>([])
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  // the live recorder is held here so it survives view changes
  const [rec, setRec] = useState<RecorderHandles | null>(null)
  const [paused, setPaused] = useState(false)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [digestRequested, setDigestRequested] = useState(false)
  const [channel, setChannel] = useState<'stable' | 'test' | 'dev'>('stable')
  // finishing state lives here because a recording can also be stopped by the
  // auto-end watchdog while the user is on some other page
  const [finishing, setFinishing] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  // a recording that stopped without being asked to (auto-end, or a crash),
  // offered back for a while in case the meeting is still going
  const [resumeOffer, setResumeOffer] = useState<ResumeOfferInfo | null>(null)
  // the Dashboards tab stays mounted once opened, so its pages (and their
  // sign-ins) do not reload every time you come back to it
  const [dashboardsSeen, setDashboardsSeen] = useState(false)
  if (view.name === 'dashboards' && !dashboardsSeen) setDashboardsSeen(true)
  // bumped to rebuild the current page after sync changed what it shows
  const [syncEpoch, setSyncEpoch] = useState(0)
  const viewRef = useRef(view)
  viewRef.current = view

  useEffect(() => window.scribe.update.onReady(setUpdateVersion), [])

  useEffect(() => {
    window.scribe.appChannel().then(setChannel)
  }, [])

  // links, the tray, the hotkey, and notifications ask the main process to
  // show a page (or start recording); collect the request when it nudges us,
  // and once at startup in case it arrived while the window was loading
  useEffect(() => {
    const apply = (req: NavRequest | null): void => {
      if (!req) return
      const v = req.view
      if (v.name === 'record') {
        setView({
          name: 'record',
          ...(req.autostart ? { autostart: { mode: req.autostart, nonce: Date.now() } } : {})
        })
      } else {
        setView(v)
      }
    }
    const onNav = (): void => {
      window.scribe.nav.take(true).then(apply)
    }
    window.addEventListener('rowan-nav', onNav)
    window.scribe.nav.take(false).then(apply)
    return () => window.removeEventListener('rowan-nav', onNav)
  }, [])

  const refreshMeetings = useCallback(() => {
    window.scribe.meetings.list().then(setMeetings)
  }, [])

  useEffect(() => {
    refreshMeetings()
    window.scribe.settings.get().then(setSettings)
    window.scribe.engine.status().then(setEngine)
    const off = window.scribe.meetings.onUpdated(() => refreshMeetings())
    return off
  }, [refreshMeetings])

  // another device changed data: refresh what's on screen, without
  // yanking a page out from under someone mid-edit
  useEffect(() => {
    // the page waiting for its rebuild until the person stops typing
    let pending: string | null = null
    const rebuild = (): void => {
      if (editing()) {
        pending = viewRef.current.name
        return
      }
      pending = null
      setSyncEpoch((n) => n + 1)
    }
    const onFocusOut = (): void => {
      if (pending === null) return
      setTimeout(() => {
        // moved to another page meanwhile: that one loaded fresh anyway
        if (pending !== viewRef.current.name) pending = null
        else rebuild()
      }, 0)
    }
    document.addEventListener('focusout', onFocusOut)
    const off = window.scribe.sync.onChanged((c) => {
      refreshMeetings()
      if (c.areas.includes('settings')) window.scribe.settings.get().then(setSettings)
      const v = viewRef.current
      if (v.name === 'meeting' && c.removedMeetings.includes(v.id)) {
        setView({ name: 'library' })
        return
      }
      const touched =
        (VIEW_SYNC_AREAS[v.name] ?? []).some((a) => c.areas.includes(a)) ||
        // past a handful of meetings there are no per-meeting updates
        (v.name === 'meeting' && c.meetings.includes(v.id) && c.meetings.length > 20)
      if (touched) rebuild()
    })
    return () => {
      off()
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [refreshMeetings])

  // phone recordings this PC took from the hub: decode each and run it through
  // the normal pipeline, one at a time, and never while a recording is live
  const recording = rec !== null
  useEffect(() => {
    if (recording) return
    let stopped = false
    let draining = false
    const settled = (id: string): Promise<void> =>
      new Promise((resolve) => {
        const check = (): void => {
          window.scribe.meetings.get(id).then((m) => {
            const busy = m && ['recorded', 'transcribing', 'identifying', 'summarizing'].includes(m.stage)
            if (!busy || stopped) {
              clearInterval(timer)
              resolve()
            }
          })
        }
        const timer = setInterval(check, 5000)
        check()
      })
    const drain = async (): Promise<void> => {
      if (draining) return
      draining = true
      try {
        while (!stopped) {
          const id = await window.scribe.sync.nextUpload()
          if (!id) break
          try {
            await retranscribeMeeting(id, () => {})
            await window.scribe.sync.uploadDone(id)
            await settled(id)
          } catch (err) {
            const msg = err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err)
            await window.scribe.sync.uploadDone(id, msg)
          }
        }
      } finally {
        draining = false
      }
    }
    void drain()
    const off = window.scribe.sync.onUploadWaiting(() => void drain())
    return () => {
      stopped = true
      off()
    }
  }, [recording])

  // guard against losing an active recording by closing the window
  useEffect(() => {
    if (!rec) return
    const guard = (e: BeforeUnloadEvent): void => {
      e.preventDefault()
      e.returnValue = false
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [rec])

  const openMeeting = (id: string, at?: number): void => setView({ name: 'meeting', id, at })

  // a recording cut off by a crash or power cut was rescued at startup
  useEffect(() => {
    window.scribe.rec
      .recovered()
      .then((offers) => {
        const last = offers[0]
        if (last) {
          setResumeOffer({ id: last.id, title: last.title, reason: 'crash', until: Date.now() + RESUME_OFFER_MS })
        }
      })
      .catch(() => {})
  }, [])

  const dismissResumeOffer = useCallback(() => setResumeOffer(null), [])

  /**
   * Carry on recording a meeting that stopped: the new audio and transcript
   * go on the end of it. Rejects with a reason to show when it can't.
   */
  const resumeRecording = useCallback(
    async (id: string): Promise<void> => {
      if (rec || finishing) throw new Error('Stop the current recording first.')
      const check = await window.scribe.rec.canResume(id)
      if (!check.ok) throw new Error(check.reason)
      const handles = await startRecording(check.mode, { id, title: check.title })
      setRec(handles)
      setPaused(false)
      setStopError(null)
      setResumeOffer(null)
      setView({ name: 'record' })
    },
    [rec, finishing]
  )

  /** the one way a recording ends: by the stop button or by the auto-end rules */
  const stopRecording = useCallback(
    async (autoEnd: AutoEndReason | null = null): Promise<void> => {
      if (!rec || finishing) return
      setFinishing(true)
      setStopError(null)
      try {
        const meeting = await rec.stop(autoEnd)
        setRec(null)
        setPaused(false)
        refreshMeetings()
        setView({ name: 'meeting', id: meeting.id })
        // stopped by the rules rather than by hand: it may have been wrong
        setResumeOffer(
          autoEnd
            ? { id: meeting.id, title: meeting.title, reason: autoEnd, until: Date.now() + RESUME_OFFER_MS }
            : null
        )
      } catch (err) {
        setStopError(err instanceof Error ? err.message : 'Failed to save recording')
        setView({ name: 'record' })
      } finally {
        setFinishing(false)
      }
    },
    [rec, finishing, refreshMeetings]
  )

  // tabs switched off in Settings leave the sidebar; their pages stay
  // reachable from links elsewhere (Today's brief, for one)
  const hiddenTabs = new Set(settings?.hiddenTabs ?? [])
  const shows = (tab: NavTab): boolean => !hiddenTabs.has(tab)
  const groupShows = (group: 'Meetings' | 'Workspace'): boolean =>
    NAV_TABS.some((t) => t.group === group && shows(t.id))
  const flush =
    view.name === 'mail' || view.name === 'projects' || view.name === 'planner' || view.name === 'tickets'

  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          Rowan AIO
          {channel !== 'stable' && <span className="channel-chip">{channel}</span>}
        </div>
        {/* the tabs scroll on a short window; the brand and the buttons below stay put */}
        <div className="sidebar-nav">
          <button
            className={`nav-btn ${view.name === 'today' ? 'active' : ''}`}
            onClick={() => setView({ name: 'today' })}
          >
            <TodayIcon /> Today
          </button>
          {groupShows('Meetings') && <div className="nav-section">Meetings</div>}
          {shows('library') && (
            <button
              className={`nav-btn ${
                view.name === 'library' ||
                view.name === 'meeting' ||
                view.name === 'series' ||
                view.name === 'import'
                  ? 'active'
                  : ''
              }`}
              onClick={() => setView({ name: 'library' })}
            >
              <ListIcon /> Library
            </button>
          )}
          {shows('actions') && (
            <button
              className={`nav-btn ${view.name === 'actions' ? 'active' : ''}`}
              onClick={() => setView({ name: 'actions' })}
            >
              <CheckIcon /> Action items
            </button>
          )}
          {groupShows('Workspace') && <div className="nav-section">Workspace</div>}
          {shows('people') && (
            <button
              className={`nav-btn ${view.name === 'people' || view.name === 'person' ? 'active' : ''}`}
              onClick={() => setView({ name: 'people' })}
            >
              <UsersIcon /> People
            </button>
          )}
          {shows('projects') && (
            <button
              className={`nav-btn ${view.name === 'projects' ? 'active' : ''}`}
              onClick={() => setView({ name: 'projects' })}
            >
              <BoardIcon /> ClickUp
            </button>
          )}
          {shows('planner') && (
            <button
              className={`nav-btn ${view.name === 'planner' ? 'active' : ''}`}
              onClick={() => setView({ name: 'planner' })}
            >
              <PlannerIcon /> Planner
            </button>
          )}
          {shows('mail') && (
            <button
              className={`nav-btn ${view.name === 'mail' ? 'active' : ''}`}
              onClick={() => setView({ name: 'mail' })}
            >
              <MailIcon /> Mail
            </button>
          )}
          {shows('tickets') && (
            <button
              className={`nav-btn ${view.name === 'tickets' ? 'active' : ''}`}
              onClick={() => setView({ name: 'tickets' })}
            >
              <TicketIcon /> Tickets
            </button>
          )}
          {shows('dashboards') && (
            <button
              className={`nav-btn ${view.name === 'dashboards' ? 'active' : ''}`}
              onClick={() => setView({ name: 'dashboards' })}
            >
              <GaugeIcon /> Dashboards
            </button>
          )}
          {shows('links') && (
            <button
              className={`nav-btn ${view.name === 'links' ? 'active' : ''}`}
              onClick={() => setView({ name: 'links' })}
            >
              <LinkIcon /> Links
            </button>
          )}
          {shows('brand') && (
            <button
              className={`nav-btn ${view.name === 'brand' ? 'active' : ''}`}
              onClick={() => setView({ name: 'brand' })}
            >
              <PaletteIcon /> Brand
            </button>
          )}
          {shows('toolbox') && (
            <button
              className={`nav-btn ${view.name === 'toolbox' ? 'active' : ''}`}
              onClick={() => setView({ name: 'toolbox' })}
            >
              <WrenchIcon /> Toolbox
            </button>
          )}
        </div>
        <div className="sidebar-foot">
          <button
            className={`nav-btn ${view.name === 'settings' ? 'active' : ''}`}
            onClick={() => setView({ name: 'settings' })}
          >
            <GearIcon /> Settings
          </button>
          {updateVersion && !rec && (
            <button
              className="update-chip"
              onClick={() => window.scribe.update.install()}
              title={`Version ${updateVersion} is downloaded and ready`}
            >
              Update ready · restart
            </button>
          )}
          {rec ? (
            view.name !== 'record' && (
              <button
                className={`rec-indicator ${paused ? 'paused' : ''}`}
                onClick={() => setView({ name: 'record' })}
                title="Back to the recording"
              >
                <span className="dot" aria-hidden="true" />
                {paused ? 'Paused' : 'Recording'} · <RecTicker rec={rec} />
              </button>
            )
          ) : (
            view.name !== 'record' && (
              <button className="record-cta" onClick={() => setView({ name: 'record' })}>
                <MicIcon /> New recording
              </button>
            )
          )}
        </div>
      </nav>

      <main
        className={`main ${flush ? 'main-flush' : ''}`}
        style={view.name === 'dashboards' ? { display: 'none' } : undefined}
        key={
          view.name +
          `#${syncEpoch}` +
          ('id' in view ? view.id : '') +
          ('person' in view ? view.person : '') +
          ('title' in view ? view.title : '') +
          ('query' in view ? (view.query ?? '') : '')
        }
      >
        <div
          className="view-enter"
          style={{
            height: view.name === 'record' || flush ? '100%' : undefined
          }}
        >
          {view.name === 'today' && (
            <TodayView
              meetings={meetings}
              onOpen={openMeeting}
              onRecord={() => setView({ name: 'record' })}
              onSettings={() => setView({ name: 'settings' })}
              onActions={() => setView({ name: 'actions' })}
              onDigest={() => setDigestRequested(true)}
              onMail={() => setView({ name: 'mail' })}
              onProjects={() => setView({ name: 'projects' })}
              onPlanner={(id) => setView({ name: 'planner', id })}
              onJoinRecord={(joinUrl) => {
                // the click is a real gesture, so recording can start straight away
                window.open(joinUrl, '_blank')
                setView({ name: 'record', autostart: { mode: 'virtual', nonce: Date.now() } })
              }}
            />
          )}
          {view.name === 'library' && (
            <LibraryView
              meetings={meetings}
              initialQuery={view.query}
              onOpen={openMeeting}
              onRecord={() => setView({ name: 'record' })}
              onImport={() => setView({ name: 'import' })}
            />
          )}
          {view.name === 'record' && (
            <RecordView
              engine={engine}
              autostart={view.autostart}
              onEngineReady={setEngine}
              rec={rec}
              setRec={setRec}
              paused={paused}
              setPaused={setPaused}
              finishing={finishing}
              stopError={stopError}
              onStop={() => stopRecording(null)}
              onCancel={() => setView({ name: 'library' })}
            />
          )}
          {view.name === 'meeting' && (
            <MeetingView
              id={view.id}
              recordingId={rec?.id ?? null}
              onResume={resumeRecording}
              onShowRecording={() => setView({ name: 'record' })}
              focusMs={view.at}
              onBack={() => setView({ name: 'library' })}
              onDeleted={() => {
                refreshMeetings()
                setView({ name: 'library' })
              }}
              onOpenSeries={(title) => setView({ name: 'series', title })}
            />
          )}
          {view.name === 'series' && (
            <SeriesView
              title={view.title}
              onBack={() => setView({ name: 'library' })}
              onOpenMeeting={openMeeting}
            />
          )}
          {view.name === 'actions' && <ActionsView onOpen={openMeeting} />}
          {view.name === 'people' && (
            <PeopleView onOpenPerson={(person) => setView({ name: 'person', person })} />
          )}
          {view.name === 'person' && (
            <PersonView
              name={view.person}
              onBack={() => setView({ name: 'people' })}
              onOpenMeeting={openMeeting}
              onOpenPerson={(person) => setView({ name: 'person', person })}
            />
          )}
          {view.name === 'links' && <LinksView />}
          {view.name === 'brand' && <BrandView />}
          {view.name === 'projects' && (
            <ProjectsView onSettings={() => setView({ name: 'settings' })} />
          )}
          {view.name === 'planner' && <PlannerView openId={view.id} />}
          {view.name === 'mail' && (
            <MailView
              onSettings={() => setView({ name: 'settings' })}
              onOpenPerson={(person) => setView({ name: 'person', person })}
            />
          )}
          {view.name === 'tickets' && (
            <TicketsView
              yourName={settings?.yourName ?? ''}
              reportNames={settings?.reportNames ?? {}}
              onRenameReport={(key, name) =>
                window.scribe.settings
                  .update({ reportNames: { ...settings?.reportNames, [key]: name } })
                  .then(setSettings)
              }
            />
          )}
          {view.name === 'toolbox' && <ToolboxView />}
          {view.name === 'import' && (
            <ImportView
              onDone={(m) => {
                refreshMeetings()
                setView({ name: 'meeting', id: m.id })
              }}
              onBulkDone={() => {
                refreshMeetings()
                setView({ name: 'library' })
              }}
              onCancel={() => setView({ name: 'library' })}
            />
          )}
          {view.name === 'settings' && settings && (
            <SettingsView settings={settings} onChange={setSettings} engine={engine} />
          )}
        </div>
      </main>
      {dashboardsSeen && (
        <div
          className="main main-flush dash-host"
          style={view.name === 'dashboards' ? undefined : { display: 'none' }}
        >
          <DashboardsView />
        </div>
      )}

      <AutoEndWatch
        rec={rec}
        settings={settings}
        paused={paused}
        busy={finishing}
        onStop={(reason) => stopRecording(reason)}
      />
      <ResumeOffer
        offer={rec ? null : resumeOffer}
        onResume={resumeRecording}
        onDismiss={dismissResumeOffer}
      />

      <WhatsNew />
      <Digest
        openRequested={digestRequested}
        onOpenHandled={() => setDigestRequested(false)}
        onOpenMeeting={openMeeting}
        onOpenPerson={(person) => setView({ name: 'person', person })}
      />

      <AskWidget
        meetingContext={
          view.name === 'meeting'
            ? {
                id: view.id,
                title: meetings.find((m) => m.id === view.id)?.title ?? 'this meeting'
              }
            : null
        }
        onOpenMeeting={openMeeting}
      />
    </div>
  )
}
