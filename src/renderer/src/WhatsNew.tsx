import { useEffect, useState } from 'react'
import { Overlay } from './ui'

/**
 * release notes per version, newest first. The update popup shows every
 * version since the one last seen, and Settings → About opens the full
 * history. scripts/whatsnew-notes.js reads this map for the GitHub release.
 */
const NOTES: Record<string, string[]> = {
  '0.52.0': [
    'Pick up a recording that stopped too soon. If the PC died mid-meeting or the recording ended on its own by mistake, open the meeting and click Resume recording (or answer Still in the meeting? when Rowan asks). The new part joins the same meeting: the timer carries on, its transcript is added where the first part ended, the summary is rewritten, and Identify voices runs on the new part by itself.',
    'A fresh coat across the app. Text is easier to read in every theme, overdue dates are always red, and the sidebar keeps Settings and New recording on screen in the default window size. The Planner board fits without scrolling sideways, menus work with the arrow keys and Escape, and the weekly digest closes with Escape.',
    'Due dates like “next month” no longer land on next Monday; they mean the last day of next month.',
    'Rowan on your iPhone is easier to read too, especially in the light themes. Ticket flags match the PC, callers read first name first, Planner dates read like Due Sat, and small links are easier to tap.'
  ],
  '0.51.0': [
    'Copy for Google Docs sits beside Copy for Outlook in the status update, and on a past issue you’re viewing. Pasted into a Google Doc, the white text on the dark bands now shows instead of hiding behind a white highlight. Copy for Outlook is unchanged.'
  ],
  '0.50.0': [
    'Change any word in the status update. The new Wording panel lists every fixed piece of the email (the team name, the title, section and count names, table headings, buttons, the request box, the past updates line and the footer), with Reset to go back to the default. Most can also be clicked and typed over right in the email preview.',
    'The status update’s lists now run A to Z by name, with the areas mixed together; each item’s area still shows under its name. The name column reads just Dashboard.'
  ],
  '0.49.0': [
    'Copy the status update as a picture: Copy image and Save image… sit at the top of the email preview, and beside Copy this issue when you view a past issue. It’s the whole email in one sharp image, for a document like your Google Doc of past editions, where pasted email falls apart.'
  ],
  '0.48.0': [
    'Live transcription is about twice as fast and a little more accurate. It should now keep pace with your meeting instead of falling minutes behind, so the transcript is ready moments after you stop recording rather than 10–15 minutes later, and words show up sooner while you record.',
    'Silence is skipped, so quiet stretches no longer turn into made-up lines like “Thanks for watching.” This uses a small speech-detection file (under 1 MB) that downloads on your first recording.',
    'With the Small + speaker turns model, live recordings now keep the speaker-change marks, so the me/them labels follow whole turns.'
  ],
  '0.47.0': [
    'Rowan on your iPhone has the Tickets reports: open Tickets and tap Reports. The service report’s snapshot (last week, last month, month to date or 12 months), this month’s status update, the agenda summary and the monthly recap are all there, with the same numbers as on your PC. Copy as text copies the agenda or the recap; editing and updating stay on the PC.',
    'The status update’s line under the intro now ends “on our upcoming project list.” If you hadn’t changed that line, it updates on its own.'
  ],
  '0.46.0': [
    'The status update has its new format. The title reads Dashboard Status Update, each item’s area sits under its name instead of in a bar, and Updates and Enhancements get Open dashboard links like New Dashboards. In Progress shows just each name and status, and On Hold is its own section with a few words on why. A line under the intro says what the update covers, and the bottom links to past monthly updates once you add the link under Email details.',
    'Trimming the In Progress statuses is quicker: Remove… on a status that items use moves them to the status you pick.',
    'The status update’s white and gold text stays readable when Outlook pastes with Merge formatting, and the copy message says where to make Keep source formatting Outlook’s default.',
    'Add a dashboard takes Tableau’s embed code as well as a link: paste the code from Share and Rowan pulls out the dashboard’s address and names it after the view.'
  ],
  '0.45.0': [
    'Action items is now your list, and only what you put on it. Every meeting’s summary still keeps all of its action items, each with an Add to my list button, and the Action items page offers the last week’s items to add. Add your own or ones you’re waiting on from someone else; Remove takes one off again, and it stays in its meeting. Your list starts empty, so add back what you want to follow.',
    'Today, the morning brief, the weekly digest, People pages and the Claude app connection count only the items on your list.',
    'Recordings made on your PC now play in Rowan on your iPhone.',
    'Creating a sync account is clearer: Settings → Sync asks whether you have an account or want to create one, and if the hub sends a confirmation email, Rowan tells you to check for it instead of showing an error.'
  ],
  '0.44.0': [
    'Make your own sync account. Once the person who runs your Rowan hub approves your email, open Settings → Sync, choose create an account, and pick your own password. You can do the same from the sign-in screen of Rowan on your iPhone.',
    'Hub administrators approve people from Settings → Sync → Who can join: enter an email, click Approve, and the instructions to send them are copied for you. The list shows who has joined, and Withdraw takes back an approval that hasn’t been used.',
    'Rowan on your iPhone now has every section: People, Tickets, Links, Dashboards, Toolbox and Brand sit under More, and the phone hides the same sections you hid here. It fits every iPhone screen, and when there’s room (an unfolded phone, an iPad, landscape) it switches to a sidebar with the list beside what you opened. Change your password there under More.'
  ],
  '0.43.0': [
    'Sync keeps your library the same on every PC you use. Sign in under Settings → Sync and your meetings, action items, Planner, tickets, people, links, toolbox and personal settings stay in step through your own private hub, which only your account can read. Everything still lives on this PC and works offline, and edits made on two PCs are merged rather than overwriting each other. Recordings from the last 7 days ride along too (change that in Settings → Sync); older ones stay on the PC that made them.',
    'Rowan on your iPhone. Open tylerjkells.github.io/rowan-aio in Safari, sign in with your sync account, and add it to your Home Screen. It has a Today view, your meetings with their summaries, notes and transcripts, your open action items and the Planner, and what you change there reaches your PCs within a minute. The link is in Settings → Sync.',
    'Record in-person meetings on the phone: set it down with Rowan open and tap Record. When you stop, one of your PCs picks up the recording, transcribes and summarizes it like any other, and the finished meeting shows up on the phone too. Recorded in Voice Memos with the phone locked? Save it to Files and choose it under Record.',
    'Sync guards against accidents. If many things disappear from one PC at once, sync holds those deletions until you confirm them in Settings → Sync, and anything deleted on another device is kept on this PC for 30 days before it goes.'
  ],
  '0.42.0': [
    'A Planner for the work that isn’t in ClickUp or a ticket: the dashboard someone asked for in passing, a one-off data pull. It’s in the sidebar under ClickUp. Sort items into Now, Next, Waiting and Later on a board (drag to move them, drop on Done when finished) or see them as a list. Each one keeps who asked, a due date, a checklist of steps, notes, links and a running log of updates, and projects group related work.',
    'Planner work shows up where you need it. Today lists what’s in Now and anything due, an email becomes a Planner item with Add to Planner, and Ask and Claude Desktop can see it. When something becomes official, Send to ClickUp hands it over with its notes and steps.',
    'The status update suggests your Planner work: what you finished this month for Completed, what’s in Now or Waiting for In Progress, and what was newly asked for under New Requests. Nothing goes in until you click Add, which opens the item so you can write its line; × stops suggesting it.'
  ],
  '0.41.0': [
    'Always the newest Claude. Pick Haiku, Sonnet or Opus in Settings and Rowan runs on the newest of that family: it checks with Anthropic once a day and moves to a new release on its own. Today that’s Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5, and a model you picked before moves up to the newest of its family. The Regenerate menu offers the same three.',
    'AI cost estimates in Settings now use each model’s own price. Claude Haiku 5.5 costs about a tenth of what Haiku 4.5 did, so each summary adds far less than before.'
  ],
  '0.40.0': [
    'Edit the status update right in the email. Click any name or note in the preview, the month, the intro or the spotlight, and type; the editor keeps up as you go. Enter finishes a one-line field and Escape puts it back.',
    'A tidier status update editor. Completed, In Progress and New Requests fold away (and stay folded), each item is its own card edged in its status color, and area, section, requested by, target, moving and deleting sit behind the ⋯ on each card. The settings are a row of pills, the check list shows three at a time, and the count tiles jump to their section.',
    'Name the reports your way. Point at a report in the Tickets rail and click the pencil; the new name shows in the report itself too.',
    'The service report snapshot now breaks the period down just like the full report: last week by day, a month by week, the year by month.',
    'Tableau dashboards show just the dashboard, without Tableau’s menus around it, and keep its toolbar for downloads. Full site brings Tableau’s pages back for that dashboard when you need them.',
    'Ask knows your tickets. It can answer from your ServiceNow tickets, the team’s queue and numbers, and the status update, as of your last update. So can Claude Desktop through the Claude app connection.',
    'Meetings know who was invited again. Outlook’s calendar link stopped listing invitees, so Rowan now reads them from the invitation email your mail flow files: participants fill in when a recording ends, the live transcript spells their names, and From calendar invite works.'
  ],
  '0.39.0': [
    'The RO Ops monthly status update is now in Tickets, under Reports: Status update. List what was completed (with new dashboards and their links), what\'s in progress with its status, and the new requests, grouped by area, with an optional spotlight and picture. The email shows beside the editor exactly as it will paste, a check lists anything to fix before sending, and Copy for Outlook copies it ready to paste. Start next month saves the month under Past issues and clears the completed items. Already using the RO Ops Status Builder? Import from a file brings its items over.',
    'The Tickets rail groups its reports under one Reports heading: Service report, Status update, Agenda summary and Monthly recap. Agenda summary and Monthly recap moved up from the bottom of the rail.'
  ],
  '0.38.0': [
    'Meetings finish sooner with voice recognition on. Telling voices apart now starts as soon as you stop recording, alongside the rest of the transcription, instead of waiting for it. Its progress bar moves the whole time instead of sitting at 0% until it finishes.',
    'People has Update from ODS in place of Import CSV. It gives you the directory query to copy (built in, for Rowan Online and Vijay\'s team) and the steps to run it in ODS and export a CSV. A query saved in Toolbox → SQL can be picked instead, or a new one pasted once and kept.',
    'An import only adds people who aren\'t in People yet; everyone already there stays as they are. People are matched by email, then name, then the same person under another first name ("Mike" for Michael), and the preview lists those matches. An option fills in blank details for people already there without changing anything filled in. Phone numbers come in as 856-256-5083 and all-caps titles become readable.'
  ],
  '0.37.0': [
    'A meeting snapshot of the service report. Switch the report to Snapshot for one page-sized summary of the period, light and ready for a document: a sentence on what came in and what got resolved, the four key numbers, the last 8 weeks (or 6 months) of opened vs resolved, the open queue up to today, and who resolved what. Copy image puts it on the clipboard so you can paste it straight into your meeting notes; Save image keeps a PNG.',
    'Clicking a meeting reminder joins and records even after it has slid into the notification center, and a reminder can no longer open a blank Electron window instead of Rowan.'
  ],
  '0.36.0': [
    'Rowan notices calls. When Teams, Webex, Zoom or a browser starts using your microphone and nothing is recording, a notification offers to record it. Once the call app lets go of the mic, the recording stops by itself after the usual 30-second warning. Both are in Settings → Call detection and Auto-end recordings, along with a list of apps to ignore.',
    'Join & record. The meeting reminder now arrives a minute before the start; clicking it opens the call link and starts recording in one go. The Today page has a Join & record button for the meeting that is on now or about to start, and the tray icon shows a red dot while recording, your next meeting when you hover over it, and today\'s remaining meetings in its menu.',
    'While recording: give the recording a name, see how much time is left in the calendar slot, and every line of your notes is stamped with the recording time. On the meeting page, click a stamp to play from that moment.',
    'Better spelling of names. The names of the people invited and any unusual words in the meeting title are added to the vocabulary for that meeting, so transcripts get them right more often. The vocabulary in Settings is now an add/remove list.',
    'Tag meetings, with a color for each tag, and filter the Library by tag. Summaries can be edited in place: the TL;DR, decisions, open questions, sections and action items. Regenerate → With instructions… reruns a summary with a one-off ask ("focus on the budget"), and Summary instructions in Settings applies to every summary.',
    'Voice recognition (optional, in Settings → Voice recognition). Rowan tells the voices in a recording apart, and once you rename "Speaker 1" to a person it remembers their voice and names them in later meetings on its own. On calls, your own voice comes from your microphone. It runs entirely on this computer and downloads its engine (about 55 MB) the first time you turn it on. Older meetings get an Identify voices button.',
    'Copy link on a meeting gives a link that opens Rowan straight to it. Claude can now search your meetings by date and tag, and links back to the exact moment in a transcript.',
    'Summaries cost a little less to make: the fact-checking pass reuses the transcript the first pass already sent instead of paying for it twice. The quality is unchanged.'
  ],
  '0.35.0': [
    'Dashboards has a sidebar in place of the row of tabs, so it stays tidy as you add more. Put dashboards in folders (there is a new Folder field under Edit), star the ones you use most to pin them to the top, and fold away folders you don\'t need. Press Ctrl+K, even while you\'re in a dashboard, to jump to one by name. The « button hides the sidebar so the dashboard gets the full width. The last five dashboards you opened stay loaded; older ones reload when you go back to them.',
    'The ClickUp board puts its columns in working order when it shows tasks from more than one list: To Do, then In Progress, then anything in review, then On Hold, then Done. It used to follow whichever status showed up first. A single list still uses its own ClickUp order, and grouping the list by status follows the same order instead of A to Z.'
  ],
  '0.34.0': [
    'Start the next recording while the last one is still finishing. Stop and transcribe now saves the audio and opens the meeting right away, and the transcript and summary finish in the background with a progress bar, so a slow transcription no longer holds up your next meeting.',
    'A Dashboards tab. Add a dashboard\'s address, or pick one from Links, and it opens right inside Rowan, including Power BI, Tableau and Grafana pages that refuse to be embedded anywhere else. Sign in once and it remembers you. Dashboards stay loaded when you switch tabs, with Back, Reload, Home and Open in browser above them.',
    'Tickets has a Latest import view: just the open tickets your last update brought in, and the banner after an update links straight to them. Untriaged is still every open ticket without a plan, old or new. The view starts filling with your next update.',
    'Mail has an assistant. As new mail arrives it is sorted into Priority, Normal or Low with a one-line note on what it wants from you, and Priority and Low priority folders sit under Inbox. Change a message\'s level in the conversation and it learns that sender. With nothing open, the reading pane is your handoff: a few sentences on what came in, then what needs you, what is worth a look, and one click to mark the low-priority mail handled. It reads the start of each new email using your AI key (cents a day on Haiku), and Settings → Mail has a switch to turn it off.'
  ],
  '0.33.0': [
    'Agenda summary, in the Tickets rail: your open tickets summed up for a meeting agenda, grouped by request type, plan, status or requester, with the tickets named and your next steps under them. Edit the wording, then Copy for Google Sheets to paste it all into one cell, or Copy as a list for email and Docs. Update your tickets once so request types fill in.',
    'Tickets have a Topic. Give related tickets the same one (say, RO KPI Dashboard) and they share a line in the agenda summary. The field suggests topics you have already used, and each topic shows as a tag in the ticket list.',
    'Never miss release notes. If you skip a few updates, this popup now lists every version since the one you last saw, and Settings → About → Version history shows every version\'s notes.'
  ],
  '0.32.0': [
    'Click to filter the service report. Click any bar, or a name in the new Team members table, and every number, chart and list on the page narrows to it. Filters stack, show above the numbers with an × to remove each, and stay on in Present.',
    'Service report times now run to when a ticket was resolved, not closed. ServiceNow closes tickets three days after they are resolved, which was adding three days to every ticket. Click Update once to bring in the new details.',
    'More in the service report: median time to first reply, the open queue over time, each team member\'s resolved and open tickets, how tickets ended (including when the requester never replied), resolve times by request type, and a Needs attention list of open tickets that are unassigned, quiet for two weeks, still waiting on a reply, or chased by the requester.',
    'The ClickUp board shows every subtask the same way: its own card with the parent named quietly under the title. Point at that line, or at a parent\'s subtask count, to light up the whole family. A new Subtasks setting on the board can fold subtasks inside their parent\'s card instead.',
    'Lists in ClickUp have Everyone and Just me, for both the list and the board.',
    'Mail\'s Starred folder shows every starred conversation again, including ones already marked handled. It used to count them but show nothing.'
  ],
  '0.31.1': [
    'ClickUp loads faster. Your tasks and the workspace list no longer wait on each other or on the connection check, spaces load side by side, and the Activity changelog is worked out after your tasks are already on screen.',
    'Subtasks are easier to tell apart from the task they belong to. When a subtask and its parent are in the same column or group, the subtask sits right under the parent, indented; elsewhere it says "Subtask of" and the parent\'s name. Parents show how many subtasks they have, and the task panel links both ways.',
    'Clicking a list in the workspace shows every open task in it. Lists used to come from a capped download of the whole workspace and could be missing tasks; now each list is fetched on its own. The notice about a partial load only appears on Everyone and Unassigned, and says what it means.'
  ],
  '0.31.0': [
    'Tickets has a team view. Service report, in the Tickets rail, shows the whole RO Operations group for last week, last month, month to date or the last 12 months: tickets opened and closed, median time to close, how many closed within 14 days and what is open now, each against the period before, plus opened vs closed over time, who closed what, top requesters, request types, the open queue by age and status, and every ticket closed in the period. Present takes it full screen for a meeting. My tickets is still where the tab opens.',
    'The team view has its own Update button with the group\'s ServiceNow link, and each update adds to the history already stored, so trends build up over time.',
    'Both ServiceNow update popups now start by asking you to sign in to ServiceNow the usual way, since the ticket list link only works once you are already signed in.'
  ],
  '0.30.1': [
    'Every ClickUp task shows which project it belongs to. Board cards lead with the project, list rows show it under the task name, and the task panel has a Project line, each with a colored dot so projects are easy to tell apart at a glance. Board cards used to lose it when Group was set to List.',
    'The Done and ClickUp buttons at the top of a task panel no longer wrap onto two lines.'
  ],
  '0.30.0': [
    'A Tickets tab for your ServiceNow incidents. Click Update tickets, open your list in ServiceNow from the link it gives you, press Ctrl+A then Ctrl+C there, and choose Apply from clipboard. Sort tickets into Now, Next, Later and Waiting, keep a next step and private notes on each, and let the flags tell you which ones you have not answered yet, where someone replied after you, what changed since you last looked, and what has gone quiet for a month. Click a ticket for its whole comment history with the email clutter stripped out. Nothing is ever written back to ServiceNow.',
    'Copy link on a ticket puts its number on the clipboard as a link, so it pastes into Outlook, Teams or Webex as the ticket number and opens the ticket when clicked. Monthly recap lists everything you closed in a month, grouped by requester if you like, ready to paste into an email.',
    'Choose your tabs. Settings → Tabs has a switch for every tab in the sidebar except Today and Settings, so the tools you have not set up, like Mail or ClickUp, stay out of the way. Hiding a tab keeps everything in it; switch it back on anytime.',
    'The ClickUp board ends in a Done column. Drag a card onto it and the same closing-note prompt as ✓ Done opens; confirm and the task is completed in ClickUp with your note on it, or cancel and the card stays put.'
  ],
  '0.29.1': [
    'The ClickUp workspace tree folds properly now: the arrow on a space collapses it, and folders got their own arrows so a big space can be tidied down to the lists you use. What you fold stays folded.',
    'An All / Mine switch above the tree shows every list in the workspace or only the lists that hold a task assigned to you, so the rail stops listing things that are not yours.'
  ],
  '0.29.0': [
    'ClickUp is a real task client now. A rail on the left holds your views (My tasks, Today, Overdue, Unassigned, Everyone, Done, Activity) and the workspace tree of spaces, folders, and lists with counts; the middle is a proper table with sortable columns and a Group control (due date, list, status, assignee, priority); and clicking a task slides in a detail panel on the right with the title editable in place, its properties, the description, and the comment thread.',
    'Edit a task where it sits. Click the status pill, the assignee avatar, the due date, or the priority flag on any row for a small picker that writes straight to ClickUp. The due picker has Today, Tomorrow, Next Monday, and In a week; the assignee picker searches your workspace and has Me and Unassign.',
    'A Board layout lays the current view out by status and lets you drag a card between columns to move it. A “+ Add task” row at the foot of a group adds a task by name and Enter. Done shows what you finished in the last month, grouped by the day it closed.',
    'Keyboard, the same shape as Mail: j and k move, x marks done, s status, d due, a assign, p priority, c jumps to the comment box, n new task, o opens it in ClickUp, / searches, Esc closes.'
  ],
  '0.28.0': [
    'Mail is a real mail client now, laid out the way Gmail is. A folder rail on the left (Inbox, Starred, Handled, Automated, Drafts) with a Compose button, a tight conversation list in the middle, and a reading pane on the right, so a thread opens beside the list instead of pushing it down. Messages in a thread read oldest to newest with the earlier ones folded to a line, and hovering a row reveals handled and read/unread buttons where the date sits.',
    'Reply without leaving the thread. The reply box opens at the foot of the conversation, with the “how should this be answered?” brief and the Draft it button inside it; the draft is written with what Rowan knows about the sender and files to Outlook drafts as before. Compose opens a card in the corner of the window: name people from your directory or type addresses, brief Rowan on what it should say, and it drafts the message with its context on each recipient.',
    'Star a conversation to keep it close. Stars live in Rowan only; Outlook never sees them. Drafts lists what you have filed that the flow has not yet turned into an Outlook draft, so you can see it went.',
    'Keyboard shortcuts, the Gmail set: j and k move through the list, e marks handled, s stars, u marks unread, r replies, c composes, / jumps to search, Esc closes. The empty reading pane shows the cheat sheet.'
  ],
  '0.27.0': [
    'Send a meeting’s follow-up email straight to Outlook. With mail set up, the Follow-up email panel gains a To field and a Send to Outlook button. The recipients are filled from the meeting’s participants using the emails on their People pages — anyone without one on file is pointed out so you can add it — and the draft lands in Outlook within about a minute for you to review and send.'
  ],
  '0.26.0': [
    'The morning brief became three. Set your work hours in Settings → Workday, and Today writes a morning brief when your day starts, a midday check-in at noon covering what changed — meetings held, new asks with your name on them, mail that wants an answer, what the afternoon holds — and an end-of-day wrap half an hour before you finish: where the day landed, what follows you to tomorrow, and tomorrow\u2019s first meetings. Each brief replaces the one before it; anything still relevant carries forward on its own.'
  ],
  '0.25.2': [
    'Check for updates yourself: Settings → About has the button. It tells you whether you are current, and when a new version is found it downloads and a Restart to update button appears there and in the sidebar — no more quitting and relaunching to pick one up.',
    'Today no longer lists your stale action items — anything from a meeting over two weeks old with nothing due. They wait in the Action items page’s Stale section, and the “All open items” link on Today says how many are there to review.'
  ],
  '0.25.1': [
    'Hide calendar events you don’t want treated as meetings — planning blocks, lunch, focus time. Hover an event on Today and click Hide, or manage the list under Settings → Calendar (matches any event whose title contains your text). Hidden events vanish from Today, the month calendar, briefs, recaps, and the record nudge, and recordings stop taking their names.'
  ],
  '0.25.0': [
    'Action items got a rethink for when the list runs long. Dated items lead, grouped into Overdue, Today, This week, and Later; everything without a date sits under its meeting, where it makes sense. Items from meetings over two weeks old with no live date fold into a Stale section you can review or dismiss in one go. Every item can now be dismissed (it was never really a task) or snoozed until a day you pick, both kept apart from Done so the done list stays honest. Select several and act on them together, search the list, push any item to ClickUp from here, and the long row of person chips folds the quieter names into a picker.',
    'Dismissed and snoozed items drop out everywhere at once: Today, the morning brief, the weekly digest, the recap, series pages, and People pages all share one idea of what is open.',
    'Mark mail handled in bulk. Tick several rows for a bulk Mark handled, or clear a whole day with Mark all handled on its heading. Handled now covers the whole thread, so an older reply cannot pop back up on its own.',
    'Opening a message marks it read in Rowan, so bold rows and the unread count settle as you go through the inbox. Mark unread reverses it. Outlook is never changed either way.'
  ],
  '0.24.0': [
    'The Projects tab is now called ClickUp, since that is all it ever was.',
    'Tasks pushed to ClickUp can carry a Requestor. When the list you pick has a Requestor dropdown (the Data Governance lists do), the Send to ClickUp dialog shows it and remembers your last choice. Rows on the ClickUp page show the requestor as a chip.',
    'The ClickUp page grew up: search across every open task, an Activity button with a badge for what changed since you last looked, a quiet refresh every five minutes, and recent comments right in the expanded row. You can now change priority, hand a task to someone else, and rename it without leaving the app. Subtasks name their parent, only high and urgent priorities get a flag, and the Everyone view loads in half the time.',
    'Mail reads like an inbox now. Messages group into threads with a count, newsletters and no-reply senders are muted and tucked behind an Automated toggle, and a Mark handled tick hides a message from the list without touching Outlook. Links in a message are clickable, quoted history folds away behind Show earlier messages, senders in your directory link to their People page, search covers the body, and the header warns when nothing has arrived in a day, which usually means the Power Automate flow has stopped.',
    'A recording with no speech no longer produces a transcript of nothing but [BLANK_AUDIO]. Silence markers are dropped, an empty result becomes a clear message about the likely cause (a muted mic or the wrong device), and the audio is kept so you can try again.',
    'Re-transcribe any meeting that still has its audio, from the transcript tools or the error banner. Handy after switching to a better speech model in Settings.',
    'The buttons on empty pages line up again.'
  ],
  '0.23.0': [
    'Reply drafts now land inside the conversation they answer. Until now a draft went to Outlook as a brand new message with RE: in the subject and nothing tying it to the original, so it sat apart from the thread. Rowan asks Outlook to build a real reply instead, which arrives already addressed, already in the thread, with the original quoted underneath. The drafts flow in Power Automate needs rebuilding for this — Settings → Mail → setup guide walks through the two actions that replace the old one.',
    'Your signature goes on every draft. Outlook only signs what you compose yourself, so drafts filed by Rowan used to arrive bare. Paste your signature once into Settings → Mail and it rides along on everything Rowan files. Copy it straight out of an Outlook message and the formatting comes with it.',
    'A Copy button on reply drafts, for when you would rather paste it somewhere yourself than send it to Outlook.',
    'Dialogs use the room they are given. Every popup in the app — replying, editing a query, editing a person — was pinned to the width of a small yes/no box no matter how much was in it. They now take three quarters of the window, so a SQL query is readable without scrolling sideways.'
  ],
  '0.22.2': [
    'Recordings really do play and skip around now. The 0.22.1 fix loaded a recording into memory so that seeking would be instant, but the app’s own security policy blocked it from doing that, so every meeting quietly fell back to the slow path the fix existed to replace — and that path cannot jump ahead in a long recording at all. It waits for the audio to arrive in order, which on a 55-minute meeting never finishes. Checked end to end this time, against a recording the size of a full hour.'
  ],
  '0.22.1': [
    'Meeting recordings actually play now. Audio that stopped a few seconds in was the app answering the player’s request for the end of the file with the beginning of it, so the player never learned how long the recording was.',
    'Skipping around a recording no longer stalls. The whole file is loaded up front instead of being re-fetched on every jump, so scrubbing lands where you dropped it — and dragging the seek bar now seeks once, when you let go, rather than on every pixel of the drag.'
  ],
  '0.22.0': [
    'Your Outlook inbox now lives in Rowan. Rowan University won’t let any app read mail without an administrator’s approval, so mail arrives a way that needs nobody’s permission: a Power Automate flow you own files each message into OneDrive, and Rowan reads it off your own disk. Settings → Mail has a full setup guide with every expression ready to copy.',
    'Draft a reply to any email with what Rowan knows behind it: who the sender is, what they still owe you, what you owe them, which meetings you shared. That is a draft no mail client can write. Add a steer (“push it to next week”) if you want one. Drafts land in Outlook for you to review, and Rowan never sends mail itself.',
    'Summarize any email in a few lines, for deciding whether it needs you at all.',
    'A morning brief on Today covering yesterday, overnight, and the day ahead. It pulls together your calendar, what arrived in the inbox, your open action items, and anything due in ClickUp, then writes itself once a day after 8am whether or not the app was closed overnight.',
    'Anything the app writes for you now follows house rules: no em dashes, no “delve” or “leverage”, no tidy summarizing sign-off. Drafts should read like you typed them.',
    'Create a ClickUp task straight from the Projects page with the New task button, instead of only from a meeting’s action items. Any email can become a task too.'
  ],
  '0.21.2': [
    'Tasks pushed to ClickUp no longer advertise the app: the description now reads “From meeting: …” with just the plain meeting title, so coworkers see where the task came from without any mention of Rowan AIO.'
  ],
  '0.21.1': [
    'Fixed “Streaming is required for operations that may take longer than 10 minutes” when summarizing with Claude — responses now stream under the hood, so long meetings summarize instead of erroring.',
    'Notifications are withdrawn when the app quits, so a leftover “Meeting started — record it?” toast can no longer open a broken window.'
  ],
  '0.21.0': [
    'Prep notes take attachments: “Attach files…” in the prep dialog adds screenshots (shown as thumbnails wherever the note appears — Today, the calendar tooltip, the Record screen) and any other files as chips that open in their own app.',
    'Silence no longer hallucinates: Whisper’s made-up lines on quiet audio — “Subs by www.zeoranger.co.uk”, “Thanks for watching”, stray “Uh.” — are recognized and dropped from live and final transcripts.'
  ],
  '0.20.1': [
    'Prep notes follow you into the meeting: when you open the Record page during (or just before) a calendar event, that event’s “before the meeting” note is displayed right there — before you hit record and while recording.'
  ],
  '0.20.0': [
    'Plan ahead for meetings: click any upcoming event on the Library calendar (or the “+ Prep” chip on Today’s schedule) to jot “before the meeting” notes — numbers to pull, questions to raise. The note shows under the event on Today with a gold dot on the calendar, stays private to you, and never touches the AI summary.',
    'Keep computer awake (Settings → System): an invisible one-pixel mouse nudge every minute or two stops Windows from locking and Teams from marking you Away. Optionally follow a daily schedule — active hours plus a break — so it switches itself off after work.',
    'Long-meeting summaries breathe again: the output budget grew by half, fixing “ran past the output limit” errors on hour-long recordings.',
    'Summaries with Sonnet or GPT-5.1 now skip the Haiku-era fact-check pass — premium models are accurate on their own, so important-meeting summaries cost roughly half the tokens. Haiku keeps the full double-check.',
    'The SQL query editor is properly resizable: drag its corner to make the window wider or taller, and the SQL box grows with it.'
  ],
  '0.19.3': [
    'Settings → Team directory now folds the roster behind a count — click “47 people” to expand it instead of scrolling a long list.',
    'The app window declares its own icon to Windows, so the taskbar shows the Rowan R even where the shortcut icon cache still remembers the old one.'
  ],
  '0.19.2': [
    'Action-item due chips no longer say the date twice: “August 24 · Aug 24” collapses to just “Aug 24”, while relative phrasings like “before Monday · Sep 9” keep both halves.'
  ],
  '0.19.1': [
    'The meeting header’s info line keeps its shape with a long participant list: items wrap between chips instead of squeezing each one into a two-line smear.'
  ],
  '0.19.0': [
    'Bulk-load your SQL library: Toolbox → SQL → “Upload .sql files” takes any number of .sql or .txt files at once — each becomes a saved query named after its file, and re-uploading a file with the same name updates that query in place.'
  ],
  '0.18.0': [
    'Rowan AIO has a real icon now — Rowan Brown badge, gold R — and it finally shows up in the Windows taskbar instead of the stock Electron logo (the old icon lacked the 256px frame Windows wants).',
    'The window titlebar follows your theme: pick Paper, Notion, or iOS and the frame goes light instead of staying dark.',
    'Set who was in a meeting: click the “with …” chip in a meeting’s header (or “+ participants” when empty) to add people with directory suggestions, remove them, or pull the list straight from the matching Outlook calendar invite. Participants help speaker identification and summaries get names right.',
    'The SQL query editor opens near-full-width with a taller editing area — no more squinting at 60-character lines.'
  ],
  '0.17.0': [
    'Toolbox gains a SQL tab: save the queries you reuse (name, notes, and the SQL itself), expand one to read it, and copy it with a click.',
    'Completing a ClickUp task now asks for a short closing note first — it posts to the task’s thread as a comment, then the task moves to done. “Done without comment” stays available for the rare exception.',
    'Change a task’s status right from Projects: expand a row and pick any status from its list — including Cancelled — not just complete.',
    'Status dots in Projects now say what they mean: the status name sits next to the colored dot.',
    'The calendar shows Monday through Friday only — no more empty weekend columns.'
  ],
  '0.16.1': [
    'Action items can be assigned to several people from the owner picker: type a comma and pick the next name — already-listed people are filtered out, and the result reads “Carol Primas-Young, Andrew Bunoza”.',
    'Person merges can no longer tangle: merging A into B after B had been merged into A used to corrupt the identity map (cards opening under the wrong name); merges now flatten cleanly, and a wrong-direction merge is fixed by simply merging back.',
    'The auto-updater and the About link now point at the renamed rowan-aio repository directly instead of relying on GitHub’s redirect.'
  ],
  '0.16.0': [
    'MeetingScribe is now Rowan AIO — one app for your work at Rowan, with meetings as one module among several. Your library, settings, and updates carry over untouched.',
    'People is a full org directory now: titles, contact info, and reporting lines; an Outlook-style org chart you click through; a one-time CSV import that loads the whole org; renames that keep meeting history; and search.',
    'Projects connects to ClickUp (Settings → ClickUp, personal API token): every open task assigned to you grouped by due date or by project, complete/re-date/comment without leaving the app, a Mine/Everyone view, and an Activity changelog of what changed since you last looked.',
    'Meeting action items gain a “→ ClickUp” button — pick a list and the item becomes a real ClickUp task with assignee and due date mapped, then shows “In ClickUp ↗” so nothing gets pushed twice.',
    'Links: your org link hub, grouped by collapsible category, with pins that also appear on Today — as a compact list or as cards with thumbnails (upload a screenshot, or auto-capture the page).',
    'Brand: the Rowan brand guide built in — every palette with hex, RGB, and Pantone, click-to-copy swatches, and add/edit for colors of your own.',
    'Toolbox: upload the Word-doc guides you work from (every step is click-to-copy, so LOD calcs and formulas lift right out — and guides are editable in place), keep reusable dashboard images that copy straight to the clipboard for Tableau, and store templates you can save fresh copies of anytime.',
    'Ask now answers across everything: meetings, the directory, links, brand colors, and your ClickUp tasks.',
    'Today is the full hub: your schedule with briefs, pinned links, today’s recordings, open action items, and ClickUp tasks due.',
    'Choose your AI service: Claude or ChatGPT, with both keys storable side by side and per-provider model picks (Settings → AI provider).',
    'Two new themes — Notion (flat white, hover-reveal rows) and iOS (grouped cards, pill buttons, green switches) — plus a jump nav on the Settings page.'
  ],
  '0.15.0': [
    'Fix the transcript itself: hover any line to edit it in place, delete it, or delete everything from that line to the end — perfect for cleaning up a recording you forgot to stop. Then hit Regenerate summary and the notes catch up.'
  ],
  '0.14.0': [
    'Pick a model per meeting: summaries default to Claude Haiku (cheap), and the Regenerate button now has a ▾ menu to rerun any single meeting with Sonnet or Opus when the details really matter.',
    'Forgot to end a recording? Long stretches of office noise used to produce garbled repeated text that could break the summary entirely — that text is now cleaned up automatically and summaries have more room to breathe.',
    'Clicking a “Meeting started — record it?” notification now reliably opens the app, even when it had been sitting in the tray for a long time.'
  ],
  '0.13.1': [
    'Shared action items now list everyone who took them on (“Caroline, Andrew, Brian”) in a single row — each person still sees the task under their own name in the Action items view, and nobody gets dropped.'
  ],
  '0.13.0': [
    'See what summaries cost: Settings now shows your Claude usage this month and last, priced from actual token counts and tracked entirely on this machine.',
    'Sturdier fact-checking: the verification pass can no longer shorten a summary or drop a person from the action items — if it tries, the original draft wins.',
    'Honest model guidance: for meetings where the details matter, Claude Sonnet is now the recommended summary model in Settings — Haiku stays the budget pick.'
  ],
  '0.12.2': [
    'Sharper fact-checking for summaries: numbers, dates, thresholds, and who-owns-what are now extracted from the transcript with their exact quotes first, and the summary is corrected against that list — so figures keep their context, partial dates stay as spoken, and tasks stay with the person who took them.'
  ],
  '0.12.1': [
    'Summaries are now fact-checked: after the draft is written, a second pass re-reads it against the transcript and fixes slipped numbers, drifted thresholds, unstated dates, and duplicated action items before you see it. Summaries cost roughly twice as much per meeting (still cents) and take a bit longer.'
  ],
  '0.12.0': [
    'Fix speaker labels in place: after Identify speakers, click any “Speaker 1”-style label (or a wrong guess) in the transcript and pick the right person — every line with that label is reassigned at once.',
    'Summaries now know the meeting date, so deadlines stay in the speakers’ own words (“in three weeks”) instead of being turned into invented calendar dates, and explanations are only reported when someone actually said them.',
    'The meeting page is centered and a bit wider, so large windows show longer lines instead of empty space on the right.'
  ],
  '0.11.1': [
    'Sharper summaries: action items are consolidated and tracker-ready (no more per-person duplicates or “ongoing” due dates), dates and figures stay consistent across sections, numbers keep their filter context, and meeting mechanics like screen-share hiccups are left out.'
  ],
  '0.10.0': [
    'Auto-end: a recording you walked away from stops itself — after a stretch of silence, or once it runs past the end of its calendar event. You get a 30-second warning with a “Keep recording” button, and the timings are in Settings → Auto-end recordings.',
    'Bulk import: Import → Bulk import takes a whole Notion export (.zip or the unzipped folder) or any folder of .md/.txt transcripts. Titles, dates, and attendees come from the page properties, anything already imported is flagged, and summaries run one at a time in the background.'
  ],
  '0.9.0': [
    'Claude app connection: Settings → Claude app links your meeting library to Claude Desktop (read-only, local MCP server). Ask Claude about your meetings, have it build reports from them, or create tasks in connected tools like ClickUp.',
    'Calendar columns stay aligned no matter how long event titles get.'
  ],
  '0.8.0': [
    'Live notes: type during a recording — they sharpen the summary and stay editable on the meeting page.',
    'Full calendar: the Library’s month view now shows your whole schedule (toggle with the Schedule chip).',
    'Always on: closing hides to the tray, launch-at-login optional, and Ctrl+Alt+R opens Record from anywhere.',
    'Backups: back up the library on demand or weekly to a folder — see Settings.',
    'Overdue awareness: dated action items sort by urgency and turn red when overdue.'
  ]
}

