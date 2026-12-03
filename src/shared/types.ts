import type { ClaudeFamily } from './claudeModels'

export type RecordingMode = 'in-person' | 'virtual' | 'imported'

export type MeetingStage =
  /** recorded on the phone; waiting for one of your PCs to transcribe it */
  | 'uploaded'
  | 'recorded'
  | 'transcribing'
  | 'identifying'
  | 'summarizing'
  | 'ready'
  | 'transcript-only'
  | 'error'

export interface TranscriptSegment {
  /** start time in ms */
  from: number
  /** end time in ms */
  to: number
  text: string
  /**
   * who spoke: 'me'/'them' from audio-source labeling, or a display name
   * (e.g. "Priya") once speakers have been identified
   */
  speaker?: string
  /** tinydiarize: the speaker changes after this segment */
  turn?: boolean
  /** which voice the voice engine heard on this line (a key of meeting.voices) */
  voice?: number
}

/** one voice the voice engine found in a meeting */
export interface VoiceMeta {
  /** who it is: a person's name, 'me', or a "Speaker 2" placeholder */
  name: string
  /**
   * how the name was settled: your microphone on a call ('mic'), you
   * ('you'), a remembered voiceprint ('voice'), or the AI ('ai')
   */
  source?: 'mic' | 'you' | 'voice' | 'ai'
  /** seconds of speech in this voice */
  seconds: number
  /** the closest remembered voiceprint, when there was one */
  match?: { name: string; distance: number; strong: boolean }
}

export interface VoiceEngineStatus {
  /** this platform has a voice engine build */
  supported: boolean
  /** engine and models are downloaded */
  ready: boolean
  /** people the voiceprint library can recognize */
  people: number
}

/** periodic per-source loudness sample captured while recording */
export interface EnergySample {
  /** active-recording time in ms (pauses excluded) */
  t: number
  mic: number
  sys: number
}

export interface ActionItem {
  task: string
  owner: string | null
  due: string | null
  /** user-toggled completion state (not set by the model) */
  done?: boolean
  /** user-set ISO due date; overrides whatever parses out of the free-text due */
  dueDate?: string | null
  /** set once the item has been pushed to ClickUp */
  clickupUrl?: string
  /** user decided it isn't a real task (or isn't theirs); kept apart from done */
  dismissed?: boolean
  /** ISO date; the item hides from open lists until then */
  snoozedUntil?: string | null
  /**
   * on your Action items list. Only you add an item (from its meeting, or from
   * the list's "From recent meetings"); every item stays in its meeting's
   * summary either way.
   */
  tracked?: boolean
}

/** one Q&A exchange in "ask about this meeting" */
export interface MeetingQA {
  q: string
  a: string
}

/** one cited meeting under a library-wide answer */
export interface AskSource {
  /** marker used inline in the answer text, e.g. 1 for [1] */
  ref: number
  meetingId: string
  /** resolved at answer time so history renders even if the meeting is later deleted */
  meetingTitle: string
  createdAt: string
  /** moment in the meeting that best supports the answer, if the model tied it to one */
  timestampMs: number | null
}

/** one Q&A exchange in the library-wide Ask page */
export interface LibraryQA {
  q: string
  a: string
  sources: AskSource[]
  askedAt: string
}

/** a single action item in the cross-meeting rollup */
export interface ActionRollupItem {
  meetingId: string
  meetingTitle: string
  createdAt: string
  /** index into that meeting's summary.actionItems */
  index: number
  task: string
  owner: string | null
  due: string | null
  done: boolean
  /** effective ISO due date: the user's edit if set, else parsed from the free text */
  dueDate?: string
  /** the user set dueDate explicitly (so the free-text due is superseded) */
  dueEdited?: boolean
  /** canonical owner names after identity resolution ('Me' for the user); empty = unassigned */
  owners: string[]
  dismissed: boolean
  snoozedUntil?: string
  clickupUrl?: string
  /** on your Action items list (see ActionItem.tracked) */
  tracked: boolean
}

export interface SummaryTopic {
  heading: string
  notes: string[]
}

export interface MeetingSummary {
  title: string
  tldr: string
  /** discussion grouped into topical sections, meeting-minutes style */
  topics?: SummaryTopic[]
  /** legacy flat list from summaries generated before topics existed */
  keyPoints?: string[]
  decisions: string[]
  actionItems: ActionItem[]
  openQuestions: string[]
}

