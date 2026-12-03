import {
  app,
  shell,
  BrowserWindow,
  ipcMain,
  session,
  desktopCapturer,
  protocol,
  dialog,
  nativeTheme,
  nativeImage,
  clipboard
} from 'electron'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { Readable } from 'stream'
import { existsSync, readFileSync, readdirSync, rmSync, statSync, createReadStream } from 'fs'
import { autoUpdater } from 'electron-updater'
// imported first: redirects userData for dev/test channels before any other
// module resolves a path under it
import { channel } from './channel'
import {
  appendPcm,
  appendRetranscribePcm,
  appendWebmChunk,
  beginRecording,
  beginRetranscribe,
  cancelRecording,
  cancelRetranscribe,
  deleteMeeting,
  findAudio,
  finishRecording,
  hasUserTitle,
  setRecordingTitle,
  finishRetranscribe,
  listMeetings,
  meetingDir,
  meetingsRoot,
  pendingParts,
  readMeeting,
  readStashedNotes,
  recoverOrphanedRecordings,
  resumeCheck,
  resumeRecording,
  stashNotes,
  writeMeeting,
  type RecoveredRecording
} from './store'
import {
  assignTagColors,
  getSettings,
  updateSettings,
  setApiKey,
  setCalendarUrl,
  addPerson,
  addPersonAlias,
  removePerson,
  renamePerson,
  setOpenaiKey
} from './settings'
import { mergeDetails, removeDetails, setDetails } from './directory'
import { applyDirectoryImport, scanDirectoryCsv } from './directoryImport'
import {
  autoLinkThumb,
  clearLinkThumb,
  listLinks,
  pickLinkThumb,
  removeLink,
  saveLink,
  thumbsDir,
  toggleLinkPin
} from './links'
import {
  guardWebviews,
  listDashboards,
  moveDashboard,
  removeDashboard,
  saveDashboard,
  setupDashboardSession,
  signOutDashboards
} from './dashboards'
import {
  kickMailAssist,
  mailAssistState,
  mailHandoff,
  markCaughtUp,
  setMailLevel,
  startMailAssist
} from './mailAssist'
import { getBrand, saveBrand } from './brand'
import { applyTicketPaste, readDesk, setTicketNote } from './tickets'
import { applyTeamPaste, readTeamDesk } from './team'
import { exportStatusUpdate, getStatusUpdate, importStatusUpdate, saveStatusUpdate } from './statusUpdate'
import {
  addToolboxFiles,
  addToolboxGuide,
  addToolboxImages,
  copyToolboxImage,
  getGuideHtml,
  readToolbox,
  removeToolboxFile,
  removeToolboxGuide,
  removeToolboxImage,
  removeToolboxQuery,
  importToolboxQueries,
  saveToolboxQuery,
  updateToolboxGuide,
  saveToolboxFileCopy,
  toolboxImagesDir
} from './toolbox'
import {
  clickupComments,
  clickupListFields,
  clickupLists,
  clickupListStatuses,
  clickupMembers,
  clickupStatus,
  commentClickupTask,
  completeClickupTask,
  connectClickup,
  disconnectClickup,
  pushClickupTask,
  refreshClickup,
  clickupActivity,
  fetchClickupListTasks,
  renameClickupTask,
  setClickupTaskAssignee,
  setClickupTaskDue,
  setClickupTaskPriority,
  setClickupTaskStatus,
  fetchClickupDone
} from './clickup'
import {
  ensureMailDirs,
  inviteesFromMail,
  mailStatus,
  readMailTriage,
  readFiledDrafts,
  setMailStarred,
  readMailbox,
  setMailHandled,
  setMailRead,
  startMailWatch,
  stopMailWatch
} from './mail'
import {
  draftMailReply,
  draftNewMail,
  queueMailDraft,
  queueNewMailDraft,
  recipientsFor,
  summarizeMailMessage
} from './mailReply'
import { buildDailyRecap, narrateRecap, startBriefWatch, todaysBrief } from './recap'
import {
  refreshCalendar,
  getTodayEvents,
  getEventsBetween,
  findLiveEvent,
  inviteesOf,
  clearCalendarCache
} from './calendar'
import {
  startRecordNudge,
  notifyAutoEnd,
  notifyRecovered,
  dismissNotifications,
  onRecordingStarted,
  listenForToastClicks
} from './nudge'
import { micState, startMicWatch } from './micwatch'
import { refreshTrayFeed, startTrayFeed } from './trayfeed'
import { findAppUrl, meetingUrl, openAppUrl, registerUrlScheme } from './deeplink'
import {
  bulkImportStatus,
  cancelBulkImport,
  isBulkImportRunning,
  pickBulkSource,
  runBulkImport,
  scanBulkSource
} from './bulk'
import { briefForEvent } from './brief'
import { listPeople, personProfile } from './people'
import { buildDigest } from './digest'
import { seriesSiblings, seriesData } from './series'
import { identifySpeakers } from './identify'
import { getUsage } from './usage'
import {
  applySystemSettings,
  iconPath,
  isQuitting,
  registerWindowFactory,
  showMainWindow,
  startHidden,
  takePendingNav
} from './system'
import { runBackup, startAutoBackup } from './backup'
import { addPlanItem, listPlan, movePlanItem, removePlanItem, updatePlanItem } from './planner'
import {
  addPrepFiles,
  getPrepNotes,
  prepFilePath,
  prepFilesDir,
  removePrepFile,
  setPrepNote
} from './prep'
import { actionRollup, identityContext } from './identity'
import {
  claudeConnectionStatus,
  connectClaude,
  disconnectClaude,
  refreshClaudeServer
} from './claudeConnect'
import { engineStatus, setupEngine } from './whisper'
import { activeAiModel, testOpenaiKey } from './ai'
import { refreshClaudeLineup } from './claudeModels'
import { processMeeting, runVoiceIdentification, summarizeMeeting } from './pipeline'
import {
  appendVoicePcm,
  beginVoicePcm,
  cancelVoicePcm,
  confirmVoiceNames,
  finishVoicePcm,
  forgetVoiceprints,
  setupVoiceEngine,
  syncVoiceprints,
  voiceEngineStatus,
  voiceIdActive
} from './voiceid'
import { askAboutMeeting, testApiKey } from './summarize'
import { askLibrary, clearAskHistory, readAskHistory } from './ask'
import { createImportedMeeting } from './importer'
import { patchLegacyAudioDurations } from './migrate'
import { initSync, registerSyncIpc } from './sync'
import { cleanTag } from '../shared/tags'
import type {
  ActionRollupItem,
  AppSettings,
  AutoEndReason,
  BrandData,
  BulkSelection,
  CalendarEvent,
  ClickupPushInput,
  DailyRecap,
  DashboardInput,
  DirectoryImportRow,
  EnergySample,
  InviteLookup,
  LinkEntry,
  PlanItem,
  PlanItemInput,
  PlanStatus,
  MailDraftInput,
  MailLevel,
  MailNewDraftInput,
  MailComposeDraftInput,
  Meeting,
  MeetingSummary,
  PersonDetails,
  RecordingMode,
  RecoveredOffer,
  StatusUpdateData,
  TagInfo,
  TicketNote,
  WhisperModel
} from '../shared/types'

