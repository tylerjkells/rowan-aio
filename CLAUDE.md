# Notes for Claude Code sessions

## Test builds before merging

Feature work is tested before it reaches main. Every push to a `claude/*`
branch triggers the Test Build workflow, which produces a portable test exe
as a workflow artifact (isolated data folder, no self-update, TEST badge —
see docs/TESTING.md). After pushing a feature, tell Tyler a test build is
ready in the Actions tab so he can try it; only merge to main once he's
happy with it.

## Release process

Never start any of this on your own. After pushing a feature, stop at the test
build and wait for Tyler to say to merge or release; approval of one release
doesn't carry over to the next change.

When Tyler asks to merge work to main so he can cut a release, merging alone is
not enough — the Release workflow names its draft release after the version in
`package.json`, so an unbumped version silently produces no new release.

Do all of these together:

1. Merge the feature branch into `main`.
2. Bump `"version"` in `package.json` (patch for fixes/prompt tuning, minor for
   features).
3. Add a short user-facing entry for the new version to `NOTES` in
   `src/renderer/src/WhatsNew.tsx` — it's shown once in-app after auto-update,
   and the Release workflow also copies it into the GitHub release body
   (via `scripts/whatsnew-notes.js`) above GitHub's auto-generated notes.
4. Run `npm run typecheck` (install deps first if `node_modules` is missing;
   `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci` avoids the Electron binary download).
5. Push to `main`.
6. Dispatch the Release workflow on `main` with the GitHub Actions tool
   (`actions_run_trigger`, `workflow_id: release.yml`). When Tyler has asked
   for the release to go out, pass the input `publish: true`: the release is
   created already published and marked Latest, so the in-app updater picks
   it up. Without that input it lands as a draft for him to review and
   publish from the Releases page. Watch the run with `actions_list` and
   report the outcome; a red run is yours to fix.
   (An older note here said dispatching got a 403; that is no longer true.)

## UI

Desktop styling goes through the tokens in `src/renderer/src/styles.css`
(colour, type scale, space, radius, layers), documented in docs/DESIGN.md.
Use them instead of raw values, keep text at 4.5:1 contrast in all six
themes, use `--danger` (not the accent) for errors and overdue, and write
UI copy without em dashes.

## Sync hub

Sync (`src/main/sync/`, docs/SYNC.md) talks to the Supabase project
**rowan-aio** (ref `qjmrckbavboyenjzlywu`, in Tyler's org, us-east-1) whose
address and publishable key live in `src/shared/hub.ts`. Schema changes go in a new file
under `supabase/migrations/` and are applied to that project; never edit an
applied migration. Never delete a user in the hub: their synced data cascades
with them. `npm test` runs the merge and sync-engine tests (two simulated PCs
over an in-memory hub with the same rules as the SQL).

## Phone app

`mobile/` is a separate Vite + React web app (docs/PHONE.md) that shares
`src/shared/` with the desktop. `npm run typecheck` covers it; build it with
`npm run mobile:build`. It is published to GitHub Pages from `main` by
`.github/workflows/phone.yml`, so merging to main ships it to phones; it has no
version number of its own. Phone edits are operations replayed on the hub's
current copy (`mobile/src/data.ts`), not merges; the PCs merge them in.