export interface Meeting {
  id: string
  title: string
  createdAt: string
  durationMs: number
  mode: RecordingMode
  stage: MeetingStage
  /** progress 0-100 while transcribing */
  progress?: number
  error?: string
  hasAudio: boolean
  transcript?: TranscriptSegment[]
  summary?: MeetingSummary
  qa?: MeetingQA[]
  /** display names for the two audio sources, e.g. { me: 'Tyler', them: 'David' } */
  speakerNames?: { me: string; them: string }
  /** participant names inherited from the matching calendar event */
  attendees?: string[]
  /** notes the user typed during or after the meeting; fed to the summarizer */
  notes?: string
  /** fingerprint of imported transcript text, so a re-import can skip it */
  importKey?: string
  /** the user's own labels, in the order applied */
  tags?: string[]
  /** the summary text was changed by hand; regenerating asks before replacing it */
  summaryEdited?: boolean
  /** voices the voice engine found, keyed by the voice number on transcript lines */
  voices?: Record<string, VoiceMeta>
  /** why the last voice identification run failed, if it did */
  voiceError?: string
  /** where it was recorded, when not on a PC */
  source?: 'phone'
  /** the PC (sync device id) that took an uploaded recording to transcribe, and when */
  claimedBy?: string
  claimedAt?: string
}

/** Lightweight listing shape (no transcript body) */
export interface MeetingListItem {
  id: string
  title: string
  createdAt: string
  durationMs: number
  mode: RecordingMode
  stage: MeetingStage
  progress?: number
  error?: string
  tldr?: string
  tags?: string[]
}

/** one label in the tag catalogue, with how many meetings carry it */
export interface TagInfo {
  name: string
  /** index into TAG_COLORS (shared/tags.ts) */
  color: number
  count: number
}

/** another app currently holding the microphone, as Windows reports it */
export interface MicApp {
  /** the registry entry: an exe path or a packaged app's family name */
  id: string
  /** display name, e.g. "Webex" */
  name: string
  /** epoch ms it was first seen using the mic */
  since: number
}

/** one event from the connected calendar feed */
/** an attachment on a meeting-prep note */
export interface PrepFile {
  id: string
  /** original filename, shown as the label */
  name: string
  /** stored filename under userData/prep */
  file: string
  /** renderable inline via scribe-media://prep/<file> */
  image: boolean
}

/** "before the meeting" note on a calendar occurrence */
export interface PrepEntry {
  text: string
  files: PrepFile[]
}

export interface CalendarEvent {
  id: string
  title: string
  /** ISO start/end */
  start: string
  end: string
  allDay: boolean
  location: string | null
  /** join link when a known meeting platform was found in the event */
  joinUrl: string | null
  /** display names of invitees + organizer, when the feed includes them */
  attendees: string[]
}

/** what Participants → From calendar invite found for a meeting */
export interface InviteLookup {
  names: string[]
  /** where the names came from: the calendar feed or the invitation email; null when none were found */
  from: 'calendar' | 'email' | null
  /** the calendar event at the meeting's time, when there is one */
  eventTitle: string | null
}

/** pre-meeting brief: where a meeting series left off last time */
export interface EventBrief {
  meetingId: string
  meetingTitle: string
  createdAt: string
  /**
   * true when matched by topic words rather than exact title — the brief's
   * lists are then filtered to points mentioning those words
   */
  related: boolean
  /** the words a related match was filtered by */
  filterWords?: string[]
  tldr: string | null
  decisions: string[]
  openActions: { task: string; owner: string | null; due: string | null }[]
  openQuestions: string[]
}

/** a recurring meeting thread: everything sharing one title */
export interface SeriesData {
  title: string
  /** newest first */
  occurrences: { id: string; title: string; createdAt: string; durationMs: number; tldr?: string }[]
  /** decisions grouped by occurrence, newest first */
  decisions: { meetingId: string; createdAt: string; items: string[] }[]
  /** open action items across the whole series */
  openActions: ActionRollupItem[]
}

/** the Monday-morning rollup */
export interface WeeklyDigest {
  /** e.g. "July 14" (the day the digest was generated) */
  weekLabel: string
  lastWeekMeetings: { id: string; title: string; createdAt: string; durationMs: number }[]
  /** open items assigned to Me, all meetings */
  myOpen: ActionRollupItem[]
  /** open items (any owner) from meetings more than two weeks old */
  aging: ActionRollupItem[]
  /** open-item counts per colleague */
  byPerson: { name: string; count: number }[]
}

/** one open ClickUp task assigned to the user */
export interface ClickupTask {
  id: string
  name: string
  /** the parent task's id and name when this is a subtask */
  parentId: string | null
  parentName: string | null
  /** the list's "Requestor" dropdown value, where the list has that field */
  requestor: string | null
  /** plain-text description, trimmed */
  description: string | null
  status: string
  statusColor: string | null
  /** ISO date (YYYY-MM-DD) or null */
  dueDate: string | null
  url: string
  listId: string
  listName: string
  folderName: string | null
  priority: string | null
  /** ClickUp's last-modified stamp, used for change detection */
  dateUpdated: string | null
  /** assignee display names */
  assignees: string[]
  /** ISO timestamp of completion, only on tasks from the Done fetch */
  dateDone: string | null
}