/** compare "0.31.1"-style versions part by part */
function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/** every version with notes, newest first */
const VERSIONS = Object.keys(NOTES).sort((a, b) => compareVersions(b, a))

function VersionNotes({ versions, current }: { versions: string[]; current: string | null }): React.JSX.Element {
  return (
    <>
      {versions.map((v) => (
        <section className="whatsnew-version" key={v}>
          <h3>
            v{v}
            {v === current && <span className="whatsnew-yours">Your version</span>}
          </h3>
          <ul className="digest-list">
            {NOTES[v].map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

/** every version's notes, for Settings → About and the update popup */
export function VersionHistory({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [current, setCurrent] = useState<string | null>(null)

  useEffect(() => {
    window.scribe.appVersion().then(setCurrent)
  }, [])

  return (
    <Overlay label="Version history" onClose={onClose} className="whatsnew-box">
      <div className="digest-head">
        <h2>Version history</h2>
        <button className="btn btn-ghost askw-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="digest-body">
        <VersionNotes versions={VERSIONS} current={current} />
      </div>
    </Overlay>
  )
}

/**
 * After an update lands, the notes for every version since the one last
 * seen, so skipping a few quick releases doesn't skip their notes.
 */
export function WhatsNew(): React.JSX.Element {
  const [shown, setShown] = useState<{ from: string; to: string; versions: string[] } | null>(null)
  const [history, setHistory] = useState(false)

  useEffect(() => {
    window.scribe.appVersion().then((v) => {
      const seen = localStorage.getItem('seenVersion')
      if (!seen) {
        // fresh install: nothing to announce
        localStorage.setItem('seenVersion', v)
        return
      }
      if (seen === v) return
      const missed = VERSIONS.filter((x) => compareVersions(x, seen) > 0 && compareVersions(x, v) <= 0)
      if (missed.length) setShown({ from: seen, to: v, versions: missed })
      else localStorage.setItem('seenVersion', v)
    })
  }, [])

  if (history) return <VersionHistory onClose={() => setHistory(false)} />
  if (!shown) return <></>

  function dismiss(): void {
    localStorage.setItem('seenVersion', shown!.to)
    setShown(null)
  }

  const several = shown.versions.length > 1
  return (
    <Overlay label="What's new" onClose={dismiss} className="whatsnew-box">
      <div className="digest-head">
        <div>
          <h2>{several ? `What's new since v${shown.from}` : `New in v${shown.versions[0]}`}</h2>
          {several && (
            <p className="whatsnew-sub">
              {shown.versions.length} updates, newest first. You&apos;re now on v{shown.to}.
            </p>
          )}
        </div>
        <button className="btn btn-ghost askw-close" onClick={dismiss} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="digest-body">
        {several ? (
          <VersionNotes versions={shown.versions} current={null} />
        ) : (
          <ul className="digest-list">
            {NOTES[shown.versions[0]].map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="whatsnew-actions">
        <button
          className="link-btn whatsnew-all"
          onClick={() => {
            dismiss()
            setHistory(true)
          }}
        >
          See every version
        </button>
        <button className="btn btn-primary" onClick={dismiss}>
          Nice
        </button>
      </div>
    </Overlay>
  )
}