/** pre-paint window color per theme, so launch doesn't flash the wrong shade */
const WINDOW_BG: Record<string, string> = {
  studio: '#101013',
  rowan: '#17120a',
  slate: '#101318',
  paper: '#f8f6f3',
  notion: '#ffffff',
  ios: '#f2f2f7'
}

/** a recording rescued at startup is offered to resume if it was cut off this recently */
const RECOVERED_OFFER_MS = 3 * 60 * 60 * 1000
/** the startup rescue of recordings a crash left behind */
let recovery: Promise<unknown> = Promise.resolve()
/** rescued recordings the window has yet to offer to resume */
let recoveredOffers: RecoveredOffer[] = []

/**
 * A recording made during a calendar event inherits its title (the
 * summarizer keeps non-default titles, so this survives auto-titling) and
 * its invitees. A name typed while recording wins over the event's.
 */
async function applyCalendarEvent(meeting: Meeting): Promise<void> {
  const event = await findLiveEvent(meeting.createdAt)
  if (!event) return
  if (!hasUserTitle(meeting)) meeting.title = event.title
  const invited = await inviteesOf(event)
  if (invited.names.length > 0) meeting.attendees = invited.names
  writeMeeting(meeting)
}

/**
 * The OS draws the window frame, and by default it follows the system
 * dark-mode setting — so a light app theme kept a dark titlebar. Steer the
 * frame to match the chosen theme instead.
 */
function applyFrameTheme(): void {
  const light = new Set(['paper', 'notion', 'ios'])
  nativeTheme.themeSource = light.has(getSettings().theme) ? 'light' : 'dark'
}

function createWindow(): BrowserWindow {
  applyFrameTheme()
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 860,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: WINDOW_BG[getSettings().theme] ?? '#101013',
    title: 'Rowan AIO',
    // explicit window icon: the taskbar then shows the R even where Windows'
    // shortcut icon cache still remembers the old exe icon
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      // the Dashboards tab; guardWebviews locks down what a webview may be
      webviewTag: true
    }
  })
  guardWebviews(win.webContents)

  win.on('ready-to-show', () => {
    // a hidden (login) start stays in the tray — unless there is no tray
    if (!startHidden() || !getSettings().closeToTray) win.show()
  })
  // closing hides to the tray (when enabled); quitting comes from the tray menu
  win.on('close', (e) => {
    if (!isQuitting() && getSettings().closeToTray) {
      e.preventDefault()
      win.hide()
    }
  })
  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })
  // a renderer that dies while hidden in the tray would otherwise show as an
  // empty window shell next time something brings the app forward
  win.webContents.on('render-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit') win.webContents.reload()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

protocol.registerSchemesAsPrivileged([
  // corsEnabled lets the renderer draw toolbox images to a canvas untainted,
  // which is how images get onto the clipboard in every format
  { scheme: 'scribe-media', privileges: { stream: true, supportFetchAPI: true, corsEnabled: true } }
])

// Windows toasts need the app identity to match the installed shortcut. A
// toast click goes to whichever exe last registered an activator under that
// identity, so dev runs and test builds get identities of their own: sharing
// one, a dev run started after the installed app took over its toast clicks,
// and once it quit Windows launched its bare electron.exe (Electron's welcome
// window) instead of joining the meeting. A fixed activator per channel also
// keeps each run from registering a fresh one.
const TOAST_IDENTITY: Record<typeof channel, [aumid: string, activator: string]> = {
  stable: ['com.tylerkells.meetingscribe', '{863CCA35-2763-429C-A9DC-A6521FEF7727}'],
  test: ['com.tylerkells.meetingscribe.test', '{3840518C-46DA-435E-B835-88D211D21DE6}'],
  dev: ['com.tylerkells.meetingscribe.dev', '{E8B83D8E-B95A-4624-819D-CFB9D4469E70}']
}
app.setAppUserModelId(TOAST_IDENTITY[channel][0])
if (process.platform === 'win32') {
  try {
    app.setToastActivatorCLSID(TOAST_IDENTITY[channel][1])
  } catch {
    // Electron keeps its generated one; clicks still reach this run
  }
}

// One instance only: with close-to-tray, a "closed" app is still running, and
// a second launch would fight it for the same data folder. Launching again
// just brings the existing window forward.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // a second launch (including a notification click routed through the OS)
  // brings the existing instance forward, recovering the window if needed;
  // launched by an app link, it opens the page the link names
  app.on('second-instance', (_e, argv) => {
    const url = findAppUrl(argv)
    if (url) openAppUrl(url)
    else showMainWindow()
  })
}