/** one entry in the local ClickUp changelog, produced by diffing refreshes */
/** one comment on a task's thread */
export interface ClickupComment {
  id: string
  author: string
  text: string
  /** ISO timestamp */
  at: string
}

/** a workspace member a task can be assigned to */
export interface ClickupMember {
  id: number
  name: string
  email: string
}

export interface ClickupRefreshResult {
  tasks: ClickupTask[]
  events: ClickupActivityEvent[]
  /** the workspace has more open tasks than were fetched */
  truncated: boolean
}

export interface ClickupActivityEvent {
  id: string
  /** ISO timestamp of when the change was noticed (or made) */
  at: string
  kind: 'new' | 'done' | 'status' | 'due' | 'comment' | 'removed' | 'you'
  taskName: string
  detail?: string
  url?: string
}

/** one status column on a ClickUp list */
export interface ClickupStatusOption {
  status: string
  color: string | null
  type: 'open' | 'custom' | 'done' | 'closed'
}

/** one list a task can be pushed to */
export interface ClickupList {
  id: string
  name: string
  folder: string | null
  space: string
}

export interface ClickupStatus {
  connected: boolean
  userName?: string
  userEmail?: string
  teamName?: string
  error?: string
}

/** one dropdown custom field a list exposes (own or inherited from its folder/space) */
export interface ClickupDropdownField {
  id: string
  name: string
  options: { id: string; name: string; color: string | null }[]
}

export interface ClickupPushInput {
  listId: string
  name: string
  description?: string
  /** owner name or email; resolved against workspace members */
  assignee?: string
  /** ISO date */
  dueDate?: string | null
  /** dropdown custom fields to set, e.g. the list's "Requestor" — value is the option id */
  customFields?: { id: string; value: string }[]
}

export interface ClickupPushResult {
  ok: boolean
  url?: string
  /** who the task got assigned to, if the assignee resolved */
  assignedTo?: string
  error?: string
}

/** one uploaded guide (Word doc rendered to HTML) in the Toolbox */
export interface ToolboxGuide {
  id: string
  title: string
  addedAt: string
  /** original filename, for reference */
  source: string
}

/** one reusable image in the Toolbox (logos, icons, buttons) */
export interface ToolboxImage {
  id: string
  name: string
  /** stored filename under toolbox/images */
  file: string
}

/** one stored file in the Toolbox (templates, starters) */
export interface ToolboxFile {
  id: string
  name: string
  /** stored filename under toolbox/files */
  file: string
  bytes: number
  addedAt: string
}

/** one saved SQL query in the Toolbox */
export interface ToolboxQuery {
  id: string
  name: string
  sql: string
  note?: string
  addedAt: string
}

export interface ToolboxData {
  guides: ToolboxGuide[]
  images: ToolboxImage[]
  files: ToolboxFile[]
  queries: ToolboxQuery[]
}

/** one saved link in the link hub */
export interface LinkEntry {
  id: string
  name: string
  url: string
  category: string
  note?: string
  pinned?: boolean
  /** thumbnail filename under userData/link-thumbs (card view) */
  thumb?: string
}

/** a dashboard shown inside the app on the Dashboards tab */
export interface DashboardEntry {
  id: string
  name: string
  /** http(s) page loaded in an embedded browser that keeps its own sign-ins */
  url: string
  /** sidebar folder it's filed under; none = Other */
  folder?: string
  /** also listed under Pinned at the top of the sidebar */
  pinned?: boolean
  /** a Tableau view shown with Tableau's own site around it, not just the dashboard */
  full?: boolean
}

/** a dashboard to add (no id) or update; folder and pinned left out keep what it had */
export type DashboardInput = Omit<DashboardEntry, 'id'> & { id?: string }

/** where a piece of Planner work sits: the ticket plan buckets, plus done */
export type PlanStatus = 'now' | 'next' | 'waiting' | 'later' | 'done'

/** one checklist step inside a Planner item */
export interface PlanStep {
  id: string
  text: string
  done: boolean
}

/** a link kept on a Planner item (a dashboard, a Drive file, a query) */
export interface PlanLink {
  id: string
  label: string
  url: string
}

/** a dated progress note on a Planner item */
export interface PlanUpdate {
  id: string
  /** ISO time */
  at: string
  text: string
}

