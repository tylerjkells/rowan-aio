import { contextBridge, ipcRenderer } from 'electron'
import type {
  SyncChangeEvent,
  SyncStatus,
  ActionRollupItem,
  AppSettings,
  AutoEndReason,
  RecoveredOffer,
  ResumeCheck,
  BrandData,
  BulkProgress,
  BulkScan,
  BulkSelection,
  CalendarEvent,
  ClickupActivityEvent,
  ClickupComment,
  ClickupDropdownField,
  ClickupList,
  ClickupMember,
  ClickupRefreshResult,
  ClickupPushInput,
  ClickupPushResult,
  ClickupStatus,
  ClickupStatusOption,
  ClickupTask,
  DailyRecap,
  DirectoryImportRow,
  DirectoryImportScan,
  EnergySample,
  EngineProgress,
  EngineStatus,
  EventBrief,
  InviteLookup,
  LibraryQA,
  DashboardEntry,
  DashboardInput,
  LinkEntry,
  PlanItem,
  PlanItemInput,
  PlanStatus,
  MailDraftInput,
  MailNewDraftInput,
  MailComposeDraftInput,
  MailFiledDraft,
  MailRecipients,
  MailAssistState,
  MailDraftResult,
  MailHandoff,
  MailLevel,
  MailMessage,
  MailStatus,
  MailTriage,
  PrepEntry,
  Meeting,
  MeetingListItem,
  MeetingSummary,
  MicApp,
  NavRequest,
  PersonDetails,
  PersonProfile,
  PersonSummary,
  RecordingMode,
  SeriesData,
  StatusImportResult,
  StatusUpdateData,
  TagInfo,
  TeamDesk,
  TeamSyncResult,
  TicketDesk,
  TicketNote,
  TicketSyncResult,
  ToolboxData,
  TranscriptSegment,
  UsageSummary,
  VoiceEngineStatus,
  WeeklyDigest,
  WhisperModel
} from '../shared/types'
import type { ClaudeLineup } from '../shared/claudeModels'
import type { SignupApproval } from '../shared/hub'

export interface LiveUpdate {
  id: string
  segments: TranscriptSegment[]
  transcribedMs: number
}

/** the mic picture from the main process's call detection */
export interface MicChange {
  active: MicApp[]
  started: MicApp[]
  stopped: MicApp[]
  doubtful: string[]
}

export interface VoiceSetupProgress {
  percent: number
  detail: string
  done?: boolean
  error?: string
}