app.whenReady().then(() => {
  // System-audio (loopback) capture for virtual meetings: when the renderer
  // calls getDisplayMedia we hand it a screen source with loopback audio and
  // immediately discard the video track on the renderer side.
  session.defaultSession.setDisplayMediaRequestHandler(
    (_request, callback) => {
      desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
        callback({ video: sources[0], audio: 'loopback' })
      })
    },
    { useSystemPicker: false }
  )

  // Serve stored meeting audio to the renderer without exposing the
  // filesystem. Range support matters: without it the media player cannot
  // probe the end of a file for its duration or seek within long recordings.
  session.defaultSession.protocol.handle('scribe-media', (request) => {
    const parsed = new URL(request.url)
    const id = decodeURIComponent(parsed.hostname)

    // scribe-media://thumb/<filename> serves link-card thumbnails;
    // scribe-media://toolbox/<filename> serves toolbox images;
    // scribe-media://prep/<filename> serves meeting-prep attachments
    if (id === 'thumb' || id === 'toolbox' || id === 'prep') {
      const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
      if (!/^[\w.-]+$/.test(name) || name.includes('..')) {
        return new Response('bad name', { status: 400 })
      }
      const file = join(
        id === 'thumb' ? thumbsDir() : id === 'toolbox' ? toolboxImagesDir() : prepFilesDir(),
        name
      )
      if (!existsSync(file)) return new Response('not found', { status: 404 })
      const ext = name.split('.').pop()!.toLowerCase()
      const mime =
        ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : ext === 'svg'
                ? 'image/svg+xml'
                : 'image/jpeg'
      return new Response(Readable.toWeb(createReadStream(file)) as never, {
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*'
        }
      })
    }

    if (!/^[\w-]+$/.test(id)) return new Response('bad id', { status: 400 })
    const file = findAudio(id)
    if (!file) return new Response('not found', { status: 404 })

    const total = statSync(file).size
    const mime = file.endsWith('.wav') ? 'audio/wav' : file.endsWith('.m4a') ? 'audio/mp4' : 'audio/webm'
    const range = request.headers.get('range')

    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range)
      // "bytes=-500" is a suffix range: the LAST 500 bytes, not the first 500.
      // The media player uses it to read the tail of a webm for its duration
      // and cue index, so answering it with the head hands the demuxer garbage
      // and playback dies a few seconds in.
      const suffix = !!m && !m[1] && !!m[2]
      let start = suffix
        ? Math.max(0, total - parseInt(m![2], 10))
        : m && m[1]
          ? parseInt(m[1], 10)
          : 0
      let end = !suffix && m && m[2] ? parseInt(m[2], 10) : total - 1
      if (!Number.isFinite(start) || start < 0) start = 0
      if (!Number.isFinite(end) || end >= total) end = total - 1
      if (start > end || start >= total) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${total}` }
        })
      }
      const stream = Readable.toWeb(createReadStream(file, { start, end }))
      return new Response(stream as never, {
        status: 206,
        headers: {
          'Content-Type': mime,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${start}-${end}/${total}`,
          // the player fetches the recording itself, and a cross-origin fetch
          // can only read the headers named here
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
        }
      })
    }

    const stream = Readable.toWeb(createReadStream(file))
    return new Response(stream as never, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
      }
    })
  })

  setupDashboardSession()
  registerIpc()
  registerWindowFactory(createWindow)
  registerUrlScheme()
  createWindow()
  // started by an app link: go where it points once the window is up
  const launchUrl = findAppUrl(process.argv)
  if (launchUrl) openAppUrl(launchUrl)
  setupAutoUpdate()
  startMicWatch()
  listenForToastClicks()
  startRecordNudge()
  startTrayFeed()
  refreshClaudeServer()
  // a toast left behind by a quit app would raw-activate the exe on click
  app.on('before-quit', dismissNotifications)
  applySystemSettings()
  startAutoBackup()
  ensureMailDirs()
  startMailWatch()
  startMailAssist()
  startBriefWatch()
  initSync()
  // the newest Claude model in each family, checked at most daily
  refreshClaudeLineup().catch(() => {})

  // Repair pre-0.2.1 recordings whose webm lacks a duration header (seeking)
  patchLegacyAudioDurations().catch(() => 0)

  // Salvage recordings orphaned by a crash, then resume interrupted processing
  recovery = recoverOrphanedRecordings()
    .catch((): RecoveredRecording[] => [])
    .then(async (recovered) => {
      for (const r of recovered) {
        // a rescued new recording takes its calendar event's name, as a stopped one does
        if (!r.part) await applyCalendarEvent(r.meeting).catch(() => {})
      }
      // one cut off just now may be a meeting still going: offer to carry on
      const offers = recovered
        .filter((r) => Date.now() - r.endedAt < RECOVERED_OFFER_MS)
        .map((r) => ({ id: r.meeting.id, title: readMeeting(r.meeting.id)?.title ?? r.meeting.title, endedAt: r.endedAt }))
        .sort((a, b) => b.endedAt - a.endedAt)
      recoveredOffers = offers
      if (offers.length > 0) notifyRecovered(offers[0].title)

      for (const m of listMeetings()) {
        // a recording resumed and stopped, its part not yet appended
        const parts = pendingParts(m.id).length > 0
        if (m.stage === 'identifying') {
          // a voice run on a finished meeting was cut off: put it back as it
          // was rather than rerun the pipeline (which would rewrite the summary)
          const full = readMeeting(m.id)
          rmSync(join(meetingDir(m.id), 'voice-input.wav'), { force: true })
          if (full?.summary) {
            writeMeeting({ ...full, stage: 'ready', progress: undefined })
            if (!parts) continue
          }
        }
        if (
          parts ||
          m.stage === 'recorded' ||
          m.stage === 'transcribing' ||
          m.stage === 'identifying' ||
          m.stage === 'summarizing'
        ) {
          processMeeting(m.id)
        }
      }
    })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})

/**
 * Manual "Check for updates" from Settings. Reuses the same updater: if a
 * newer release exists it downloads, and the regular update:ready chip
 * appears once it's on disk. The result only says what was found.
 */
async function checkForUpdatesNow(): Promise<{
  status: 'downloading' | 'current' | 'unavailable'
  version?: string
  error?: string
}> {
  if (channel !== 'stable') {
    return { status: 'unavailable', error: 'Test and dev builds do not self-update.' }
  }
  try {
    const result = await autoUpdater.checkForUpdates()
    const found = result?.updateInfo?.version
    if (found && found !== app.getVersion()) return { status: 'downloading', version: found }
    return { status: 'current' }
  } catch (err) {
    return {
      status: 'unavailable',
      error: err instanceof Error ? err.message : 'Could not reach the update feed'
    }
  }
}

function setupAutoUpdate(): void {
  // only the installed release self-updates; a test build finding the GitHub
  // releases feed would replace itself with the production app
  if (channel !== 'stable') return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-downloaded', (info) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('update:ready', info.version)
    }
  })
  autoUpdater.on('error', () => {
    // offline or GitHub unreachable: try again on the next interval
  })
  autoUpdater.checkForUpdates().catch(() => {})
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 4 * 60 * 60 * 1000)
}