/**
 * Off-the-books work in the Planner: asks and projects that aren't in ClickUp
 * or a ServiceNow ticket. Lives in userData/planner.json and is never synced
 * anywhere (until you send one to ClickUp yourself).
 */
export interface PlanItem {
  id: string
  title: string
  status: PlanStatus
  /** who asked for it; '' = your own */
  requester: string
  /** your own grouping label, e.g. "Growth programs"; '' = none */
  project: string
  /** YYYY-MM-DD; '' = no due date */
  due: string
  notes: string
  steps: PlanStep[]
  links: PlanLink[]
  /** oldest first */
  updates: PlanUpdate[]
  /** the ClickUp task it became, once sent there */
  clickupUrl?: string
  /** ISO times */
  createdAt: string
  updatedAt: string
  /** ISO time it was finished; '' while open */
  doneAt: string
  /** position within its column, lowest first */
  order: number
}

/** a Planner item to add: a title, and anything else you already know */
export type PlanItemInput = Partial<Omit<PlanItem, 'id' | 'createdAt' | 'updatedAt' | 'doneAt' | 'order'>> & {
  title: string
}

/** where a ticket sits in your own triage; '' = not triaged yet */
export type TicketPlan = 'now' | 'next' | 'later' | 'waiting' | ''

/** one comment or work note in a ServiceNow ticket's history */
export interface TicketEntry {
  /** ISO time */
  at: string
  /** display name as ServiceNow shows it, usually "Last, First" */
  who: string
  kind: 'comment' | 'worknote'
  /** signatures, safelinks and mailto noise stripped */
  text: string
}

/** a ServiceNow incident, as pasted from the JSONv2 list (see Tickets view) */
export interface Ticket {
  /** INC number; the key everywhere */
  number: string
  /** ServiceNow sys_id, for links back; '' when the paste lacked it */
  sysId: string
  title: string
  caller: string
  state: string
  /** ISO times */
  openedAt: string
  updatedAt: string
  closed: boolean
  /** ISO; '' while open */
  closedAt: string
  closeNotes: string
  /** newest first, as ServiceNow lists it */
  thread: TicketEntry[]
  /** the request type (u_incident_item), '' when unset; missing on tickets stored before 0.33 */
  type?: string
  /** ISO time of the update that first brought it in (the desk's syncedAt
   *  then); missing on tickets stored before the Latest import view */
  addedAt?: string
}

/** your own working state for a ticket; never sent to ServiceNow */
export interface TicketNote {
  plan: TicketPlan
  next: string
  notes: string
  /** your own label for tickets that belong together, e.g. "RO KPI Dashboard"; groups them in the agenda summary */
  topic?: string
  /** the updatedAt you last opened the ticket at; '' = never opened */
  seen: string
}

export interface TicketDesk {
  tickets: Ticket[]
  notes: Record<string, TicketNote>
  /** your name as ServiceNow shows it (from assigned_to), so your replies can be told apart */
  me: string | null
  /** ISO time of the last applied update */
  syncedAt: string | null
}

export interface TicketSyncSummary {
  open: number
  added: string[]
  updated: string[]
  closed: { number: string; title: string }[]
  /** already-closed tickets new to the desk (history) */
  archived: number
  /** plans and notes brought over from the Ticket Desk artifact */
  notesImported: number
}

/** one incident in the team's queue, slimmed to what the service report counts */
export interface TeamTicket {
  number: string
  sysId: string
  title: string
  caller: string
  /** who it's assigned to, display name ("Last, First") or '' */
  assignee: string
  state: string
  active: boolean
  /** ISO times; closedAt is '' while open */
  openedAt: string
  closedAt: string
  updatedAt: string
  /** the request type (u_incident_item) and how it came in (contact_type) */
  type: string
  channel: string
  /** was open, then dropped out of the group's list: reassigned elsewhere */
  gone?: boolean
  // The fields below came in with 0.32; tickets stored before then lack
  // them until the next update.
  /** ISO time it was marked resolved; ServiceNow closes it a few days later */
  resolvedAt?: string
  /** who marked it resolved; '' when the system did */
  resolvedBy?: string
  /** how it ended when that isn't a plain fix, e.g. "No Response from Caller" */
  closeCode?: string
  reopens?: number
  /** times it moved between assignment groups */
  reassignments?: number
  /** times the requester asked for a status update */
  inquiries?: number
  /** ISO time of the team's first customer-visible reply; '' when none yet */
  firstReplyAt?: string
}

export interface TeamDesk {
  tickets: TeamTicket[]
  syncedAt: string | null
  /** ISO start of the history the stored data covers */
  coverageStart: string | null
}

export type TeamSyncResult =
  | { ok: true; desk: TeamDesk; summary: { count: number; added: number; changed: number; left: number } }
  | { ok: false; error: string }

