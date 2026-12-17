# ContractToCode Team Hub — Build plan (v2, waiting for approval)

Decisions from the owner (17 Dec 2026) are built in. Items marked **(assumption)** are my defaults; say if any is wrong.

## 1. Roles and who sees what

Defined once in `/shared/roles.ts`, so new roles and sections are a config change.

| Role       | Section    | Can do                                                                                                                                                                                          |
| ---------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Founder    | Founders   | Everything. The only role that can create, change, reset or remove a Founder.                                                                                                                   |
| Co-founder | Founders   | Everything, except create, change, reset the password of, or remove a Founder.                                                                                                                  |
| BDE        | BDE        | Own section's updates, tasks, chat and calendar; company chat; DMs; leads of the BDE section **(assumption: all BDEs share one lead list)**; work assigned to them.                             |
| Developer  | Developers | Own section's updates, tasks, chat and calendar; company chat; DMs; clients where they are the assigned developer (read-only deal summary, no amounts) **(assumption)**; work assigned to them. |

- Only sections that exist are shown. Today: Founders, BDE, Developers.
- Every rule is enforced on the server for REST, Socket.IO rooms and LiveKit tokens, using one policy module that the tests also call.

## 2. Navigation

**Desktop top bar** (by role): Dashboard (founders) · My day · Section · Leads/Clients · Tasks · Calendar · Chat (unread count) · People (founders). Live-call dot on Chat when a call you can join is running.

**Mobile bottom bar** (4 labelled tabs):

| Role                 | Tabs                              | One tap away                                                      |
| -------------------- | --------------------------------- | ----------------------------------------------------------------- |
| Founder / Co-founder | Dashboard · Tasks · Chat · People | On Dashboard: "Clients", "My update", "Calendar"                  |
| BDE                  | My day · Leads · Chat · More      | More: Calendar, Tasks, My section, Change password, Sign out      |
| Developer            | My day · Tasks · Chat · More      | More: Calendar, My clients, My section, Change password, Sign out |