function registerIpc(): void {
  // --- sync ---
  registerSyncIpc({
    // a theme picked on another PC repaints this window's frame too
    onSettingsSynced: () => applyFrameTheme()
  })

  // --- settings ---
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const next = updateSettings(patch)
    applySystemSettings()
    if (patch.theme) applyFrameTheme()
    // switching the assistant (or the AI provider) on sorts what is waiting
    if (patch.mailAssistant || patch.aiProvider) kickMailAssist()
    return next
  })
  ipcMain.handle('settings:setApiKey', (_e, key: string | null) => {
    const next = setApiKey(key)
    kickMailAssist()
    // a new key may see different models
    if (key) refreshClaudeLineup(true).catch(() => {})
    return next
  })
  ipcMain.handle('settings:testApiKey', (_e, key: string) => testApiKey(key))
  ipcMain.handle('settings:setOpenaiKey', (_e, key: string | null) => {
    const next = setOpenaiKey(key)
    kickMailAssist()
    return next
  })
  ipcMain.handle('settings:testOpenaiKey', (_e, key: string) => testOpenaiKey(key))
  ipcMain.handle('usage:get', () => getUsage())
  // the newest Claude model in each family, checking the Models API if it's been a day
  ipcMain.handle('ai:claudeModels', () => refreshClaudeLineup())

  // --- transcription engine ---
  ipcMain.handle('engine:status', () => engineStatus(getSettings().whisperModel))
  ipcMain.handle('engine:setup', async (e, model?: WhisperModel) => {
    const target = model ?? getSettings().whisperModel
    try {
      return await setupEngine(target, (p) => e.sender.send('engine:progress', p))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Engine setup failed'
      e.sender.send('engine:progress', { phase: 'binary', percent: -1, detail: msg, error: msg })
      throw err
    }
  })

  // --- navigation requested from outside the window (links, tray, toasts) ---
  ipcMain.handle('nav:take', (_e, gesture: boolean) => takePendingNav(gesture === true))
  ipcMain.handle('app:meetingUrl', (_e, id: string, ms?: number) => meetingUrl(id, ms))
  ipcMain.handle('mic:state', () => micState())

  // --- voice recognition ---
  ipcMain.handle('voice:status', () => voiceEngineStatus())
  ipcMain.handle('voice:setup', async (e) => {
    try {
      return await setupVoiceEngine((p) => e.sender.send('voice:progress', p))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Voice engine setup failed'
      e.sender.send('voice:progress', { percent: -1, detail: msg, error: msg })
      throw err
    }
  })
  ipcMain.handle('voice:forget', () => {
    forgetVoiceprints()
    return voiceEngineStatus()
  })
  /**
   * Identify voices in one meeting. With its transcription audio still on
   * disk that runs at once (returns 'done'); an older meeting needs its
   * recording decoded first, which the renderer does and streams in through
   * voice:begin / voice:pcm / voice:finish (returns 'needs-audio').
   */
  ipcMain.handle('voice:identify', async (_e, id: string): Promise<'done' | 'needs-audio'> => {
    if (!voiceIdActive()) throw new Error('Voice recognition is off or not set up (Settings → Voice recognition).')
    const wav = join(meetingDir(id), 'whisper-input.wav')
    if (!existsSync(wav)) return 'needs-audio'
    await runVoiceIdentification(id, wav)
    return 'done'
  })
  ipcMain.handle('voice:begin', (_e, id: string) => beginVoicePcm(id))
  ipcMain.on('voice:pcm', (_e, id: string, chunk: ArrayBuffer) => appendVoicePcm(id, Buffer.from(chunk)))
  ipcMain.handle('voice:cancel', (_e, id: string) => cancelVoicePcm(id))
  ipcMain.handle('voice:finish', async (_e, id: string) => {
    const wav = await finishVoicePcm(id)
    try {
      return await runVoiceIdentification(id, wav)
    } finally {
      rmSync(wav, { force: true })
    }
  })

  // --- recording ---
  ipcMain.handle('rec:begin', (_e, mode: RecordingMode) => {
    const id = beginRecording(mode)
    onRecordingStarted()
    refreshTrayFeed().catch(() => {})
    return id
  })
  ipcMain.on('rec:pcm', (_e, id: string, chunk: ArrayBuffer) => {
    appendPcm(id, Buffer.from(chunk))
  })
  ipcMain.on('rec:webm', (_e, id: string, chunk: ArrayBuffer) => {
    appendWebmChunk(id, Buffer.from(chunk))
  })
  // carrying on a meeting that stopped (auto-stopped by mistake, or cut off by a crash)
  ipcMain.handle('rec:canResume', (_e, id: string) => resumeCheck(String(id)))
  ipcMain.handle('rec:resume', (_e, id: string) => {
    const started = resumeRecording(String(id))
    onRecordingStarted()
    refreshTrayFeed().catch(() => {})
    return started
  })
  // recordings rescued at startup that may be meetings still going (asked once)
  ipcMain.handle('rec:recovered', async () => {
    await recovery
    const offers = recoveredOffers.filter((o) => Date.now() - o.endedAt < RECOVERED_OFFER_MS)
    recoveredOffers = []
    return offers
  })
  ipcMain.handle(
    'rec:finish',
    async (
      _e,
      id: string,
      webm: ArrayBuffer,
      durationMs: number,
      energy: EnergySample[] | null,
      autoEnd: AutoEndReason | null
    ) => {
      // a resumed meeting already exists: no new name or invitees for it
      const resumed = readMeeting(id) !== null
      const meeting = await finishRecording(id, Buffer.from(webm), durationMs, energy)
      if (!resumed) {
        try {
          await applyCalendarEvent(meeting)
        } catch {
          // calendar unreachable: keep the default title
        }
      }
      if (autoEnd) notifyAutoEnd(meeting.title, autoEnd)
      refreshTrayFeed().catch(() => {})
      // fire-and-forget: transcribe + summarize in the background (a resumed
      // part waits its turn if the meeting is still processing)
      processMeeting(id, { queue: true })
      return meeting
    }
  )
  ipcMain.handle('rec:cancel', (_e, id: string) => {
    cancelRecording(id)
    refreshTrayFeed().catch(() => {})
  })
  ipcMain.on('rec:setTitle', (_e, id: string, title: string) => {
    setRecordingTitle(id, String(title ?? ''))
    refreshTrayFeed().catch(() => {})
  })
  ipcMain.on('rec:stashNotes', (_e, id: string, text: string) => {
    if (/^[\w-]+$/.test(id)) stashNotes(id, String(text))
  })
  ipcMain.handle('rec:readNotes', (_e, id: string) =>
    /^[\w-]+$/.test(id) ? readStashedNotes(id) : ''
  )

  // --- meetings ---
  ipcMain.handle('meetings:list', () => listMeetings())
  ipcMain.handle('meetings:get', (_e, id: string) => readMeeting(id))
  ipcMain.handle('meetings:rename', (_e, id: string, title: string) => {
    const m = readMeeting(id)
    if (!m) return null
    m.title = title.trim() || m.title
    writeMeeting(m)
    // Today and the calendar list by title; tell every window
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('meeting:updated', m)
    }
    return m
  })
  ipcMain.handle('meetings:delete', (_e, id: string) => deleteMeeting(id))
  ipcMain.handle('meetings:retry', (_e, id: string) => {
    processMeeting(id)
  })
  // re-transcribe: the renderer streams decoded 16kHz PCM, then the pipeline reruns
  ipcMain.handle('retrans:begin', (_e, id: string) => beginRetranscribe(id))
  ipcMain.on('retrans:pcm', (_e, id: string, chunk: ArrayBuffer) => {
    appendRetranscribePcm(id, Buffer.from(chunk))
  })
  ipcMain.handle('retrans:finish', async (_e, id: string) => {
    const m = await finishRetranscribe(id)
    if (m) {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('meeting:updated', m)
      processMeeting(id)
    }
    return m
  })
  ipcMain.handle('retrans:cancel', (_e, id: string) => cancelRetranscribe(id))
  ipcMain.handle(
    'meetings:resummarize',
    (_e, id: string, model?: string, instructions?: string) => {
      summarizeMeeting(id, model, typeof instructions === 'string' ? instructions : undefined)
    }
  )

  // --- tags ---
  ipcMain.handle('meetings:setTags', (_e, id: string, tags: string[]) => {
    const m = readMeeting(id)
    if (!m) return null
    const seen = new Set<string>()
    const clean = (Array.isArray(tags) ? tags : [])
      .map(cleanTag)
      .filter((t) => {
        const key = t.toLowerCase()
        if (!t || seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 20)
    m.tags = clean.length > 0 ? clean : undefined
    assignTagColors(clean)
    writeMeeting(m)
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('meeting:updated', m)
    return m
  })
  // just the colors: the Library counts tags from the list it already has
  ipcMain.handle('tags:colors', () => getSettings().tagColors)
  ipcMain.handle('tags:all', (): TagInfo[] => {
    const counts = new Map<string, { name: string; count: number }>()
    for (const m of listMeetings()) {
      for (const t of m.tags ?? []) {
        const key = t.toLowerCase()
        const entry = counts.get(key) ?? { name: t, count: 0 }
        entry.count++
        counts.set(key, entry)
      }
    }
    const colors = assignTagColors([...counts.values()].map((c) => c.name))
    return [...counts.entries()]
      .map(([key, c]) => ({ name: c.name, count: c.count, color: colors[key] ?? 0 }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  })

  // --- hand edits to the summary (regenerating asks before replacing them) ---
  ipcMain.handle(
    'meetings:editSummary',
    (
      _e,
      id: string,
      patch: Partial<Pick<MeetingSummary, 'tldr' | 'decisions' | 'openQuestions' | 'keyPoints' | 'topics'>>
    ) => {
      const m = readMeeting(id)
      if (!m?.summary) return m ?? null
      const lines = (v: unknown): string[] | null =>
        Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : null
      if (typeof patch.tldr === 'string') m.summary.tldr = patch.tldr.trim()
      const decisions = lines(patch.decisions)
      if (decisions) m.summary.decisions = decisions
      const questions = lines(patch.openQuestions)
      if (questions) m.summary.openQuestions = questions
      const points = lines(patch.keyPoints)
      if (points) m.summary.keyPoints = points
      if (Array.isArray(patch.topics)) {
        m.summary.topics = patch.topics
          .map((t) => ({ heading: String(t?.heading ?? '').trim(), notes: lines(t?.notes) ?? [] }))
          .filter((t) => t.heading || t.notes.length > 0)
          .map((t) => ({ ...t, heading: t.heading || 'Notes' }))
      }
      m.summaryEdited = true
      writeMeeting(m)
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('meeting:updated', m)
      return m
    }
  )
  ipcMain.handle('update:install', () => {
    autoUpdater.quitAndInstall()
  })
  ipcMain.handle('update:check', () => checkForUpdatesNow())

  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('app:channel', () => channel)

  // full-text search across titles, summaries, and transcripts
  ipcMain.handle('meetings:search', (_e, query: string): { id: string; snippet: string }[] => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) return []
    const results: { id: string; snippet: string }[] = []
    for (const entry of listMeetings()) {
      const m = readMeeting(entry.id)
      if (!m) continue
      const transcriptText = (m.transcript ?? []).map((s) => s.text).join(' ')
      const summaryText = m.summary ? JSON.stringify(m.summary) : ''
      const haystack =
        `${m.title} ${(m.tags ?? []).join(' ')} ${m.notes ?? ''} ${summaryText} ${transcriptText}`.toLowerCase()
      if (!words.every((w) => haystack.includes(w))) continue
      // snippet: context around the first word's first appearance in the transcript
      let snippet = ''
      const pos = transcriptText.toLowerCase().indexOf(words[0])
      if (pos >= 0) {
        const start = Math.max(0, pos - 50)
        snippet =
          (start > 0 ? '…' : '') +
          transcriptText.slice(start, pos + 90).trim() +
          (pos + 90 < transcriptText.length ? '…' : '')
      }
      results.push({ id: m.id, snippet })
    }
    return results
  })

  // a synced meeting's recording may live only on the PC that made it
  ipcMain.handle('meetings:audioHere', (_e, id: string) => findAudio(id) !== null)
  ipcMain.handle('meetings:deleteAudio', (_e, id: string) => {
    const m = readMeeting(id)
    if (!m) return null
    const file = findAudio(id)
    if (file) rmSync(file, { force: true })
    m.hasAudio = false
    writeMeeting(m)
    return m
  })

  ipcMain.handle('meetings:storageStats', () => {
    let totalBytes = 0
    let audioBytes = 0
    let count = 0
    for (const entry of readdirSync(meetingsRoot(), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      count++
      for (const f of readdirSync(meetingDir(entry.name))) {
        const size = statSync(join(meetingDir(entry.name), f)).size
        totalBytes += size
        if (f === 'audio.webm' || f === 'audio.wav' || f === 'audio.m4a') audioBytes += size
      }
    }
    return { count, totalBytes, audioBytes }
  })

  ipcMain.handle('meetings:import', (_e, title: string, dateIso: string, text: string) => {
    const meeting = createImportedMeeting(title, dateIso, text)
    // transcript already exists, so this goes straight to summarization
    processMeeting(meeting.id)
    return meeting
  })

  // --- bulk import (Notion export or a folder of transcripts) ---
  ipcMain.handle('bulk:pick', async (e, kind: 'zip' | 'folder') => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const source = await pickBulkSource(win, kind)
    if (!source) return null
    return scanBulkSource(source)
  })
  ipcMain.handle('bulk:run', (_e, selection: BulkSelection[]) => {
    if (isBulkImportRunning()) throw new Error('A bulk import is already running.')
    // fire-and-forget: progress arrives on the bulk:progress channel
    runBulkImport(selection).catch(() => {
      // per-item failures are already reported; nothing left to do here
    })
  })
  ipcMain.handle('bulk:cancel', () => cancelBulkImport())
  ipcMain.handle('bulk:status', () => bulkImportStatus())

  ipcMain.handle(
    'meetings:setSpeakers',
    (_e, id: string, names: { me: string; them: string }) => {
      const m = readMeeting(id)
      if (!m) return null
      m.speakerNames = {
        me: names.me.trim() || 'Me',
        them: names.them.trim() || 'Them'
      }
      if (m.speakerNames.them !== 'Them') addPerson(m.speakerNames.them)
      writeMeeting(m)
      return m
    }
  )

  ipcMain.handle('meetings:editSegment', (_e, id: string, index: number, text: string) => {
    const m = readMeeting(id)
    if (!m?.transcript || !m.transcript[index]) return m ?? null
    const t = String(text).trim()
    if (t) m.transcript[index] = { ...m.transcript[index], text: t }
    else m.transcript.splice(index, 1) // clearing a line deletes it
    writeMeeting(m)
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('meeting:updated', m)
    }
    return m
  })

  ipcMain.handle('meetings:deleteSegments', (_e, id: string, from: number, to: number) => {
    const m = readMeeting(id)
    if (!m?.transcript?.length) return m ?? null
    const start = Math.max(0, Math.floor(from))
    const end = Math.min(m.transcript.length - 1, Math.floor(to))
    if (start > end) return m
    m.transcript.splice(start, end - start + 1)
    writeMeeting(m)
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('meeting:updated', m)
    }
    return m
  })

  ipcMain.handle('meetings:renameSpeaker', (_e, id: string, from: string, to: string) => {
    const m = readMeeting(id)
    if (!m?.transcript || !from.trim() || !to.trim()) return m ?? null
    const name = to.trim()
    // naming yourself routes to the 'me' channel rather than a literal string
    const target =
      name.toLowerCase() === 'me' || name === (m.speakerNames?.me ?? '') ? 'me' : name
    for (const seg of m.transcript) {
      if (seg.speaker === from) seg.speaker = target
    }
    if (target !== 'me' && !/^speaker \d+$/i.test(target)) addPerson(target)
    // naming a voice teaches the voiceprint library who that is
    if (m.voices) {
      m.voices = confirmVoiceNames(m)
      syncVoiceprints(m)
    }
    writeMeeting(m)
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('meeting:updated', m)
    }
    return m
  })

  ipcMain.handle('meetings:setNotes', (_e, id: string, text: string) => {
    const m = readMeeting(id)
    if (!m) return null
    m.notes = String(text).trim() || undefined
    writeMeeting(m)
    return m
  })

  ipcMain.handle('meetings:setAttendees', (_e, id: string, names: string[]) => {
    const m = readMeeting(id)
    if (!m) return null
    const clean = [...new Set(names.map((n) => String(n).trim()).filter(Boolean))]
    m.attendees = clean.length > 0 ? clean : undefined
    writeMeeting(m)
    return m
  })

  // who was invited to the calendar event this meeting was recorded during:
  // the calendar's list, else the invitation email's; with no event at that
  // time, an invitation titled like the meeting still counts
  ipcMain.handle('meetings:attendeesFromCalendar', async (_e, id: string): Promise<InviteLookup | null> => {
    const m = readMeeting(id)
    if (!m) return null
    let event: CalendarEvent | null = null
    try {
      event = await findLiveEvent(m.createdAt)
    } catch {
      // calendar unreachable: the invitation email may still say
    }
    if (event) return { ...(await inviteesOf(event)), eventTitle: event.title }
    const names = await inviteesFromMail(m.title, m.createdAt).catch(() => [])
    return { names, from: names.length > 0 ? 'email' : null, eventTitle: null }
  })

  ipcMain.handle('meetings:identifySpeakers', async (_e, id: string): Promise<Meeting | null> => {
    const meeting = readMeeting(id)
    if (!meeting) throw new Error('Meeting not found')
    const { transcript, voices } = await identifySpeakers(meeting)
    meeting.transcript = transcript
    meeting.voices = voices
    if (voices) syncVoiceprints(meeting)
    // real names discovered here feed the team directory
    for (const name of new Set((transcript ?? []).map((s) => s.speaker))) {
      if (name && name !== 'me' && name !== 'them' && !/^speaker \d+$/i.test(name)) {
        addPerson(name)
      }
    }
    writeMeeting(meeting)
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('meeting:updated', meeting)
    }
    return meeting
  })

  ipcMain.handle('meetings:ask', async (_e, id: string, question: string): Promise<string> => {
    const meeting = readMeeting(id)
    if (!meeting) throw new Error('Meeting not found')
    const answer = await askAboutMeeting(meeting, question, activeAiModel())
    meeting.qa = [...(meeting.qa ?? []), { q: question, a: answer }]
    writeMeeting(meeting)
    return answer
  })

  // --- calendar ---
  ipcMain.handle('calendar:connect', async (_e, url: string) => {
    setCalendarUrl(url)
    clearCalendarCache()
    try {
      const events = await refreshCalendar(true)
      return { ok: true, countThisWeek: events.length }
    } catch (err) {
      setCalendarUrl(null)
      return { ok: false, error: err instanceof Error ? err.message : 'Could not read that feed.' }
    }
  })
  ipcMain.handle('calendar:disconnect', () => {
    clearCalendarCache()
    return setCalendarUrl(null)
  })
  ipcMain.handle('meetings:briefFor', (_e, eventTitle: string) => briefForEvent(eventTitle))
  ipcMain.handle('calendar:range', async (_e, fromIso: string, toIso: string) => {
    if (!getSettings().hasCalendar) return { events: [] }
    try {
      return { events: await getEventsBetween(fromIso, toIso) }
    } catch (err) {
      return {
        events: [],
        error: err instanceof Error ? err.message : 'The calendar feed could not be reached.'
      }
    }
  })
  // the event a live recording sits inside, so the app knows when it was meant
  // to end (auto-end) — null when no calendar is connected
  ipcMain.handle('calendar:liveEvent', async (_e, startedAtIso: string) => {
    if (!getSettings().hasCalendar) return null
    try {
      return await findLiveEvent(startedAtIso)
    } catch {
      return null
    }
  })
  // --- meeting prep notes (keyed by calendar occurrence id) ---
  ipcMain.handle('prep:all', () => getPrepNotes())
  ipcMain.handle('prep:set', (_e, id: string, text: string) => setPrepNote(id, text))
  ipcMain.handle('prep:addFiles', (_e, id: string) => addPrepFiles(id))
  ipcMain.handle('prep:removeFile', (_e, id: string, fileId: string) =>
    removePrepFile(id, fileId)
  )
  ipcMain.handle('prep:openFile', (_e, id: string, fileId: string) => {
    const path = prepFilePath(id, fileId)
    if (path) shell.openPath(path)
  })

  ipcMain.handle('calendar:today', async () => {
    if (!getSettings().hasCalendar) return { events: [] }
    try {
      return { events: await getTodayEvents() }
    } catch (err) {
      return {
        events: [],
        error: err instanceof Error ? err.message : 'The calendar feed could not be reached.'
      }
    }
  })

  // --- library-wide Q&A ---
  ipcMain.handle('ask:history', () => readAskHistory())
  ipcMain.handle('ask:ask', (_e, question: string) =>
    askLibrary(question, activeAiModel())
  )
  ipcMain.handle('ask:clear', () => clearAskHistory())

  ipcMain.handle('digest:build', () => buildDigest())

  // --- Claude Desktop connection ---
  ipcMain.handle('claude:status', () => claudeConnectionStatus())
  ipcMain.handle('claude:connect', () => connectClaude())
  ipcMain.handle('claude:disconnect', () => disconnectClaude())

  // --- backup ---
  ipcMain.handle('backup:run', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const result = await dialog.showSaveDialog(win!, {
      title: 'Back up library',
      defaultPath: join(
        app.getPath('documents'),
        `RowanAIO-backup-${new Date().toISOString().slice(0, 10)}.zip`
      ),
      filters: [{ name: 'Zip archive', extensions: ['zip'] }]
    })
    if (result.canceled || !result.filePath) return null
    return runBackup(result.filePath, getSettings().backupSkipAudio)
  })
  ipcMain.handle('backup:chooseFolder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const result = await dialog.showOpenDialog(win!, {
      title: 'Choose a folder for weekly backups',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return getSettings()
    return updateSettings({ backupFolder: result.filePaths[0] })
  })

  // --- meeting series ---
  ipcMain.handle('series:siblings', (_e, meetingId: string) => seriesSiblings(meetingId))
  ipcMain.handle('series:get', (_e, title: string) => seriesData(title))

  // --- person pages ---
  ipcMain.handle('people:list', () => listPeople())
  ipcMain.handle('people:profile', (_e, name: string) => personProfile(name))
  ipcMain.handle('people:merge', (_e, from: string, to: string) => {
    addPersonAlias(from, to)
    mergeDetails(from, to)
    return listPeople()
  })
  ipcMain.handle('people:setDetails', (_e, name: string, details: PersonDetails) => {
    addPerson(name) // no-op if already in the roster
    setDetails(name, details)
    return listPeople()
  })
  ipcMain.handle('people:remove', (_e, name: string) => {
    removePerson(name)
    removeDetails(name)
    return listPeople()
  })

  ipcMain.handle('people:rename', (_e, from: string, to: string) => {
    renamePerson(from, to)
    mergeDetails(from, to)
    return listPeople()
  })
  ipcMain.handle('people:importScan', () => scanDirectoryCsv())
  ipcMain.handle('people:importApply', (_e, rows: DirectoryImportRow[], opts?: { fillExisting?: boolean }) => {
    applyDirectoryImport(rows, opts)
    return listPeople()
  })

  ipcMain.handle('dashboards:list', () => listDashboards())
  ipcMain.handle('dashboards:save', (_e, entry: DashboardInput) => saveDashboard(entry))
  ipcMain.handle('dashboards:remove', (_e, id: string) => removeDashboard(id))
  ipcMain.handle('dashboards:move', (_e, id: string, delta: -1 | 1) => moveDashboard(id, delta))
  ipcMain.handle('dashboards:signOut', () => signOutDashboards())
  ipcMain.handle('dashboards:openExternal', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) return shell.openExternal(url)
  })

  ipcMain.handle('links:list', () => listLinks())
  ipcMain.handle('links:save', (_e, entry: Partial<LinkEntry> & Omit<LinkEntry, 'id'>) =>
    saveLink(entry)
  )
  ipcMain.handle('links:remove', (_e, id: string) => removeLink(id))
  ipcMain.handle('links:togglePin', (_e, id: string) => toggleLinkPin(id))
  ipcMain.handle('links:pickThumb', (_e, id: string) => pickLinkThumb(id))
  ipcMain.handle('links:autoThumb', (_e, id: string) => autoLinkThumb(id))
  ipcMain.handle('links:clearThumb', (_e, id: string) => clearLinkThumb(id))

  ipcMain.handle('planner:list', () => listPlan())
  ipcMain.handle('planner:add', (_e, input: PlanItemInput) => addPlanItem(input))
  ipcMain.handle('planner:update', (_e, id: string, patch: Partial<PlanItem>) =>
    updatePlanItem(id, patch)
  )
  ipcMain.handle('planner:move', (_e, id: string, status: PlanStatus, beforeId: string | null) =>
    movePlanItem(id, status, beforeId)
  )
  ipcMain.handle('planner:remove', (_e, id: string) => removePlanItem(id))

  ipcMain.handle('tickets:get', () => readDesk())
  ipcMain.handle('tickets:apply', (_e, text: string) => applyTicketPaste(text))
  // the JSON page can run to megabytes; reading it here spares the textarea
  ipcMain.handle('tickets:applyClipboard', () => applyTicketPaste(clipboard.readText()))
  ipcMain.handle('tickets:setNote', (_e, number: string, patch: Partial<TicketNote>) =>
    setTicketNote(number, patch)
  )
  ipcMain.handle('team:get', () => readTeamDesk())
  ipcMain.handle('team:apply', (_e, text: string) => applyTeamPaste(text))
  ipcMain.handle('team:applyClipboard', () => applyTeamPaste(clipboard.readText()))
  ipcMain.handle('statusUpdate:get', () => getStatusUpdate())
  ipcMain.handle('statusUpdate:save', (_e, patch: Partial<StatusUpdateData>) => {
    saveStatusUpdate(patch)
  })
  ipcMain.handle('statusUpdate:import', () => importStatusUpdate())
  ipcMain.handle('statusUpdate:export', () => exportStatusUpdate())
  // html + plain text together, so a pasted link shows as its label in
  // Outlook, Teams and Webex and as the bare URL anywhere else
  ipcMain.handle('clipboard:writeRich', (_e, html: string, text: string) => {
    clipboard.write({ html, text })
  })
  // a part of the page as a picture (the service report's snapshot): onto
  // the clipboard, or into a PNG. The rect is in page pixels and must be on
  // screen; the image comes out at the display's scale, so it stays sharp.
  ipcMain.handle('capture:copy', async (e, rect: Electron.Rectangle) => {
    const image = await e.sender.capturePage(rect)
    if (image.isEmpty()) return { ok: false, error: 'Nothing was captured' }
    clipboard.writeImage(image)
    return { ok: true }
  })
  /** a PNG saved wherever the user picks, starting in Downloads */
  async function savePng(sender: Electron.WebContents, image: Electron.NativeImage, name: string) {
    const win = BrowserWindow.fromWebContents(sender)
    const opts = {
      defaultPath: join(app.getPath('downloads'), name),
      filters: [{ name: 'PNG image', extensions: ['png'] }]
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return { ok: false }
    writeFileSync(res.filePath, image.toPNG())
    return { ok: true, path: res.filePath }
  }
  ipcMain.handle('capture:save', async (e, rect: Electron.Rectangle, name: string) => {
    const image = await e.sender.capturePage(rect)
    if (image.isEmpty()) return { ok: false, error: 'Nothing was captured' }
    return savePng(e.sender, image, name)
  })
  // a picture the page drew itself (the status update, taller than the
  // screen, so it can't be captured from it), handed over as a PNG data URL
  const pngOf = (dataUrl: unknown): Electron.NativeImage | null => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return null
    const image = nativeImage.createFromDataURL(dataUrl)
    return image.isEmpty() ? null : image
  }
  ipcMain.handle('capture:copyImage', (_e, dataUrl: string) => {
    const image = pngOf(dataUrl)
    if (!image) return { ok: false, error: 'The picture came out empty' }
    clipboard.writeImage(image)
    return { ok: true }
  })
  ipcMain.handle('capture:saveImage', (e, dataUrl: string, name: string) => {
    const image = pngOf(dataUrl)
    if (!image) return { ok: false, error: 'The picture came out empty' }
    return savePng(e.sender, image, name)
  })

  ipcMain.handle('brand:get', () => getBrand())
  ipcMain.handle('brand:save', (_e, data: BrandData) => saveBrand(data))

  ipcMain.handle('toolbox:get', () => readToolbox())
  ipcMain.handle('toolbox:addGuide', () => addToolboxGuide())
  ipcMain.handle('toolbox:guideHtml', (_e, id: string) => getGuideHtml(id))
  ipcMain.handle('toolbox:removeGuide', (_e, id: string) => removeToolboxGuide(id))
  ipcMain.handle('toolbox:updateGuide', (_e, id: string, patch: { title?: string; html?: string }) =>
    updateToolboxGuide(id, patch)
  )
  ipcMain.handle('toolbox:addImages', () => addToolboxImages())
  ipcMain.handle('toolbox:copyImage', (_e, id: string) => copyToolboxImage(id))
  ipcMain.handle('toolbox:removeImage', (_e, id: string) => removeToolboxImage(id))
  ipcMain.handle(
    'toolbox:saveQuery',
    (_e, input: { id?: string; name: string; sql: string; note?: string }) =>
      saveToolboxQuery(input)
  )
  ipcMain.handle('toolbox:removeQuery', (_e, id: string) => removeToolboxQuery(id))
  ipcMain.handle('toolbox:importQueries', () => importToolboxQueries())
  ipcMain.handle('toolbox:addFiles', () => addToolboxFiles())
  ipcMain.handle('toolbox:saveFileCopy', (_e, id: string) => saveToolboxFileCopy(id))
  ipcMain.handle('toolbox:removeFile', (_e, id: string) => removeToolboxFile(id))

  // --- mail bridge (see docs/OUTLOOK.md) ---
  ipcMain.handle('mail:status', () => mailStatus())
  ipcMain.handle('mail:list', () => readMailbox())
  ipcMain.handle('mail:chooseFolder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const result = await dialog.showOpenDialog(win!, {
      title: 'Choose the Rowan mail folder inside OneDrive (the one holding "in")',
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return getSettings()
    const settings = updateSettings({ mailFolder: result.filePaths[0] })
    ensureMailDirs()
    startMailWatch()
    kickMailAssist()
    return settings
  })
  ipcMain.handle('mail:forgetFolder', () => {
    const settings = updateSettings({ mailFolder: null })
    stopMailWatch()
    return settings
  })

  ipcMain.handle('mail:draftReply', (_e, messageId: string, instruction?: string) =>
    draftMailReply(messageId, instruction)
  )
  ipcMain.handle('mail:queueDraft', (_e, input: MailDraftInput) => queueMailDraft(input))
  ipcMain.handle('mail:queueNew', (_e, input: MailNewDraftInput) => queueNewMailDraft(input))
  ipcMain.handle('mail:recipientsFor', (_e, names: string[]) => recipientsFor(names))
  ipcMain.handle('mail:summarize', (_e, messageId: string) => summarizeMailMessage(messageId))
  ipcMain.handle('mail:triage', () => readMailTriage())
  // the assistant: sorting state (asking also sorts anything waiting), your
  // re-sorts, the handoff lead, and "caught up"
  ipcMain.handle('mail:assist', () => {
    kickMailAssist()
    return mailAssistState()
  })
  ipcMain.handle('mail:setLevel', (_e, messageIds: string[], level: MailLevel) =>
    setMailLevel(messageIds, level)
  )
  ipcMain.handle('mail:handoff', () => mailHandoff())
  ipcMain.handle('mail:caughtUp', () => markCaughtUp())
  ipcMain.handle('mail:setHandled', (_e, messageIds: string[], handled: boolean) =>
    setMailHandled(messageIds, handled)
  )
  ipcMain.handle('mail:setRead', (_e, messageIds: string[], read: boolean) =>
    setMailRead(messageIds, read)
  )
  ipcMain.handle('mail:setStarred', (_e, messageIds: string[], starred: boolean) =>
    setMailStarred(messageIds, starred)
  )
  ipcMain.handle('mail:drafts', () => readFiledDrafts())
  ipcMain.handle('mail:draftNew', (_e, input: MailComposeDraftInput) => draftNewMail(input))

  // --- daily recap ---
  ipcMain.handle('recap:build', () => todaysBrief())
  ipcMain.handle('recap:rebuild', () => buildDailyRecap())
  ipcMain.handle('recap:narrate', (_e, recap: DailyRecap) => narrateRecap(recap))

  ipcMain.handle('clickup:status', () => clickupStatus())
  ipcMain.handle('clickup:connect', (_e, token: string) => connectClickup(token))
  ipcMain.handle('clickup:disconnect', () => {
    disconnectClickup()
    return getSettings()
  })
  ipcMain.handle('clickup:refresh', (_e, scope: 'mine' | 'all' = 'mine') => refreshClickup(scope))
  ipcMain.handle('clickup:activity', () => clickupActivity())
  ipcMain.handle('clickup:listTasks', (_e, listId: string) => fetchClickupListTasks(listId))
  ipcMain.handle('clickup:done', (_e, scope: 'mine' | 'all' = 'mine') => fetchClickupDone(scope))
  ipcMain.handle('clickup:lists', () => clickupLists())
  ipcMain.handle('clickup:listFields', (_e, listId: string) => clickupListFields(listId))
  ipcMain.handle('clickup:members', () => clickupMembers())
  ipcMain.handle('clickup:comments', (_e, taskId: string) => clickupComments(taskId))
  ipcMain.handle(
    'clickup:setPriority',
    (_e, taskId: string, priority: string | null, name: string, url?: string) =>
      setClickupTaskPriority(taskId, priority, name, url)
  )
  ipcMain.handle('clickup:rename', (_e, taskId: string, name: string, url?: string) =>
    renameClickupTask(taskId, name, url)
  )
  ipcMain.handle(
    'clickup:setAssignee',
    (_e, taskId: string, assignee: string, name: string, url?: string) =>
      setClickupTaskAssignee(taskId, assignee, name, url)
  )
  ipcMain.handle('clickup:push', (_e, input: ClickupPushInput) => pushClickupTask(input))
  ipcMain.handle(
    'clickup:complete',
    (_e, taskId: string, listId: string, name: string, url?: string) =>
      completeClickupTask(taskId, listId, name, url)
  )
  ipcMain.handle('clickup:listStatuses', (_e, listId: string) => clickupListStatuses(listId))
  ipcMain.handle(
    'clickup:setStatus',
    (_e, taskId: string, listId: string, status: string, name: string, url?: string) =>
      setClickupTaskStatus(taskId, listId, status, name, url)
  )
  ipcMain.handle(
    'clickup:setTaskDue',
    (_e, taskId: string, iso: string | null, name: string, url?: string) =>
      setClickupTaskDue(taskId, iso, name, url)
  )
  ipcMain.handle(
    'clickup:comment',
    (_e, taskId: string, text: string, name: string, url?: string) =>
      commentClickupTask(taskId, text, name, url)
  )
  ipcMain.handle(
    'actions:setClickupUrl',
    (_e, meetingId: string, index: number, url: string | null) => {
      const m = readMeeting(meetingId)
      const item = m?.summary?.actionItems[index]
      if (!m || !item) return null
      item.clickupUrl = url || undefined
      writeMeeting(m)
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('meeting:updated', m)
      }
      return m
    }
  )

  ipcMain.handle('actions:list', (): ActionRollupItem[] => {
    const ctx = identityContext()
    const items: ActionRollupItem[] = []
    for (const entry of listMeetings()) {
      const m = readMeeting(entry.id)
      if (!m?.summary) continue
      items.push(...actionRollup(m, ctx))
    }
    return items
  })

  // on your list or not, dismiss, snooze: states that aren't "done"
  ipcMain.handle(
    'actions:setState',
    (
      _e,
      meetingId: string,
      index: number,
      patch: { tracked?: boolean; dismissed?: boolean; snoozedUntil?: string | null }
    ) => {
      const m = readMeeting(meetingId)
      const item = m?.summary?.actionItems[index]
      if (!m || !item) return null
      if (patch.tracked !== undefined) {
        if (patch.tracked) {
          item.tracked = true
          // back on the list means it's live again
          delete item.dismissed
        } else delete item.tracked
      }
      if (patch.dismissed !== undefined) {
        if (patch.dismissed) item.dismissed = true
        else delete item.dismissed
      }
      if (patch.snoozedUntil !== undefined) {
        if (patch.snoozedUntil) item.snoozedUntil = patch.snoozedUntil
        else delete item.snoozedUntil
      }
      writeMeeting(m)
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('meeting:updated', m)
      }
      return m
    }
  )

  ipcMain.handle('actions:setTask', (_e, meetingId: string, index: number, text: string) => {
    const m = readMeeting(meetingId)
    const item = m?.summary?.actionItems[index]
    const task = String(text ?? '').trim()
    if (!m || !item || !task) return m ?? null
    item.task = task
    m.summaryEdited = true
    writeMeeting(m)
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('meeting:updated', m)
    return m
  })

  ipcMain.handle('actions:toggle', (_e, meetingId: string, index: number): boolean => {
    const m = readMeeting(meetingId)
    const item = m?.summary?.actionItems[index]
    if (!m || !item) return false
    item.done = !item.done
    writeMeeting(m)
    return item.done
  })

  ipcMain.handle(
    'actions:setOwner',
    (_e, meetingId: string, index: number, owner: string | null) => {
      const m = readMeeting(meetingId)
      const item = m?.summary?.actionItems[index]
      if (!m || !item) return null
      item.owner = owner?.trim() || null
      if (item.owner) addPerson(item.owner)
      writeMeeting(m)
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('meeting:updated', m)
      }
      return m
    }
  )

  ipcMain.handle(
    'actions:setDue',
    (_e, meetingId: string, index: number, isoDate: string | null) => {
      const m = readMeeting(meetingId)
      const item = m?.summary?.actionItems[index]
      if (!m || !item) return null
      item.dueDate = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : null
      writeMeeting(m)
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('meeting:updated', m)
      }
      return m
    }
  )

  ipcMain.handle(
    'meetings:exportMarkdown',
    async (e, defaultName: string, content: string): Promise<string | null> => {
      const win = BrowserWindow.fromWebContents(e.sender)
      const result = await dialog.showSaveDialog(win!, {
        title: 'Export meeting',
        defaultPath: join(app.getPath('documents'), defaultName),
        filters: [{ name: 'Markdown', extensions: ['md'] }]
      })
      if (result.canceled || !result.filePath) return null
      writeFileSync(result.filePath, content, 'utf-8')
      return result.filePath
    }
  )
}