export type TicketSyncResult =
  | { ok: true; desk: TicketDesk; summary: TicketSyncSummary }
  | { ok: false; error: string }

/** each fixed piece of wording in the status update email (defaults in shared/statusItems) */
export type StatusLabel =
  | 'team'
  | 'title'
  | 'completed'
  | 'progress'
  | 'hold'
  | 'new'
  | 'newDashboards'
  | 'updates'
  | 'newSub'
  | 'colDashboard'
  | 'colCovers'
  | 'colChanged'
  | 'colLink'
  | 'colStatus'
  | 'colReason'
  | 'colPurpose'
  | 'openDashboard'
  | 'linkSoon'
  | 'requestedBy'
  | 'spotlight'
  | 'spotButton'
  | 'requestTitle'
  | 'requestBody'
  | 'hoursTitle'
  | 'past'
  | 'footer'

/** the three parts of the monthly status update email */
export type StatusSection = 'completed' | 'progress' | 'new'

/** one dashboard or project line in the status update */
export interface StatusItem {
  id: string
  section: StatusSection
  /** Rowan Online, WLS, …; '' for none */
  area: string
  name: string
  note: string
  order: number
  /** in progress only: the name of a StatusDef */
  status?: string
  /** completed only: a new dashboard, listed with its link */
  launched?: boolean
  link?: string
  target?: string
  requestedBy?: string
  /** the note as it went out last month, to flag in-progress notes left unchanged */
  lastSentNote?: string
  /** the Planner item it was added from, so it isn't suggested again */
  plannerId?: string
}

/** an in-progress status: its chip color, and whether it counts as On Hold */
export interface StatusDef {
  name: string
  /** a preset palette key from the original builder; color wins when set */
  tone?: string
  /** #RRGGBB */
  color?: string
  hold?: boolean
}

export interface StatusMeta {
  month: string
  intro: string
  /** under the intro: what the update covers, and that anything missing is still on the list */
  scope: string
  /** where past monthly updates are kept, linked at the bottom */
  pastLink: string
  /** the email's fixed wording where you changed it; anything not here is the default */
  labels: Partial<Record<StatusLabel, string>>
  mailbox: string
  oh1: string
  oh2: string
  /** sections left out of the email; their items are kept */
  hidden: StatusSection[]
  spotOn: boolean
  spotTitle: string
  spotBody: string
  spotLink: string
}

/** the spotlight picture, already shrunk to a JPEG data URL */
export interface StatusImage {
  data: string
  w: number
  h: number
}

/** a month as it was sent, saved by Start next month */
export interface StatusIssue {
  id: string
  month: string
  html: string
  plain: string
  archivedAt: string
  items?: Omit<StatusItem, 'id' | 'order' | 'lastSentNote'>[]
}

export interface StatusUpdateData {
  meta: StatusMeta
  statuses: StatusDef[]
  items: StatusItem[]
  issues: StatusIssue[]
  spotImg: StatusImage | null
}

export type StatusImportResult =
  | { ok: true; data: StatusUpdateData }
  | { ok: false; error: string }
  | null

/** one color in the brand guide */
export interface BrandColor {
  name: string
  /** #RRGGBB; null only for print-only spot colors */
  hex: string | null
  pantone?: string
  cmyk?: number[] | null
  printOnly?: boolean
}

export interface BrandPalette {
  name: string
  colors: BrandColor[]
}

export interface BrandData {
  palettes: BrandPalette[]
  notes: string[]
  typography?: { primarySans: string; alternatives: string[] }
}

/** editable directory fields for one colleague */
export interface PersonDetails {
  title?: string
  department?: string
  email?: string
  phone?: string
  office?: string
  /** display name of their manager (another person in the directory) */
  reportsTo?: string
  notes?: string
}

/** one parsed row of a directory CSV import */
export interface DirectoryImportRow {
  name: string
  details: PersonDetails
  /** the person already in People this row is (by email or name); 'Me' for you */
  existing?: string
}

/** result of scanning a CSV file chosen for directory import */
export interface DirectoryImportScan {
  file: string
  rows: DirectoryImportRow[]
  /** rows dropped for missing/invalid names */
  skipped: number
  /** which directory field was read from which CSV column */
  mapped: Record<string, string>
  error?: string
}

/** one row on the People page */
export interface PersonSummary {
  name: string
  meetingCount: number
  openItems: number
  details?: PersonDetails
}

export interface PersonMeetingRef {
  id: string
  title: string
  createdAt: string
  tldr?: string
}

