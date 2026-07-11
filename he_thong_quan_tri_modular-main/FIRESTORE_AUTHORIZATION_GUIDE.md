# Firestore Authorization Guide

## NoSQL schema de xuat

```text
users/{uid}
  uid
  email
  emailLower
  displayName
  role
  skills
  maxWorkload
  createdAt
  updatedAt

projects/{projectId}
  code
  name
  description
  status
  ownerId
  ownerEmail
  ownerDisplayName
  memberIds: [uid]
  memberCount
  visibility: "private"
  createdAt
  updatedAt

projects/{projectId}/members/{uid}
  projectId
  userId
  email
  displayName
  role: "owner" | "member"
  addedBy
  joinedAt
  updatedAt

projects/{projectId}/tasks/{taskId}
  projectId
  title
  description
  priority
  requiredSkills
  assignedTo
  status
  createdBy
  createdAt
  updatedAt

projects/{projectId}/settings/default
projects/{projectId}/boards/default
```

`projects.memberIds` duoc giu tren project document de query nhanh bang:

```js
where('memberIds', 'array-contains', currentUser.uid)
```

`projects/{projectId}/members/{uid}` luu metadata/role va giup security rules kiem tra membership cho subcollections.

## Nguyen tac localStorage

Firestore la source of truth. `localStorage` chi dung cho:

- Snapshot cache gan nhat: `ai_pm_cache:projects`
- Draft form khi request Firestore that bai: `ai_pm_draft:project:create`
- Legacy database cu: `task_ai_db`, chi nen doc de migrate hoac hien thi tam tren cac man cu.

Khong ghi project/member/task moi vao `task_ai_db` nua, vi no se tao xung dot voi Firestore va vuot qua security rules.

## Code mau frontend

Tao project:

```js
import { ProjectService } from './js/services/ProjectService.js';

const projects = ProjectService();

await projects.createProject({
  code: 'PROJ01',
  name: 'Website Core',
  status: 'active'
});
```

Service se tu dong tao:

- `projects/{projectId}`
- `projects/{projectId}/members/{ownerUid}`
- `projects/{projectId}/settings/default`
- `projects/{projectId}/boards/default`

Tai project cua user dang dang nhap:

```js
const unsubscribe = projects.subscribeProjects((items) => {
  console.log(items);
});
```

Them member bang email:

```js
import { MemberService } from './js/services/MemberService.js';

const members = MemberService();
await members.addProjectMemberByEmail(projectId, 'member@example.com', 'member');
```

Xoa member:

```js
await members.removeProjectMember(projectId, uid);
```

Tao task trong project:

```js
import { TaskService } from './js/services/TaskService.js';

const tasks = TaskService();
await tasks.createTask({
  projectId,
  title: 'Configure Firestore rules',
  priority: 'High',
  requiredSkills: ['Firebase'],
  status: 'To-Do'
});
```

## Trien khai

1. Bat Firebase Authentication, provider Email/Password.
2. Dam bao moi user dang ky/login se co document `users/{uid}`. Code nay da duoc them trong `auth.html` va `js/authGuard.js`.
3. Deploy rules:

```bash
firebase deploy --only firestore:rules
```

4. Tao project moi tu `projects.html` de kiem tra batch tao project + owner member + settings + board.
5. Dang ky user thu hai, dang nhap mot lan de tao `users/{uid}` cho user do.
6. Dang nhap lai owner, mo Members cua project va them user thu hai bang email.
7. Dang nhap user thu hai va xac minh chi thay project minh duoc them vao.

## Luu y bao mat

- Browser khong duoc ghi vao top-level legacy collections `projectMembers` va `tasks`; rules da deny.
- Owner moi duoc them/xoa member.
- Member doc cua owner khong the bi xoa qua client.
- `users` hien cho signed-in users doc/list de tim email. Neu can an email tuyet doi, chuyen search user sang Callable Cloud Function va doi rules thanh chi `get/update` self.
