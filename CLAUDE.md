# ContractToCode Team Hub

Private internal web app for the ContractToCode agency (3–4 people now, ~15 later). Timezone: Asia/Kolkata (all "day" logic uses IST).
Full plan: `PLAN.md`. Screen specs: `design/SCREENS.md`.

## Progress

- [x] Section 1: designs extracted to `/design`, SCREENS.md, skills audited, owner answered questions (17 Dec 2026)
- [x] Plan v2 approved by owner → then install skills
- [x] Stage A: tokens, components, setup/login, people & roles, design-preview screenshots of new screens (approved 17 Dec 2026)
- [x] Stage B: my day, founder dashboard, section page, More, replies + notifications (approved 18 Dec 2026)
- [x] Stage C: live on Vercel since 19 Dec 2026 (owner's choice; see Hosting). Calls there wait for the owner's LiveKit account. The AWS scripts and guide stay ready but unused.
- [x] Stage D: leads & clients, tasks, calendar (approved 18 Dec 2026)
- [x] Stage E: chat — channels, DMs, unread, history paging, Discuss in chat (approved 18 Dec 2026)
- [x] Stage F: calls (approved 18 Dec 2026). Not yet tried on real LiveKit Cloud (owner creates the account: deploy/README.md “Video calls”)
- [x] Stage G: final audit and polish (approved 18 Dec 2026). Only Stage C (going live) is left.

Stop after each stage for owner approval. Never write app code before the plan is approved.

## Stack

MongoDB Atlas M0 + Mongoose · Express · React + Vite · Node LTS · TypeScript · Socket.IO · LiveKit Cloud (free) ·
TanStack Query · Zod · Tailwind (tokens from `/design`) · motion/react · GSAP (3 moments only) · Playwright + axe-core (dev only).
One repo: `/client`, `/server`, `/shared`. Express serves the built client. Ask before adding any other large library.

## Commands

- `npm run dev` — API on :3000 (in-memory MongoDB: emptied on every restart; only the real people from `.env.dev.local`, no sample data — owner's wish, 18 Dec 2026; `seed*.ts` are for automatic tests only) + Vite on http://localhost:5173. Design preview: `/design-preview` (dev only).
  The owner's own local Founder login comes from git-ignored `.env.dev.local` (HUB_OWNER_NAME/EMAIL/PASSWORD), other real people's local logins from `HUB_PERSON_1=name|email|role|password` in the same file; never put them in code or commit them.
- `npm run check` — typecheck (shared, server, client) + ESLint + server tests (Vitest, real Mongo in memory).
- `npm run e2e` — builds the client, then Playwright + axe-core on every screen; screenshots at 390/768/1440 go to `screenshots/stage-a/`, `stage-b/`, `stage-d/`, `stage-e/` and `stage-f/`. Call specs use a real LiveKit server and fake cameras; they are skipped if `.tools/livekit` is missing.
- Local calls: `.tools/livekit/livekit-server.exe` (1.14.1, git-ignored, owner approved the download) is started by `npm run dev` and Playwright through `scripts/livekit.mjs`, on 127.0.0.1 only with a random key per run. Without it, or without LIVEKIT_* env, the app runs with calls off and shows no call buttons.
- `npm run build` / `npm start` — production client build; Express serves it (needs `.env`: MONGODB_URI, APP_ORIGIN, SETUP_TOKEN).
- `npm run icons -w client` — regenerate the Material Symbols subset after adding an icon name to `client/scripts/gen-icons.mjs`.
- Node 26 runs server `.ts` directly (type stripping): import with `.ts` extensions, no enums or parameter properties. Mongo filters with `$` operators built by our code must be wrapped in `mongoose.trusted()` (sanitizeFilter is on).

## Design rules

- `/design` screens are the final authority. Exported HTML is for measurement only.
- Screens I design myself (leads, quick-add, close deal, mobile tasks/people/section/chat list, More, Join bar, task detail) go to the owner as screenshots from the dev-only `/design-preview` route **before** wiring to real data.
- Remove demo controls: no BDE/Developers toggle (role decides My day), no 2/6/15 switch (call grid adapts), no "(soon)" chips (only existing sections).
- Mobile bottom bar, labelled: Founders = Dashboard, Tasks, Chat, People (Clients, My update, Calendar one tap away on Dashboard). BDE = My day, Leads, Chat, More. Developer = My day, Tasks, Chat, More.
- Calls start from Chat. A live call shows a Join bar on every screen.
- Adding a lead on a phone must take under 15 seconds.
- Match at 1440px and 390px; all sizes between must work. Every state: empty, loading, error, offline, hover, focus, disabled, long names, 1 and 15 people.
- No gradients, glass, glows, card stacks, extra pills, or text under 13px.
- Motion: motion/react for page changes, panels, lists, drag, floating call window. GSAP only for login entrance, first dashboard load each day, "update posted". Never both on one element. 150–250 ms normally, under 800 ms special. Transform/opacity only. Respect reduced motion. Never block input.
- A11y fixes to your screens: form-control border `#8E8D93`, visible 2px focus ring, non-colour cue on posting-grid dots.
- Conflict order: security > screens > accessibility > performance > skills.

## Alerts (`client/src/features/alerts`)

`store.ts` decides (outside React) when to ring and which pop-ups show, from the calls and channels already loaded, so it's the same for sockets and polling. Incoming call: whole screen on phones, large card on desktop; "Missed call" for DMs. Message pop-ups (7 s, at most 3), sound, count in the tab title, red dot on the tab icon, "new messages" line in a chat. Only one open tab makes a sound (Web Locks). Sounds: owner's files in `client/src/sounds`; switches on Your account, per browser. Browsers stay silent until the first click on the page.

## Permission rules

- Roles in `/shared/roles.ts`. Founder: everything. Co-founder: everything except create, change, reset the password of, or remove a Founder.
- BDE / Developer: own section's updates, tasks, chat, calendar; company chat; DMs; work assigned to them. Only existing sections are shown.
- Leads: founders + BDEs share one list and manage it; developers see only clients they're assigned to, read-only, never amounts and never the free-text note (it can hold a budget). Tasks: own section or assigned to you; assign only within your section (founders anywhere); delete = founders or creator. Calendar: company + India holidays for all, section calendars by section, invitees see the event; write = founders any, others own section only.
- Update replies: visible only to the update's owner and founders; owner gets a notification. "Discuss in chat" posts to the section channel only when a founder chooses it, as a link to the update — never its text (teammates don't see each other's blockers).
- Chat: #all-hands for everyone; section channels = that section + founders; DMs = only the two people (founders can't read others' DMs). Socket events carry the channel id only. Online status: founders see everyone's, others only their own section's (null = show nothing).
- Calls: whoever can read a channel can join its call (DM calls: only the two people). LiveKit room `channel-<id>`, identity = user id, token 2 min. `server/src/calls/service.ts` compares LiveKit's list with the DB on every webhook, every 15 s and on every access change, and removes anyone not allowed; each pass (CallGrant) belongs to one sign-in. Alone in a call for 15 minutes = taken out (saves free minutes). Call minutes: founders only (account page; dashboard warning from 80% of 5,000). A new call rings for 45 s for everyone who may join and hasn’t been in it (`ActiveCall.ringing`); Decline stops it on all the person’s devices and only a DM caller is told.
- Enforce on the server for REST, Socket.IO rooms and LiveKit tokens, through one policy module. Never trust the client.
- Add person: Name, Email, Role → temporary password shown once with Copy; no emails; must be changed at first login; expires after 48 h unused.
- Deactivating a user kills their sessions, sockets and call access immediately.

## Security

argon2id passwords, httpOnly secure session cookies, CSRF, login rate limits, API limit 600/min per person (6000/min per address, as the office shares one), Zod on every input, Mongo injection guard, audit log for admin actions. Secrets only in env vars.

## Hosting (Stage C)

**Vercel (owner's choice, 18 Dec 2026 evening):** https://contract-to-code-work.vercel.app, deployed on every push to `main`. `vercel.json` + `scripts/vercel-build.mjs` build the screens and one API function (`server/src/vercel.ts`). No live connections there: the client polls (`GET /api/pulse` = live calls + a chat stamp, every 5 s, 10 s in a hidden tab through a worker so calls still ring; the rest 30 s; `VITE_LIVE_UPDATES=poll`). Online status there: each sign-in's pulse is stored (`Session.pulseAt`, `realtime/presence.ts`); online = a pulse in the last 30 s; signing out = offline at once. Calls work with LiveKit Cloud: the server compares who is connected on every `GET /api/calls` and `/api/pulse` (at most every 5 s), webhook and access change (`pollingRealtime`, `checkOnRead`, `keepAlive` = Vercel's waitUntil). Env vars, entered by the owner in Vercel: MONGODB_URI, SETUP_TOKEN, APP_ORIGIN, and for calls LIVEKIT_URL/API_KEY/API_SECRET (needed at build time too, for the CSP: redeploy after changing; Vercel skips commits without file changes, “Skipped - Not affected”). Owner's helpers: `scripts/live-setup.mjs`, `live-founder.mjs`, `live-calls.mjs`. No backups there yet. The EC2 plan below still works and has instant chat and backups.

Owner's choice (18 Dec 2026): everything on **AWS EC2** Mumbai (ap-south-1) — Express serves the built client, API and Socket.IO on one origin; database **MongoDB Atlas** M0 (AWS Mumbai). No Vercel.
- No domain yet: HTTPS on a free `<ip-with-dashes>.sslip.io` name (Caddy, automatic certificate). Moving to `hub.<domain>` later = change APP_ORIGIN + Caddy host. Never serve over plain HTTP.
- EC2: Ubuntu 24.04 LTS, Elastic IP, Caddy HTTPS, systemd restart + hardening, SSH from the owner's IP only. Atlas allowlisted to the Elastic IP only.
- Secrets live only in `/etc/teamhub/env` on the server (root, 600), entered by the owner on the server — never in chat, Git or the client.
- Daily mongodump encrypted with `age` (public key on server, private key only with the owner) → Backblaze B2 (owner creates account; Object Lock 14-day compliance retention + lifecycle delete), tested restore. AWS billing alert. No other paid service without asking.
- Scripts and the owner's step-by-step guide: `deploy/`.

## Definition of done (every stage)

Typecheck, lint, tests (incl. BDE cannot reach Dev/Founder data via API, sockets, calls) → Playwright screenshots at 390/768/1440 compared with `/design` (at least 2 passes) → axe-core on every screen → review skills → separate subagent security/bug review → commit → update this file → plain-language report with screenshots. Never claim something works without testing it; no fake buttons or placeholders.