/** everything the app knows about one colleague */
export interface PersonProfile {
  name: string
  details?: PersonDetails
  /** meetings they appeared in (attendee, named speaker, or item owner) */
  meetings: PersonMeetingRef[]
  /** action items they own, open and done */
  items: ActionRollupItem[]
  /** your own open items from meetings you shared with them */
  myCommitments: ActionRollupItem[]
}

/** a page the main process can send the window to (deep links, tray, notifications) */
export type NavTarget =
  | { name: 'today' }
  | { name: 'library'; query?: string }
  | { name: 'record' }
  | { name: 'meeting'; id: string; at?: number }
  | { name: 'actions' }
  | { name: 'people' }
  | { name: 'person'; person: string }
  | { name: 'settings' }

export interface NavRequest {
  view: NavTarget
  /** start recording in this mode as soon as the Record page is up */
  autostart?: RecordingMode
}

/** why a recording stopped itself */
export type AutoEndReason = 'silence' | 'overrun' | 'callEnded'

/** whether a stopped recording can be carried on, and from where */
export type ResumeCheck =
  | { ok: true; mode: RecordingMode; baseMs: number; title: string }
  | { ok: false; reason: string }

/** a recording the app rescued at startup after it closed unexpectedly */
export interface RecoveredOffer {
  id: string
  title: string
  /** epoch ms the audio stops */
  endedAt: number
}

/** one file found by a bulk import scan */
export interface BulkCandidate {
  /** absolute path of the source file (also the selection key) */
  path: string
  /** path shown in the UI, relative to the chosen folder or archive */
  relPath: string
  title: string
  /** best guess at when the meeting happened */
  dateIso: string
  /** where that guess came from, so the UI can flag the weak ones */
  dateSource: 'property' | 'filename' | 'file'
  words: number
  /** names read from an Attendees/Participants property */
  attendees: string[]
  /** set when the file cannot be imported as-is */
  skip?: 'empty' | 'duplicate'
}

export interface BulkScan {
  /** folder that was scanned (the extracted copy, for an archive) */
  root: string
  /** the archive or folder the user actually picked */
  sourceLabel: string
  candidates: BulkCandidate[]
}

/** what the user chose to import, after reviewing the scan */
export interface BulkSelection {
  path: string
  title: string
  dateIso: string
  attendees: string[]
}

export interface BulkProgress {
  phase: 'creating' | 'summarizing' | 'done' | 'cancelled'
  done: number
  total: number
  /** title of the meeting currently being worked on */
  current: string
  /** ids of meetings created so far */
  imported: string[]
  failed: { title: string; error: string }[]
}

export type WhisperModel = 'base.en' | 'small.en' | 'medium.en' | 'small.en-tdrz'

export type AppTheme = 'studio' | 'rowan' | 'slate' | 'paper' | 'notion' | 'ios'

export interface AppSettings {
  whisperModel: WhisperModel
  /** which AI service powers summaries, Ask, and speaker identification */
  aiProvider: 'claude' | 'openai'
  /** a Claude family; requests run on its newest model (shared/claudeModels.ts) */
  claudeModel: ClaudeFamily
  openaiModel: string
  autoSummarize: boolean
  /** sort new mail into priority / normal / low as it arrives, with a handoff */
  mailAssistant: boolean
  hasApiKey: boolean
  hasOpenaiKey: boolean
  /** the active provider has a key saved (AI features work) */
  aiReady: boolean
  /** a calendar feed URL is connected */
  hasCalendar: boolean
  /** a ClickUp personal API token is connected */
  hasClickup: boolean
  /** notify when a calendared meeting starts and nothing is recording */
  recordNudge: boolean
  /** offer to record when another app (Webex, Teams…) starts using the mic */
  callDetect: boolean
  /** apps whose mic use never counts as a call, matched by name */
  micIgnoreApps: string[]
  /** stop a recording by itself once the room has gone quiet */
  autoEndSilence: boolean
  /** minutes of silence before the automatic stop */
  autoEndSilenceMinutes: number
  /** stop a recording by itself once its calendar event is well over */
  autoEndOverrun: boolean
  /** minutes past the scheduled end before the automatic stop */
  autoEndOverrunMinutes: number
  /** stop a virtual-meeting recording once the call app lets go of the mic */
  autoEndCallEnded: boolean
  theme: AppTheme
  /** names, acronyms, and jargon fed to transcription and summaries */
  vocabulary: string
  /** add the calendar invite's names and unusual title words to a meeting's hints */
  vocabFromCalendar: boolean
  /** tell voices apart and recognize remembered ones after each recording */
  voiceId: boolean
  /** standing instructions added to every summary ("always list budget figures") */
  summaryInstructions: string
  /** tag name (lowercased) -> index into TAG_COLORS, assigned as tags are first used */
  tagColors: Record<string, number>
  /** closing the window hides to the tray instead of quitting */
  closeToTray: boolean
  /** start (in the tray) when Windows starts */
  launchAtLogin: boolean
  /** global Ctrl+Alt+R opens the Record page from anywhere */
  recordHotkey: boolean
  /** nudge the mouse periodically so Windows/Teams never mark you idle */
  keepAwake: boolean
  /** limit keep-awake to a daily window (with a break) instead of always-on */
  keepAwakeScheduled: boolean
  /** HH:MM local times bounding the keep-awake window and its break */
  keepAwakeStart: string
  keepAwakeEnd: string
  keepAwakeBreakStart: string
  keepAwakeBreakEnd: string
  /** folder for weekly automatic backups; null = off */
  backupFolder: string | null
  /** skip audio files in backups (much smaller archives) */
  backupSkipAudio: boolean
  /** team directory: names offered when assigning action items */
  people: string[]
  /** the user's own name, so transcripts saying "Tyler" resolve to Me */
  yourName: string
  /** identity merges: normalized raw name -> canonical display name */
  personAliases: Record<string, string>
  /** OneDrive-synced folder the mail bridge reads; null = not set up */
  mailFolder: string | null
  /** signature appended to every reply draft, as sanitized inline HTML */
  mailSignatureHtml: string
  /** HH:MM local bounds of the workday; they time the three daily briefs */
  workdayStart: string
  workdayEnd: string
  /**
   * calendar events whose title contains one of these (case-insensitive) are
   * hidden everywhere: Today, the month calendar, briefs, recaps, nudges,
   * and meeting auto-titling
   */
  calendarIgnores: string[]
  /** the same signature as plain text, derived from the HTML */
  mailSignatureText: string
  /** sidebar tabs the user switched off (see shared/tabs.ts) */
  hiddenTabs: NavTab[]
  /** your own names for the Tickets reports; one left out keeps its default */
  reportNames: Partial<Record<ReportKey, string>>
}

