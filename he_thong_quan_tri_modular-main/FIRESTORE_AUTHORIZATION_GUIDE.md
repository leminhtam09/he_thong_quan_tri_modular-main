# Firestore authorization and deployment

## Source of truth

Firebase Authentication is the only authentication source. Firestore is the only source of business data for `users`, `projects`, `projectMembers`, `tasks`, and `assignmentDecisions`.

Only `js/firebase.js` initializes Firebase. Browser storage is not used for business records; `sessionStorage` only retains the currently selected project ID as a navigation preference.

## Permission model

- A user can update only their own profile and cannot change their own system role.
- A new account must finish onboarding and save at least one catalog skill.
- A project owner, a project member with role `leader`, or a system `admin` can manage project members and task assignments.
- `projectMembers/{projectId}_{userId}` is deterministic, preventing duplicate membership documents.
- A membership can only be created when `users/{userId}` exists and has a completed skill profile.
- Project members can read tasks in their project.
- Approval and override are atomic Firestore transactions. The task update and immutable assignment decision must be committed together.

## Deploy

```bash
npm install
npm test
firebase login
firebase use mindx-final-code
firebase deploy --only firestore:rules
```

Static files can be served with any local HTTP server. Do not open the HTML through `file://`, because browser ESM imports require HTTP(S).
