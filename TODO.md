# TODO - Stealth Projects (AI PM)

## Phase 1: Analysis & Plan Lock-in
- [x] Gather repo context (projects/tasks/index/analytics + database/ai-engine/components).
- [x] Confirm auth handling approach: use Firebase `onAuthStateChanged` to decide allowedManagers.

## Phase 2: Code Changes (implementation)
- [ ] Add helper utilities in `js/database.js` (optional but preferred) for basic hashing/obfuscation.
- [ ] Add stealth unlock modal + shared unlock state via `sessionStorage`/custom event.



- [ ] Update `projects.html`:

  - [ ] Add checkbox + extra inputs in “Thêm Dự Án Mới”.
  - [ ] Persist `isSecret`, `password`, `allowedManagers`.
  - [ ] Add filter logic in `renderProjects()` using sessionStorage unlock + allowedManagers (from Firebase currentUser).
  - [ ] Add Unlock modal trigger button (or integrate via components header).
- [ ] Update `tasks.html`:
  - [ ] Update filter logic in `renderTasks()`.
  - [ ] Filter project dropdown options.
  - [ ] Defensive checks on handlers (status change/delete/AI assign button) to ensure project allowed.
- [ ] Update `analytics.html`:
  - [ ] Filter tasks/projects before computing chart and bars.
- [ ] Update `index.html` stats:
  - [ ] Recompute counts using filtered projects/tasks.
- [ ] Add Unlock UI + logic:
  - [ ] Implement modal fields: Project Code + Password.
  - [ ] Validate against stored `project.password` (hash/obfuscate).
  - [ ] Store unlock state in `sessionStorage` and re-render.
  - [ ] Trigger re-render across pages via event (e.g., `stealth:unlock-updated`).

## Phase 3: Security/Privacy Hardening
- [ ] Decide how to handle sensitive `name/code` in localStorage (UI filtering is mandatory; optional obfuscation).
- [ ] Ensure password never rendered anywhere; only stored as hash/obfuscated.

## Phase 4: Testing
- [ ] Test non-secret projects unaffected.
- [ ] Test secret project:
  - [ ] Unauthorized user cannot see project name/code/tasks in projects/tasks/analytics/index.
  - [ ] Correct unlock shows it immediately.
  - [ ] Reload preserves unlock only within session (sessionStorage).
- [ ] Test negative cases (wrong password, missing code).