/** the reports in the Tickets rail */
export type ReportKey = 'service' | 'status' | 'agenda' | 'recap'

/** sidebar tabs that can be hidden; Today and Settings always show */
export type NavTab =
  | 'library'
  | 'actions'
  | 'people'
  | 'projects'
  | 'planner'
  | 'mail'
  | 'tickets'
  | 'dashboards'
  | 'links'
  | 'brand'
  | 'toolbox'

/** one message, as filed by the Power Automate bridge (see docs/OUTLOOK.md) */
export interface MailMessage {
  id: string
  subject: string
  /** Exchange tagged the subject [EXTERNAL]; stripped from `subject` */
  external: boolean
  /** sent by a machine: bulk headers, or a no-reply address */
  automated: boolean
  /** sender address */
  from: string
  /** sender display name: the directory, then the From header, else null */
  fromName: string | null
  to: string[]
  cc: string[]
  receivedAt: string
  /** short snippet for the list */
  preview: string
  /** the body, flattened to plain text */
  body: string
  isRead: boolean
  hasAttachments: boolean
  importance: string | null
  /** groups a thread together */
  conversationId: string | null
  /** opens the message in Outlook on the web (built from the id if need be) */
  webLink: string | null
  /** the file on disk this was read from */
  file: string
}

/**
 * Rowan's own read on the inbox. It can't write back to Exchange, so
 * "handled" lives here: message id -> when it was marked.
 */
export interface MailTriage {
  handled: Record<string, string>
  /** message id -> when it was starred; local only, Outlook never sees it */
  starred: Record<string, string>
  /**
   * Rowan's own read state, layered over Outlook's one-way flag: true once a
   * message was opened here, false when explicitly marked unread again.
   */
  read: Record<string, boolean>
}

/** how much a message needs you, as the mail assistant sorted it */
export type MailLevel = 'priority' | 'normal' | 'low'

export interface MailSort {
  level: MailLevel
  /** one line: what it is and what it wants from you; '' when unknown */
  gist: string
  needs: 'reply' | 'action' | 'read' | 'none'
  /** you set the level yourself; the assistant never changes it again */
  mine?: boolean
}

export interface MailAssistState {
  /** switched on in Settings, AI connected, and a mail folder chosen */
  enabled: boolean
  /** message id -> how it was sorted */
  sorts: Record<string, MailSort>
  /** messages still being sorted in this pass */
  pending: number
  /** why the last pass stopped early (no key, offline); clears on success */
  error?: string
  /** ISO: when you last said you were caught up; null = never */
  caughtUpAt: string | null
  /** ISO: the handoff covers mail after this (caught up, or the last day) */
  handoffSince: string
}

