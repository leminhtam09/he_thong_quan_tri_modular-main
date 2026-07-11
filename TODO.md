# TODO

## Firestore schema + migrate + error handling (projects)

### Step 1: Update plan confirmation
- [x] Read current FirestoreService schema and UI expectations
- [x] Confirm storing `projectMembers` via collection `projectMembers` (not array in projects doc)

### Step 2: Implement schema write sync
- [ ] Modify `js/js/FirestoreService.js#createProject()` to write: `code`, `name`, `isSecret`, `allowedManagers`, `createdAt` (and keep existing `title/description/ownerId/status`)

### Step 3: Implement migration localStorage -> Firestore
- [ ] Add migration in `projects.html` (or in FirestoreService) to push existing `task_ai_db.projects` + `task_ai_db.members` + `task_ai_db.tasks` + `projectMembers` relation into Firestore collections.
- [ ] Ensure id strategy: use local `projects.id` if compatible; otherwise map `code`->stable id or add `code` field and upsert by `code`.

### Step 4: Update UI mapping
- [ ] Adjust `projects.html` payload mapping to `createProject()` new/updated schema.
- [ ] Adjust `renderProjects()` to use correct fields (fallback `name/title`, `code/title`, `isSecret false` if missing).

### Step 5: Add try/catch around Firestore querying
- [ ] Wrap `renderProjects()` Firestore calls with try/catch and `console.error`.
- [ ] Provide UI fallback when query/rules fail.

### Step 6: Members modal sync
- [ ] Ensure “Quản lý thành viên” reads/writes via collection `projectMembers` (using existing `FirestoreService.subscribeProjectMembers/createMember/updateMember`) OR keep local UI but sync on save.

### Step 7: Testing
- [ ] Create a new secret project and verify: Firestore doc contains required fields; member access uses `allowedManagers`.
- [ ] Test migrate: existing `task_ai_db` data appears after refresh.
- [ ] Confirm no unhandled promise errors when `orderBy(createdAt)` fails.