- Calls start from Chat (and from a calendar event's "Join call").
- A live call you are allowed to join shows a green **Join bar** at the top of every screen (style from mobile chat screen 11).
- After joining, the call floats in a small window and stays open while you browse.

## 3. Screens to design myself (approval before real data)

Built with the real components and tokens, filled with sample data, reachable only from a dev-only `/design-preview` route (never in the production build). Screenshots at 390 / 768 / 1440 go to you for approval **before** they are wired to the API.

1. **Leads list** (desktop + mobile): plain list, not a pipeline line. Each row: company, contact, status, next follow-up. "Open 3+ days" flag in blocker red. Filters: status, follow-up due today/overdue.
2. **Quick add lead** (mobile bottom sheet / desktop drawer), target **under 15 seconds**: Company or name (autofocus), Phone (numeric keypad), Next follow-up as one-tap chips (Today · Tomorrow · +2 days · Pick date; default Tomorrow), optional note, "Add lead". Status defaults to Talking. Sheet stays open with "Add another".
3. **Close deal** dialog: Amount (₹), Advance paid (₹), Delivery date, Developer (picker). Sets status Closed.
4. **Client detail / status**: status as a simple vertical list (Talking, Closed, Building, Client review, Delivered, Lost) with the current one marked, plus deal facts and history.
5. **Mobile Tasks**, **mobile People**, **mobile Section page**.
6. **Mobile chat channel list** with DMs and unread counts; **desktop DM section** in the channel sidebar.
7. **More** sheet, **Join bar**, **floating call window** on mobile.
8. **Task detail** drawer with client, assignee, priority, due date, status (the prototype drawer is empty).
9. **Add person** modal with Role and the one-time temporary password + Copy.

Your existing screens are matched as designed, minus the demo controls (BDE/Developers toggle, 2/6/15 people switch, "(soon)" chips), which are removed.

## 4. Folder structure

```
/                      npm workspaces, tsconfig.base.json, eslint, prettier, .env.example, CLAUDE.md, PLAN.md
/shared                roles.ts, zod schemas, types, IST date helpers, metric definitions per role
/server
  src/app.ts           Express: helmet, cookies, CSRF, rate limits, body limits, static client
  src/config/          env validation (app refuses to start on bad env)
  src/db/              mongoose connection, models, indexes
  src/auth/            sessions, argon2id hashing, first-founder setup, policy (can/canSee)
  src/modules/         people, updates, dashboard, notifications, leads, tasks, calendar, chat, calls
  src/realtime/        Socket.IO: session-checked handshake, policy-checked room joins
  src/livekit/         token minting, signed webhook → minutes used
  test/                vitest + supertest + socket.io-client permission tests
/client
  src/app/             router, TanStack Query, shells (desktop top bar, mobile bottom bar, Join bar)
  src/design/          tokens, Tailwind preset, self-hosted Figtree, subset icon sprite (only icons used)
  src/components/      Button, Segmented, Avatar, SectionBadge, ListRow, Counter, Banner, Modal, Sheet, Drawer, Empty/Error/Loading/Offline states
  src/features/        login, people, my-day, dashboard, sections, leads, tasks, calendar, chat (lazy), calls (lazy)
  src/motion/          motion/react presets (reduced-motion aware); gsap moments via dynamic import
  e2e/                 Playwright flows, screenshots 390/768/1440, axe-core on every screen
/design                your screens, SCREENS.md, renders
/ops                   Caddy, systemd, deploy, backup/restore scripts, runbook
```

## 5. MongoDB collections

| Collection                | Key fields                                                                                                                                                             | Indexes                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `users`                   | name, email, passwordHash, role, section, status, mustChangePassword, tempPasswordExpiresAt (48 h), sessionVersion, lastSeenAt, avatar                                 | email unique; (section, status)                                       |
| `sessions`                | tokenHash, userId, csrfSecret, expiresAt, ip, userAgent                                                                                                                | tokenHash unique; userId; expiresAt TTL                               |
| `settings`                | setupCompletedAt (locks first-founder setup)                                                                                                                           | —                                                                     |
| `dailyUpdates`            | userId, section, date (IST "YYYY-MM-DD"), done, next, blockers, metrics, status draft/posted, postedAt                                                                 | (userId, date) unique; (date, section); (date, hasBlocker)            |
| `updateReplies`           | updateId, updateOwnerId, authorId, text, createdAt                                                                                                                     | (updateId, createdAt)                                                 |
| `notifications`           | userId, kind (reply, task assigned, lead follow-up due…), refId, text, readAt                                                                                          | (userId, readAt, createdAt)                                           |
| `leads` (leads + clients) | section, ownerId, company, contact, phone, email, note, status, nextFollowUp, openedAt, closedAt, deal {amount, advancePaid, deliveryDate, developerId}, statusHistory | (section, status, nextFollowUp); (status, openedAt); deal.developerId |
| `tasks`                   | title, notes, clientId, section, assigneeId, priority, dueDate, status, order, createdBy                                                                               | (section, status, order); (assigneeId, status); clientId; dueDate     |
| `events`                  | calendar (founders/bde/developers/holiday), title, start, end, allDay, attendeeIds, channelId, createdBy                                                               | (calendar, start); attendeeIds                                        |
| `channels`                | kind (company/section/founders/dm), section, memberIds, name                                                                                                           | (kind, section) unique; memberIds                                     |
| `messages`                | channelId, authorId, text, createdAt, editedAt                                                                                                                         | (channelId, _id desc), pages of 50                                    |
| `channelReads`            | userId, channelId, lastReadId                                                                                                                                          | (userId, channelId) unique                                            |
| `calls`                   | channelId, room, startedAt, endedAt, participants                                                                                                                      | (channelId, endedAt)                                                  |
| `callUsage`               | month, participantMinutes                                                                                                                                              | month unique                                                          |
| `auditLog`                | actorId, action, targetId, meta, at                                                                                                                                    | at desc; targetId                                                     |

## 6. API (JSON under `/api`, every route policy-checked)

- **Auth**: `GET /auth/setup-status`, `POST /auth/setup` (first Founder; needs one-time `SETUP_TOKEN` from env; locked afterwards), `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`, `GET /auth/csrf`
- **People**: `GET /people`, `POST /people` → returns temporary password once, `PATCH /people/:id`, `POST /people/:id/reset-password` → new temporary password once, `POST /people/:id/deactivate`, `POST /people/:id/reactivate`
- **Updates**: `GET/PUT /updates/me/today` (autosave), `POST /updates/me/today/post`, `GET /updates?date=&section=`, `GET/POST /updates/:id/replies` (owner + founders only), `POST /updates/:id/discuss` (founder chooses to post to section chat; Stage E)
- **Notifications**: `GET /notifications`, `POST /notifications/read`
- **Dashboard**: `GET /dashboard?date=`, `GET /dashboard/grid?from=&to=`, `GET /dashboard/export.csv?date=`
- **Sections**: `GET /sections/:section`
- **Leads**: `GET /leads?status=&due=`, `POST /leads`, `PATCH /leads/:id`, `POST /leads/:id/close`, `POST /leads/:id/status`
- **Tasks**: `GET /tasks?section=&assignee=&client=&priority=&status=&due=`, `POST /tasks`, `PATCH /tasks/:id`, `POST /tasks/:id/move`, `DELETE /tasks/:id`
- **Calendar**: `GET /events?from=&to=&calendars=`, `POST /events`, `PATCH /events/:id`, `DELETE /events/:id` (deadlines and blockers are computed from tasks and updates, not stored)
- **Chat**: `GET /channels`, `POST /channels/dm`, `GET /channels/:id/messages?before=`, `POST /channels/:id/messages`, `POST /channels/:id/read`
- **Calls**: `POST /calls/:channelId/token`, `GET /calls/active`, `GET /calls/usage`, `POST /livekit/webhook`
- **Socket.IO**: `update:changed`, `update:reply`, `notification:new`, `presence`, `task:changed`, `lead:changed`, `event:changed`, `message:new`, `channel:read`, `call:started`, `call:ended`, `session:revoked`

## 7. Behaviour details from your answers

- **Add person**: Name, Email, Role → "Add person". Temporary password shown once with Copy; no emails. Must be changed at first login; expires 48 h after creation if unused (the person then needs a reset).
- **Replies**: kept under the update, visible only to that person and founders; the person gets a notification; confirmation reads "Reply sent to Ananya". A separate **Discuss in chat** button posts to the section channel only when the founder chooses it (appears in Stage E, when chat exists; no dead button before then).
- **Daily update**: one per person per IST day; editable until 23:59 IST; draft autosaves (debounced) with "Draft saved at 18:10 IST".
- **Leads**: open deals older than 3 days are flagged; closing asks amount, advance, delivery date, developer.
- **Calendar**: Day / Week / Month, team calendars per section, Deadlines & Blockers (from tasks and updates), India holidays (founders add them; I'll prepare a 2027 list for you to check before importing) **(assumption)**, "In calls right now", New event.
- **Deactivate**: kills sessions, disconnects sockets, removes from LiveKit rooms immediately.

## 8. Stages (I stop after each for your approval)

| Stage | Delivers                                                                                                                                                                                                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | Repo + tooling; tokens from `/design`; shared components with every state; first-founder setup; login; forced password change; People & roles (Founder / Co-founder rules); permission test harness; axe-core in Playwright. **Ends with design-preview screenshots of all new screens (section 3) for your approval.** |
| B     | My day (role-specific form, autosave, GSAP "posted" moment), Founder dashboard (live, replies + notifications, date picker, 14-day grid, CSV, GSAP first-load-of-day), Section page                                                                                                                                     |
| C     | Lightsail Mumbai, `hub.<your domain>`, HTTPS (Caddy + Let's Encrypt), auto-restart (systemd), Atlas allowlisted to the server IP only, daily encrypted mongodump → Backblaze B2, 14 copies kept, tested restore, AWS billing alert. Simple account steps for you.                                                       |
| D     | Leads & clients (quick add < 15 s, close deal, status list, 3-day flag), Tasks board with filters and drag, Calendar                                                                                                                                                                                                    |
| E     | Chat: company, per section, private #founders, DMs, unread counts, paged history, "Discuss in chat"                                                                                                                                                                                                                     |
| F     | Calls in every channel (video, mute, camera, screen share), Join bar everywhere, floating window across pages, minutes used + 80% warning                                                                                                                                                                               |
| G     | Final audit: Lighthouse, axe, review skills, security review, polish                                                                                                                                                                                                                                                    |

Every stage: typecheck, lint, tests (including BDE cannot reach Developer/Founder data via API, Socket.IO or calls), Playwright screenshots at 390/768/1440 compared with `/design` at least twice, axe-core on every screen, review skills, independent subagent security/bug review, Git commit, CLAUDE.md update, plain-language report with screenshots.

## 9. Backups (Stage C)

Daily 02:30 IST: `mongodump --gzip` → encrypted with `age` (public key on the server; the private key stays with you offline) → uploaded to Backblaze B2 → copies older than 14 days deleted. Monthly restore test into a scratch database, with the result logged. Backup failure is written to the server log and shown to founders in the app.

## 10. Monthly cost

| Item                                              | Cost                                                            |
| ------------------------------------------------- | --------------------------------------------------------------- |
| Lightsail Linux 2 GB, Mumbai (static IP included) | ~US$12 + 18% GST ≈ ₹1,200                                       |
| MongoDB Atlas M0                                  | ₹0 (512 MB)                                                     |
| LiveKit Cloud Build                               | ₹0 (5,000 participant-minutes/month, hard cap)                  |
| Backblaze B2                                      | ₹0 (first 10 GB free; 14 compressed backups are far below that) |
| HTTPS, billing alert                              | ₹0                                                              |
| Domain                                            | already yours                                                   |
| **Total**                                         | **≈ ₹1,200 / month**                                            |

## 11. Skills to install (project-local copies in `.claude/skills/`, pinned to the audited commits)

- Building: anthropics/skills `frontend-design`; vercel-labs `react-best-practices`, `composition-patterns` (Next.js-only rules ignored)
- Review only: vercel-labs `web-design-guidelines`; nextlevelbuilder `ui-ux-pro-max` (single skill, no CLI/plugin); bencium `bencium-controlled-ux-designer`, `design-audit`
- Skipped: AccessLint (replaced by axe-core in Playwright, dev-only)