/** "while you were away": the lead the assistant wrote for the handoff */
export interface MailHandoff {
  /** ISO start of the window the handoff covers */
  since: string
  /** 1-3 sentences; '' when it could not be written */
  lead: string
  error?: string
}

export interface MailStatus {
  /** the folder exists and is readable */
  connected: boolean
  folder: string | null
  count: number
  newestAt: string | null
  error?: string
}

/** a reply drafted in Rowan, on its way to becoming an Outlook draft */
export interface MailDraftInput {
  /** the message being replied to */
  messageId: string
  body: string
}

/** a fresh message (not a reply), e.g. a meeting follow-up */
export interface MailNewDraftInput {
  /** recipient addresses */
  to: string[]
  subject: string
  body: string
}

/** what the model needs to write a fresh message from the compose card */
export interface MailComposeDraftInput {
  to: string[]
  subject: string
  /** what the message should say, in the user's words */
  instruction: string
}

/** a draft Rowan filed to the outbound folder, waiting for or already picked up by the flow */
export interface MailFiledDraft {
  id: string
  kind: 'reply' | 'new'
  to: string
  subject: string
  body: string
  queuedAt: string
}

/** meeting participants resolved to addresses via the people directory */
export interface MailRecipients {
  matched: { name: string; email: string }[]
  /** names with no email on file */
  unmatched: string[]
}

export interface MailDraftResult {
  ok: boolean
  body?: string
  error?: string
}

/** one of today's messages, as the recap sees it */
export interface RecapMail {
  id: string
  subject: string
  /** display name where known, else the address */
  from: string
  receivedAt: string
  external: boolean
  automated: boolean
  /** someone asked you something and has not had an answer */
  needsReply: boolean
}

/** which of the day's briefs this is */
export type BriefSlot = 'morning' | 'midday' | 'close'

/**
 * One of the day's briefs, assembled from the calendar, the mail bridge, the
 * library, and ClickUp. Morning covers yesterday, overnight, and the day
 * ahead; midday covers what changed since the morning; close wraps the day
 * and looks at tomorrow.
 */
export interface DailyRecap {
  slot: BriefSlot
  /** e.g. "Morning brief" */
  slotLabel: string
  /** tomorrow's calendar, for the end-of-day brief; empty otherwise */
  tomorrowEvents: { title: string; start: string; allDay: boolean }[]
  /** ISO date */
  date: string
  /** e.g. "Wednesday, August 19" */
  dateLabel: string
  events: {
    title: string
    start: string
    end: string
    allDay: boolean
    attendees: string[]
  }[]
  mail: RecapMail[]
  /** open action items owned by Me, most urgent first */
  myOpen: ActionRollupItem[]
  clickupDue: { name: string; dueDate: string; listName: string; url: string }[]
  /** meetings recorded since yesterday */
  recentMeetings: { id: string; title: string; createdAt: string; tldr: string | null }[]
  /** the written brief, once generated (cached per date) */
  narrative: string | null
}

export interface EngineStatus {
  binaryReady: boolean
  modelReady: boolean
  /** which model file is present, if any */
  models: WhisperModel[]
}

export interface EngineProgress {
  phase: 'binary' | 'model'
  /** 0-100, or -1 for indeterminate */
  percent: number
  detail: string
  done?: boolean
  error?: string
}

/** one calendar month of local Claude API cost tracking */
export interface MonthUsage {
  /** estimated cost in USD, computed from token counts at list prices */
  costUsd: number
  calls: number
  inputTokens: number
  outputTokens: number
}

export interface UsageSummary {
  thisMonth: MonthUsage
  lastMonth: MonthUsage | null
}

// ---- Sync -------------------------------------------------------------------

export type SyncState = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'attention'

export interface SyncStatus {
  /** a hub is configured for this build (built in, or entered by hand) */
  available: boolean
  /** the hub was entered by hand rather than built in */
  customHub: boolean
  hubUrl: string | null
  signedIn: boolean
  email: string | null
  state: SyncState
  /** progress while syncing, the problem when offline or in error */
  message: string | null
  lastSyncAt: string | null
  /** local deletions held back until confirmed (see Settings → Sync) */
  heldDeletes: number
  /** recordings and attachments over the hub's 50 MB file limit, kept on this PC only */
  tooLarge: number
  /** days of recordings kept in the hub; 0 keeps none */
  audioDays: number
  /** this person's share of the hub, when known */
  usage: { docBytes: number; fileBytes: number } | null
  /** this person approves new accounts on the hub (Settings → Sync → Who can join) */
  admin: boolean
}

/** sent to the window after a sync pass changed data on this PC */
export interface SyncChangeEvent {
  areas: string[]
  meetings: string[]
  removedMeetings: string[]
}