export interface StorageStats {
  count: number
  totalBytes: number
  audioBytes: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const api = {
  sync: {
    status: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:status'),
    signIn: (email: string, password: string): Promise<SyncStatus> =>
      ipcRenderer.invoke('sync:signIn', email, password),
    /** create an account (the email must be approved on the hub) and sign in */
    signUp: (email: string, password: string): Promise<{ confirm: boolean; status: SyncStatus }> =>
      ipcRenderer.invoke('sync:signUp', email, password),
    signOut: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:signOut'),
    now: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:now'),
    /** the hub's administrators: who may create an account */
    approvals: (): Promise<SignupApproval[]> => ipcRenderer.invoke('sync:approvals'),
    approve: (email: string): Promise<SignupApproval[]> => ipcRenderer.invoke('sync:approve', email),
    withdraw: (email: string): Promise<SignupApproval[]> => ipcRenderer.invoke('sync:withdraw', email),
    changePassword: (password: string): Promise<SyncStatus> =>
      ipcRenderer.invoke('sync:changePassword', password),
    setAudioDays: (days: number): Promise<SyncStatus> => ipcRenderer.invoke('sync:setAudioDays', days),
    resolveDeletes: (choice: 'delete' | 'restore'): Promise<SyncStatus> =>
      ipcRenderer.invoke('sync:resolveDeletes', choice),
    setHub: (hub: { url: string; key: string } | null): Promise<SyncStatus> =>
      ipcRenderer.invoke('sync:setHub', hub),
    onStatus: (cb: (s: SyncStatus) => void): (() => void) => {
      const handler = (_e: unknown, s: SyncStatus): void => cb(s)
      ipcRenderer.on('sync:status', handler)
      return () => ipcRenderer.removeListener('sync:status', handler)
    },
    onChanged: (cb: (c: SyncChangeEvent) => void): (() => void) => {
      const handler = (_e: unknown, c: SyncChangeEvent): void => cb(c)
      ipcRenderer.on('sync:changed', handler)
      return () => ipcRenderer.removeListener('sync:changed', handler)
    },
    /** phone recordings this PC took: next one to transcribe, or null */
    nextUpload: (): Promise<string | null> => ipcRenderer.invoke('sync:nextUpload'),
    uploadDone: (id: string, error?: string): Promise<void> =>
      ipcRenderer.invoke('sync:uploadDone', id, error),
    onUploadWaiting: (cb: () => void): (() => void) => {
      const handler = (): void => cb()
      ipcRenderer.on('sync:transcribe', handler)
      return () => ipcRenderer.removeListener('sync:transcribe', handler)
    }
  },
  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
    update: (patch: Partial<AppSettings>): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:update', patch),
    setApiKey: (key: string | null): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:setApiKey', key),
    setOpenaiKey: (key: string | null): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:setOpenaiKey', key),
    testOpenaiKey: (key: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('settings:testOpenaiKey', key),
    testApiKey: (key: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('settings:testApiKey', key)
  },
  usage: {
    get: (): Promise<UsageSummary> => ipcRenderer.invoke('usage:get')
  },
  ai: {
    /** the newest Claude model in each family (Haiku, Sonnet, Opus) */
    claudeModels: (): Promise<ClaudeLineup> => ipcRenderer.invoke('ai:claudeModels')
  },
  engine: {
    status: (): Promise<EngineStatus> => ipcRenderer.invoke('engine:status'),
    setup: (model?: WhisperModel): Promise<EngineStatus> =>
      ipcRenderer.invoke('engine:setup', model),
    onProgress: (cb: (p: EngineProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: EngineProgress): void => cb(p)
      ipcRenderer.on('engine:progress', handler)
      return () => ipcRenderer.removeListener('engine:progress', handler)
    }
  },
  rec: {
    begin: (mode: RecordingMode): Promise<string> => ipcRenderer.invoke('rec:begin', mode),
    /** whether a stopped meeting can be recorded into some more (and why not) */
    canResume: (id: string): Promise<ResumeCheck> => ipcRenderer.invoke('rec:canResume', id),
    /** carry on recording a meeting that stopped; baseMs is where it left off */
    resume: (id: string): Promise<{ id: string; baseMs: number }> => ipcRenderer.invoke('rec:resume', id),
    /** recordings rescued after the app closed unexpectedly, cut off recently enough to offer to resume */
    recovered: (): Promise<RecoveredOffer[]> => ipcRenderer.invoke('rec:recovered'),
    pcm: (id: string, chunk: ArrayBuffer): void => ipcRenderer.send('rec:pcm', id, chunk),
    /** the playback recording as it records, kept on disk in case the app dies */
    webm: (id: string, chunk: ArrayBuffer): void => ipcRenderer.send('rec:webm', id, chunk),
    finish: (
      id: string,
      webm: ArrayBuffer,
      durationMs: number,
      energy: EnergySample[] | null,
      autoEnd: AutoEndReason | null
    ): Promise<Meeting> =>
      ipcRenderer.invoke('rec:finish', id, webm, durationMs, energy, autoEnd),
    cancel: (id: string): Promise<void> => ipcRenderer.invoke('rec:cancel', id),
    stashNotes: (id: string, text: string): void => ipcRenderer.send('rec:stashNotes', id, text),
    /** name the recording while it runs; it wins over the calendar event's title */
    setTitle: (id: string, title: string): void => ipcRenderer.send('rec:setTitle', id, title),
    readNotes: (id: string): Promise<string> => ipcRenderer.invoke('rec:readNotes', id),
    onLive: (cb: (u: LiveUpdate) => void): (() => void) => {
      const handler = (_e: unknown, u: LiveUpdate): void => cb(u)
      ipcRenderer.on('rec:live', handler)
      return () => ipcRenderer.removeListener('rec:live', handler)
    }
  },
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  appChannel: (): Promise<'stable' | 'test' | 'dev'> => ipcRenderer.invoke('app:channel'),
  update: {
    onReady: (cb: (version: string) => void): (() => void) => {
      const handler = (_e: unknown, v: string): void => cb(v)
      ipcRenderer.on('update:ready', handler)
      return () => ipcRenderer.removeListener('update:ready', handler)
    },
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    check: (): Promise<{
      status: 'downloading' | 'current' | 'unavailable'
      version?: string
      error?: string
    }> => ipcRenderer.invoke('update:check')
  },
  meetings: {
    list: (): Promise<MeetingListItem[]> => ipcRenderer.invoke('meetings:list'),
    get: (id: string): Promise<Meeting | null> => ipcRenderer.invoke('meetings:get', id),
    rename: (id: string, title: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:rename', id, title),
    delete: (id: string): Promise<void> => ipcRenderer.invoke('meetings:delete', id),
    retry: (id: string): Promise<void> => ipcRenderer.invoke('meetings:retry', id),
    retranscribeBegin: (id: string): Promise<boolean> => ipcRenderer.invoke('retrans:begin', id),
    retranscribePcm: (id: string, chunk: ArrayBuffer): void =>
      ipcRenderer.send('retrans:pcm', id, chunk),
    retranscribeFinish: (id: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('retrans:finish', id),
    retranscribeCancel: (id: string): Promise<void> => ipcRenderer.invoke('retrans:cancel', id),
    /** instructions: one-off asks for this run, on top of the standing ones in Settings */
    resummarize: (id: string, model?: string, instructions?: string): Promise<void> =>
      ipcRenderer.invoke('meetings:resummarize', id, model, instructions),
    setTags: (id: string, tags: string[]): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:setTags', id, tags),
    /** hand edits; the meeting is flagged so regenerating asks first */
    editSummary: (
      id: string,
      patch: Partial<Pick<MeetingSummary, 'tldr' | 'decisions' | 'openQuestions' | 'keyPoints' | 'topics'>>
    ): Promise<Meeting | null> => ipcRenderer.invoke('meetings:editSummary', id, patch),
    exportMarkdown: (defaultName: string, content: string): Promise<string | null> =>
      ipcRenderer.invoke('meetings:exportMarkdown', defaultName, content),
    ask: (id: string, question: string): Promise<string> =>
      ipcRenderer.invoke('meetings:ask', id, question),
    identifySpeakers: (id: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:identifySpeakers', id),
    renameSpeaker: (id: string, from: string, to: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:renameSpeaker', id, from, to),
    editSegment: (id: string, index: number, text: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:editSegment', id, index, text),
    deleteSegments: (id: string, from: number, to: number): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:deleteSegments', id, from, to),
    setNotes: (id: string, text: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:setNotes', id, text),
    setSpeakers: (id: string, names: { me: string; them: string }): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:setSpeakers', id, names),
    setAttendees: (id: string, names: string[]): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:setAttendees', id, names),
    /** who was invited: from the calendar, else the invitation email */
    attendeesFromCalendar: (id: string): Promise<InviteLookup | null> =>
      ipcRenderer.invoke('meetings:attendeesFromCalendar', id),
    import: (title: string, dateIso: string, text: string): Promise<Meeting> =>
      ipcRenderer.invoke('meetings:import', title, dateIso, text),
    bulkPick: (kind: 'zip' | 'folder'): Promise<BulkScan | null> =>
      ipcRenderer.invoke('bulk:pick', kind),
    bulkRun: (selection: BulkSelection[]): Promise<void> =>
      ipcRenderer.invoke('bulk:run', selection),
    bulkCancel: (): Promise<void> => ipcRenderer.invoke('bulk:cancel'),
    bulkStatus: (): Promise<BulkProgress | null> => ipcRenderer.invoke('bulk:status'),
    onBulkProgress: (cb: (p: BulkProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: BulkProgress): void => cb(p)
      ipcRenderer.on('bulk:progress', handler)
      return () => ipcRenderer.removeListener('bulk:progress', handler)
    },
    search: (query: string): Promise<{ id: string; snippet: string }[]> =>
      ipcRenderer.invoke('meetings:search', query),
    briefFor: (eventTitle: string): Promise<EventBrief | null> =>
      ipcRenderer.invoke('meetings:briefFor', eventTitle),
    deleteAudio: (id: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('meetings:deleteAudio', id),
    /** false when the recording lives only on another of your PCs */
    audioHere: (id: string): Promise<boolean> => ipcRenderer.invoke('meetings:audioHere', id),
    storageStats: (): Promise<StorageStats> => ipcRenderer.invoke('meetings:storageStats'),
    onUpdated: (cb: (m: Meeting) => void): (() => void) => {
      const handler = (_e: unknown, m: Meeting): void => cb(m)
      ipcRenderer.on('meeting:updated', handler)
      return () => ipcRenderer.removeListener('meeting:updated', handler)
    }
  },
  voice: {
    status: (): Promise<VoiceEngineStatus> => ipcRenderer.invoke('voice:status'),
    setup: (): Promise<VoiceEngineStatus> => ipcRenderer.invoke('voice:setup'),
    onProgress: (cb: (p: VoiceSetupProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: VoiceSetupProgress): void => cb(p)
      ipcRenderer.on('voice:progress', handler)
      return () => ipcRenderer.removeListener('voice:progress', handler)
    },
    forget: (): Promise<VoiceEngineStatus> => ipcRenderer.invoke('voice:forget'),
    /** 'needs-audio': decode the recording and stream it via begin/pcm/finish */
    identify: (id: string): Promise<'done' | 'needs-audio'> => ipcRenderer.invoke('voice:identify', id),
    begin: (id: string): Promise<boolean> => ipcRenderer.invoke('voice:begin', id),
    pcm: (id: string, chunk: ArrayBuffer): void => ipcRenderer.send('voice:pcm', id, chunk),
    finish: (id: string): Promise<Meeting | null> => ipcRenderer.invoke('voice:finish', id),
    cancel: (id: string): Promise<void> => ipcRenderer.invoke('voice:cancel', id)
  },
  tags: {
    /** every tag in use, most used first */
    all: (): Promise<TagInfo[]> => ipcRenderer.invoke('tags:all'),
    /** tag name (lowercased) -> color index */
    colors: (): Promise<Record<string, number>> => ipcRenderer.invoke('tags:colors')
  },
  nav: {
    /** collect a page (or a recording) the main process asked for; gesture: called from the rowan-nav event */
    take: (gesture: boolean): Promise<NavRequest | null> => ipcRenderer.invoke('nav:take', gesture),
    /** rowan-aio://meeting/<id>?t=… for this build */
    meetingUrl: (id: string, ms?: number): Promise<string> =>
      ipcRenderer.invoke('app:meetingUrl', id, ms)
  },
  mic: {
    state: (): Promise<MicChange> => ipcRenderer.invoke('mic:state'),
    onChange: (cb: (c: MicChange) => void): (() => void) => {
      const handler = (_e: unknown, c: MicChange): void => cb(c)
      ipcRenderer.on('mic:state', handler)
      return () => ipcRenderer.removeListener('mic:state', handler)
    }
  },
  calendar: {
    connect: (url: string): Promise<{ ok: boolean; error?: string; countThisWeek?: number }> =>
      ipcRenderer.invoke('calendar:connect', url),
    disconnect: (): Promise<AppSettings> => ipcRenderer.invoke('calendar:disconnect'),
    today: (): Promise<{ events: CalendarEvent[]; error?: string }> =>
      ipcRenderer.invoke('calendar:today'),
    liveEvent: (startedAtIso: string): Promise<CalendarEvent | null> =>
      ipcRenderer.invoke('calendar:liveEvent', startedAtIso),
    range: (fromIso: string, toIso: string): Promise<{ events: CalendarEvent[]; error?: string }> =>
      ipcRenderer.invoke('calendar:range', fromIso, toIso)
  },
  prep: {
    all: (): Promise<Record<string, PrepEntry>> => ipcRenderer.invoke('prep:all'),
    set: (id: string, text: string): Promise<Record<string, PrepEntry>> =>
      ipcRenderer.invoke('prep:set', id, text),
    addFiles: (id: string): Promise<Record<string, PrepEntry> | null> =>
      ipcRenderer.invoke('prep:addFiles', id),
    removeFile: (id: string, fileId: string): Promise<Record<string, PrepEntry>> =>
      ipcRenderer.invoke('prep:removeFile', id, fileId),
    openFile: (id: string, fileId: string): Promise<void> =>
      ipcRenderer.invoke('prep:openFile', id, fileId)
  },
  ask: {
    history: (): Promise<LibraryQA[]> => ipcRenderer.invoke('ask:history'),
    ask: (question: string): Promise<LibraryQA> => ipcRenderer.invoke('ask:ask', question),
    clear: (): Promise<void> => ipcRenderer.invoke('ask:clear')
  },
  digest: {
    build: (): Promise<WeeklyDigest> => ipcRenderer.invoke('digest:build')
  },
  claude: {
    status: (): Promise<{ claudeFound: boolean; configured: boolean; claudeRunning: boolean }> =>
      ipcRenderer.invoke('claude:status'),
    connect: (): Promise<{ claudeFound: boolean; configured: boolean; claudeRunning: boolean }> =>
      ipcRenderer.invoke('claude:connect'),
    disconnect: (): Promise<{ claudeFound: boolean; configured: boolean; claudeRunning: boolean }> =>
      ipcRenderer.invoke('claude:disconnect')
  },
  backup: {
    run: (): Promise<{ path: string; bytes: number } | null> => ipcRenderer.invoke('backup:run'),
    chooseFolder: (): Promise<AppSettings> => ipcRenderer.invoke('backup:chooseFolder')
  },
  series: {
    siblings: (meetingId: string): Promise<string[]> =>
      ipcRenderer.invoke('series:siblings', meetingId),
    get: (title: string): Promise<SeriesData> => ipcRenderer.invoke('series:get', title)
  },
  people: {
    list: (): Promise<PersonSummary[]> => ipcRenderer.invoke('people:list'),
    profile: (name: string): Promise<PersonProfile | null> =>
      ipcRenderer.invoke('people:profile', name),
    merge: (from: string, to: string): Promise<PersonSummary[]> =>
      ipcRenderer.invoke('people:merge', from, to),
    setDetails: (name: string, details: PersonDetails): Promise<PersonSummary[]> =>
      ipcRenderer.invoke('people:setDetails', name, details),
    remove: (name: string): Promise<PersonSummary[]> => ipcRenderer.invoke('people:remove', name),
    rename: (from: string, to: string): Promise<PersonSummary[]> =>
      ipcRenderer.invoke('people:rename', from, to),
    importScan: (): Promise<DirectoryImportScan | null> => ipcRenderer.invoke('people:importScan'),
    /** adds the people who are new; fillExisting also fills blank details of those already there */
    importApply: (rows: DirectoryImportRow[], opts?: { fillExisting?: boolean }): Promise<PersonSummary[]> =>
      ipcRenderer.invoke('people:importApply', rows, opts)
  },
  dashboards: {
    list: (): Promise<DashboardEntry[]> => ipcRenderer.invoke('dashboards:list'),
    /** add (no id) or update; rejects when the address is not a web page */
    save: (entry: DashboardInput): Promise<DashboardEntry[]> =>
      ipcRenderer.invoke('dashboards:save', entry),
    remove: (id: string): Promise<DashboardEntry[]> => ipcRenderer.invoke('dashboards:remove', id),
    move: (id: string, delta: -1 | 1): Promise<DashboardEntry[]> =>
      ipcRenderer.invoke('dashboards:move', id, delta),
    /** forget every dashboard sign-in */
    signOut: (): Promise<void> => ipcRenderer.invoke('dashboards:signOut'),
    openExternal: (url: string): Promise<void> => ipcRenderer.invoke('dashboards:openExternal', url),
    /** Ctrl+K pressed inside a dashboard */
    onFind: (cb: () => void): (() => void) => {
      const handler = (): void => cb()
      ipcRenderer.on('dashboards:find', handler)
      return () => ipcRenderer.removeListener('dashboards:find', handler)
    }
  },
  links: {
    list: (): Promise<LinkEntry[]> => ipcRenderer.invoke('links:list'),
    save: (entry: Partial<LinkEntry> & Omit<LinkEntry, 'id'>): Promise<LinkEntry[]> =>
      ipcRenderer.invoke('links:save', entry),
    remove: (id: string): Promise<LinkEntry[]> => ipcRenderer.invoke('links:remove', id),
    togglePin: (id: string): Promise<LinkEntry[]> => ipcRenderer.invoke('links:togglePin', id),
    pickThumb: (id: string): Promise<LinkEntry[] | null> =>
      ipcRenderer.invoke('links:pickThumb', id),
    autoThumb: (id: string): Promise<{ links?: LinkEntry[]; error?: string }> =>
      ipcRenderer.invoke('links:autoThumb', id),
    clearThumb: (id: string): Promise<LinkEntry[]> => ipcRenderer.invoke('links:clearThumb', id)
  },
  planner: {
    list: (): Promise<PlanItem[]> => ipcRenderer.invoke('planner:list'),
    /** adds the item; returns the new list and the new item's id */
    add: (input: PlanItemInput): Promise<{ items: PlanItem[]; id: string }> =>
      ipcRenderer.invoke('planner:add', input),
    update: (id: string, patch: Partial<PlanItem>): Promise<PlanItem[]> =>
      ipcRenderer.invoke('planner:update', id, patch),
    /** drop into a column, before another item there (null = at the end) */
    move: (id: string, status: PlanStatus, beforeId: string | null): Promise<PlanItem[]> =>
      ipcRenderer.invoke('planner:move', id, status, beforeId),
    remove: (id: string): Promise<PlanItem[]> => ipcRenderer.invoke('planner:remove', id)
  },
  tickets: {
    get: (): Promise<TicketDesk> => ipcRenderer.invoke('tickets:get'),
    /** merge a pasted ServiceNow JSONv2 page (or a Ticket Desk notes export) */
    apply: (text: string): Promise<TicketSyncResult> => ipcRenderer.invoke('tickets:apply', text),
    /** the same, straight from the clipboard */
    applyClipboard: (): Promise<TicketSyncResult> => ipcRenderer.invoke('tickets:applyClipboard'),
    setNote: (number: string, patch: Partial<TicketNote>): Promise<TicketNote> =>
      ipcRenderer.invoke('tickets:setNote', number, patch)
  },
  team: {
    get: (): Promise<TeamDesk> => ipcRenderer.invoke('team:get'),
    /** merge a pasted JSONv2 page of the team's incidents */
    apply: (text: string): Promise<TeamSyncResult> => ipcRenderer.invoke('team:apply', text),
    applyClipboard: (): Promise<TeamSyncResult> => ipcRenderer.invoke('team:applyClipboard')
  },
  statusUpdate: {
    get: (): Promise<StatusUpdateData> => ipcRenderer.invoke('statusUpdate:get'),
    /** save just the parts that changed */
    save: (patch: Partial<StatusUpdateData>): Promise<void> => ipcRenderer.invoke('statusUpdate:save', patch),
    /** replace everything with a picked export file; null = canceled */
    importFile: (): Promise<StatusImportResult> => ipcRenderer.invoke('statusUpdate:import'),
    exportFile: (): Promise<{ ok: boolean; path?: string; error?: string } | null> =>
      ipcRenderer.invoke('statusUpdate:export')
  },
  clipboard: {
    writeRich: (html: string, text: string): Promise<void> =>
      ipcRenderer.invoke('clipboard:writeRich', html, text)
  },
  capture: {
    /** a part of the page, in page pixels and on screen, onto the clipboard as an image */
    copy: (rect: Rect): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('capture:copy', rect),
    /** the same, saved as a PNG wherever the user picks */
    save: (rect: Rect, name: string): Promise<{ ok: boolean; error?: string; path?: string }> =>
      ipcRenderer.invoke('capture:save', rect, name),
    /** a picture the page drew itself (a PNG data URL) onto the clipboard */
    copyImage: (dataUrl: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('capture:copyImage', dataUrl),
    /** the same, saved as a PNG wherever the user picks */
    saveImage: (dataUrl: string, name: string): Promise<{ ok: boolean; error?: string; path?: string }> =>
      ipcRenderer.invoke('capture:saveImage', dataUrl, name)
  },
  brand: {
    get: (): Promise<BrandData> => ipcRenderer.invoke('brand:get'),
    save: (data: BrandData): Promise<BrandData> => ipcRenderer.invoke('brand:save', data)
  },
  toolbox: {
    get: (): Promise<ToolboxData> => ipcRenderer.invoke('toolbox:get'),
    addGuide: (): Promise<ToolboxData | { error: string } | null> =>
      ipcRenderer.invoke('toolbox:addGuide'),
    guideHtml: (id: string): Promise<string | null> => ipcRenderer.invoke('toolbox:guideHtml', id),
    removeGuide: (id: string): Promise<ToolboxData> =>
      ipcRenderer.invoke('toolbox:removeGuide', id),
    updateGuide: (id: string, patch: { title?: string; html?: string }): Promise<ToolboxData> =>
      ipcRenderer.invoke('toolbox:updateGuide', id, patch),
    addImages: (): Promise<ToolboxData | null> => ipcRenderer.invoke('toolbox:addImages'),
    copyImage: (id: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('toolbox:copyImage', id),
    removeImage: (id: string): Promise<ToolboxData> =>
      ipcRenderer.invoke('toolbox:removeImage', id),
    saveQuery: (input: {
      id?: string
      name: string
      sql: string
      note?: string
    }): Promise<ToolboxData> => ipcRenderer.invoke('toolbox:saveQuery', input),
    removeQuery: (id: string): Promise<ToolboxData> =>
      ipcRenderer.invoke('toolbox:removeQuery', id),
    importQueries: (): Promise<{ data: ToolboxData; added: number; updated: number } | null> =>
      ipcRenderer.invoke('toolbox:importQueries'),
    addFiles: (): Promise<ToolboxData | null> => ipcRenderer.invoke('toolbox:addFiles'),
    saveFileCopy: (id: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('toolbox:saveFileCopy', id),
    removeFile: (id: string): Promise<ToolboxData> => ipcRenderer.invoke('toolbox:removeFile', id)
  },
  mail: {
    status: (): Promise<MailStatus> => ipcRenderer.invoke('mail:status'),
    list: (): Promise<MailMessage[]> => ipcRenderer.invoke('mail:list'),
    chooseFolder: (): Promise<AppSettings> => ipcRenderer.invoke('mail:chooseFolder'),
    forgetFolder: (): Promise<AppSettings> => ipcRenderer.invoke('mail:forgetFolder'),
    /** ask the model for a reply, with Rowan's context behind it */
    draftReply: (messageId: string, instruction?: string): Promise<MailDraftResult> =>
      ipcRenderer.invoke('mail:draftReply', messageId, instruction),
    triage: (): Promise<MailTriage> => ipcRenderer.invoke('mail:triage'),
    setHandled: (messageIds: string[], handled: boolean): Promise<MailTriage> =>
      ipcRenderer.invoke('mail:setHandled', messageIds, handled),
    setRead: (messageIds: string[], read: boolean): Promise<MailTriage> =>
      ipcRenderer.invoke('mail:setRead', messageIds, read),
    setStarred: (messageIds: string[], starred: boolean): Promise<MailTriage> =>
      ipcRenderer.invoke('mail:setStarred', messageIds, starred),
    /** drafts filed to the outbound folder that the flow has not picked up yet */
    drafts: (): Promise<MailFiledDraft[]> => ipcRenderer.invoke('mail:drafts'),
    /** ask the model for a fresh message from the compose card */
    draftNew: (input: MailComposeDraftInput): Promise<MailDraftResult> =>
      ipcRenderer.invoke('mail:draftNew', input),
    /** a short read on one message */
    summarize: (messageId: string): Promise<MailDraftResult> =>
      ipcRenderer.invoke('mail:summarize', messageId),
    /** file the draft for the outbound flow to turn into an Outlook draft */
    queueDraft: (input: MailDraftInput): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('mail:queueDraft', input),
    /** file a fresh message (e.g. a meeting follow-up) as an Outlook draft */
    queueNew: (input: MailNewDraftInput): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('mail:queueNew', input),
    /** resolve participant names to addresses via the people directory */
    recipientsFor: (names: string[]): Promise<MailRecipients> =>
      ipcRenderer.invoke('mail:recipientsFor', names),
    /** the bridge folder gained or lost files */
    onChanged: (fn: () => void): (() => void) => {
      const handler = (): void => fn()
      ipcRenderer.on('mail:changed', handler)
      return () => ipcRenderer.removeListener('mail:changed', handler)
    },
    /** the assistant's sorting; asking also sorts anything still waiting */
    assist: (): Promise<MailAssistState> => ipcRenderer.invoke('mail:assist'),
    /** re-sort by hand; the sender's preference steers later sorting */
    setLevel: (messageIds: string[], level: MailLevel): Promise<MailAssistState> =>
      ipcRenderer.invoke('mail:setLevel', messageIds, level),
    /** the lead for "while you were away" */
    handoff: (): Promise<MailHandoff> => ipcRenderer.invoke('mail:handoff'),
    caughtUp: (): Promise<MailAssistState> => ipcRenderer.invoke('mail:caughtUp'),
    onAssist: (fn: (state: MailAssistState) => void): (() => void) => {
      const handler = (_e: unknown, state: MailAssistState): void => fn(state)
      ipcRenderer.on('mail:assist', handler)
      return () => ipcRenderer.removeListener('mail:assist', handler)
    }
  },
  recap: {
    build: (): Promise<DailyRecap> => ipcRenderer.invoke('recap:build'),
    /** rebuild without generating a brief (used by the refresh button) */
    rebuild: (): Promise<DailyRecap> => ipcRenderer.invoke('recap:rebuild'),
    /** the background watch wrote today's brief */
    onUpdated: (fn: () => void): (() => void) => {
      const handler = (): void => fn()
      ipcRenderer.on('recap:updated', handler)
      return () => ipcRenderer.removeListener('recap:updated', handler)
    },
    narrate: (recap: DailyRecap): Promise<{ ok: boolean; text?: string; error?: string }> =>
      ipcRenderer.invoke('recap:narrate', recap)
  },
  clickup: {
    status: (): Promise<ClickupStatus> => ipcRenderer.invoke('clickup:status'),
    connect: (token: string): Promise<ClickupStatus> => ipcRenderer.invoke('clickup:connect', token),
    disconnect: (): Promise<AppSettings> => ipcRenderer.invoke('clickup:disconnect'),
    refresh: (
      scope: 'mine' | 'all'
    ): Promise<ClickupRefreshResult> => ipcRenderer.invoke('clickup:refresh', scope),
    /** the Activity changelog, once the last refresh has worked out what changed */
    activity: (): Promise<ClickupActivityEvent[]> => ipcRenderer.invoke('clickup:activity'),
    /** one list's open tasks, fetched from the list itself */
    listTasks: (listId: string): Promise<ClickupTask[]> => ipcRenderer.invoke('clickup:listTasks', listId),
    /** tasks finished in the last month */
    done: (scope: 'mine' | 'all'): Promise<ClickupTask[]> => ipcRenderer.invoke('clickup:done', scope),
    lists: (): Promise<ClickupList[]> => ipcRenderer.invoke('clickup:lists'),
    listFields: (listId: string): Promise<ClickupDropdownField[]> =>
      ipcRenderer.invoke('clickup:listFields', listId),
    members: (): Promise<ClickupMember[]> => ipcRenderer.invoke('clickup:members'),
    comments: (taskId: string): Promise<ClickupComment[]> =>
      ipcRenderer.invoke('clickup:comments', taskId),
    setPriority: (
      taskId: string,
      priority: string | null,
      name: string,
      url?: string
    ): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('clickup:setPriority', taskId, priority, name, url),
    rename: (taskId: string, name: string, url?: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('clickup:rename', taskId, name, url),
    setAssignee: (
      taskId: string,
      assignee: string,
      name: string,
      url?: string
    ): Promise<{ ok: boolean; assignedTo?: string; error?: string }> =>
      ipcRenderer.invoke('clickup:setAssignee', taskId, assignee, name, url),
    push: (input: ClickupPushInput): Promise<ClickupPushResult> =>
      ipcRenderer.invoke('clickup:push', input),
    complete: (
      taskId: string,
      listId: string,
      name: string,
      url?: string
    ): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('clickup:complete', taskId, listId, name, url),
    listStatuses: (listId: string): Promise<ClickupStatusOption[]> =>
      ipcRenderer.invoke('clickup:listStatuses', listId),
    setStatus: (
      taskId: string,
      listId: string,
      status: string,
      name: string,
      url?: string
    ): Promise<{ ok: boolean; finished?: boolean; error?: string }> =>
      ipcRenderer.invoke('clickup:setStatus', taskId, listId, status, name, url),
    setTaskDue: (
      taskId: string,
      iso: string | null,
      name: string,
      url?: string
    ): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('clickup:setTaskDue', taskId, iso, name, url),
    comment: (
      taskId: string,
      text: string,
      name: string,
      url?: string
    ): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('clickup:comment', taskId, text, name, url)
  },
  actions: {
    list: (): Promise<ActionRollupItem[]> => ipcRenderer.invoke('actions:list'),
    setState: (
      meetingId: string,
      index: number,
      patch: { tracked?: boolean; dismissed?: boolean; snoozedUntil?: string | null }
    ): Promise<Meeting | null> => ipcRenderer.invoke('actions:setState', meetingId, index, patch),
    toggle: (meetingId: string, index: number): Promise<boolean> =>
      ipcRenderer.invoke('actions:toggle', meetingId, index),
    setTask: (meetingId: string, index: number, text: string): Promise<Meeting | null> =>
      ipcRenderer.invoke('actions:setTask', meetingId, index, text),
    setOwner: (meetingId: string, index: number, owner: string | null): Promise<Meeting | null> =>
      ipcRenderer.invoke('actions:setOwner', meetingId, index, owner),
    setDue: (meetingId: string, index: number, isoDate: string | null): Promise<Meeting | null> =>
      ipcRenderer.invoke('actions:setDue', meetingId, index, isoDate),
    setClickupUrl: (meetingId: string, index: number, url: string | null): Promise<Meeting | null> =>
      ipcRenderer.invoke('actions:setClickupUrl', meetingId, index, url)
  }
}

export type ScribeApi = typeof api

contextBridge.exposeInMainWorld('scribe', api)
