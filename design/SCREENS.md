# ContractToCode Team Hub — Screen reference

Source: `stitch_contracttocode_team_hub_prototype.zip` (Google Stitch export), extracted to `/design`.
Each folder has `code.html` (exported HTML, **for measurements only, not app code**) and `images/` (avatar photos).
The zip contains **no screenshots**, so renders were made with Playwright (Chromium) into `/design/_renders/`:
`<screen>@1440.png`, `<screen>@390.png` (full page) and `<screen>@<w>-state.png` (hidden dialogs/banners opened).

All 14 screens share one identical Tailwind config (verified by hash), so the tokens below are the single source of truth.

---

## 1. Design tokens

### Colour

| Token | Hex | Used for |
|---|---|---|
| `primary` / `on-surface` / `founders` | `#15161A` | Main text, primary buttons, Founders section colour, dark header/hero |
| `on-primary` / `surface` / `on-founders` | `#FFFFFF` | Page background, text on dark |
| `surface-container-low` | `#F8F8FA` | Number strip on My day, calendar sidebar, mobile number tiles |
| `surface-container` / `primary-container` / `founders-tint` | `#F1F0F6` | Hover fill, Founders tint |
| `surface-container-high` | `#E8E7EE` | Pressed/selected fill |
| `on-surface-variant` | `#5E5E63` | Secondary text (meta, timestamps, labels) |
| `outline` | `#C7C6CB` | Inactive nav text on dark, stronger borders |
| `outline-variant` | `#E3E2E7` | Dividers, input and card borders |
| `bde` | `#E8590C` | BDE section colour (header, badge, ring, dots) |
| `on-bde` | `#15161A` | Text on BDE orange (dark, not white) |
| `bde-strong` / `on-bde-strong` | `#A63B00` / `#FFFFFF` | Strong orange where white text is needed |
| `bde-tint` / `on-bde-tint` | `#FFEDE7` / `#591C00` | "1 closed" chip, BDE calendar events |
| `developers` / `on-developers` | `#1F4BFF` / `#FFFFFF` | Developers section colour |
| `developers-tint` / `on-developers-tint` | `#F0EFFF` / `#00208F` | Active channel row, dev events, "31.5 hrs" chip |
| `blocker` / `on-blocker` | `#DC2626` / `#FFFFFF` | Blockers, Leave call, today's time line |
| `blocker-tint` / `on-blocker-tint` | `#FFEDEA` / `#93000A` | Blocker labels ("Needs founder unblock", "Blockers (optional)") |
| `online` / `on-online` | `#15803D` / `#FFFFFF` | Online dot, "Join live call" button |
| `online-tint` / `on-online-tint` | `#DCFCE7` / `#14532D` | Success banners, "Posted" status, live-call bar |
| `design` / tint | `#0F766E` / `#CCFBF1` / `#134E4A` | Reserved future section |
| `marketing` / tint | `#B45309` / `#FEF3C7` / `#78350F` | Reserved future section |
| `hr` / tint | `#BE185D` / `#FCE7F3` / `#831843` | Reserved future section |

Section colour rule: every person avatar has a 2px ring in their section colour; every section header bar, badge and
posting-grid dot uses it. The page hero takes the colour of the current context (Founders = near-black, BDE = orange,
Developers = blue on My day/Section pages; Tasks, Chat, People and Calendar always use the dark Founders hero).

### Typography — Figtree (400/500/600/700) for everything; icons are Material Symbols Outlined

| Token | Size / line | Tracking | Weight | Where |
|---|---|---|---|---|
| `display-lg` | 40 / 48 | -0.5 | 700 | Page hero H1 (desktop) |
| `display-lg-mobile` | 30 / 36 | -0.25 | 700 | Page hero H1 (mobile) |
| `headline-lg` | 32 / 40 | -0.4 | 700 | Calendar month title |
| `headline-md` | 24 / 32 | -0.25 | 700 | Counter values (My day) |
| `title-lg` | 20 / 28 | -0.15 | 600 | Section headings ("Blockers (2)", "My tasks for today") |
| `title-md` | 18 / 26 | 0 | 600 | Logo wordmark, mobile headings |
| `body-lg` | 16 / 24 | 0 | 400 | Update text, chat messages, inputs |
| `body-md` | 15 / 22 | 0 | 400 | Inline reply input, smaller body |
| `label-lg` | 14 / 20 | 0 | 600 | Buttons, nav, names, form labels |
| `label-md` | 13 / 18 | 0.1 | 500 | Meta (role · time), chips, column headers |
| `metric-xl` / `-mobile` | 40/44, 32/36 | -0.5 / -0.4 | 700 | Big numbers |

Numbers always use `tabular-nums`. Smallest text in the app is 13px (`label-md`) — never smaller.

### Spacing, radius, motion

- Spacing: `gutter-xs` 4, `gutter-sm` 8, `gutter-md` 16, `gutter-lg` 24, `gutter-xl` 32, `section` 40, `page-margin` 32.
- Page container: `max-w-[1440px]`, side padding 16px (mobile) / 32px (≥1024px).
- Radius: `sm` 8 (buttons, chips, inputs), `DEFAULT` 10, `md` 12 (call tiles, PiP), `lg` 16, `full` (avatars, count badges).
- Durations: state change 100ms ease-out; surface enter 200ms `cubic-bezier(0.2,0,0,1)`; surface exit 150ms `cubic-bezier(0.3,0,1,1)`.
- Shadows: none, except the Add person modal and the floating call window (`shadow-2xl`). No gradients, no glass.
- Breakpoints used: `sm` 640, `md` 768, `lg` 1024. Desktop nav appears at `lg`; below that, mobile layout.

---

## 2. Shared components

- **Top bar (desktop)**: 64px tall (`h-16`), background = hero colour, bottom border `on-surface-variant/30`.
  Wordmark "ContractToCode" (title-md). Nav links: `px-3 py-1.5 rounded-sm label-lg`; active = white fill + dark text;
  inactive = `outline` colour, hover → white. Chat link has a count badge (`bg-bde`, label-md, rounded-full).
  "Video call" has a green 8px online dot when a call is live. Right side: 32px avatar with 2px white ring, name, sign-out icon (20px).
- **Mobile top bar** (dashboard, calendar): wordmark + context chip (`bg-surface/15`) + 36px avatar.
- **Mobile bottom nav**: fixed, white, top border `outline-variant`, 4 equal columns, icon over label (label-md), active item bold with a 2px dark top line.
- **Hero band**: `py-gutter-xl` (32px), chip row (label-md chips, radius 8), H1 display-lg, actions on the right aligned to bottom.
- **Buttons**: primary dark (`bg-primary`, white, `px-4 py-2.5`, radius 10); on-dark white button; secondary outlined (`border-outline-variant`, white); danger red (Leave call); success green (Join live call). Icons 18px.
- **Segmented control**: container `p-1 rounded bg-surface-container-low border-outline-variant`; selected segment white with dark text (login tabs, call grid size, calendar Day/Week/Month, BDE/Developer switch).
- **Avatar**: photo or initials circle; 32 / 36 / 40px; 2px ring in section colour; initials use section tint + on-tint.
- **Section badge**: `px-2.5 py-1 rounded-sm` solid section colour (Founders black/white, BDE orange/dark text, Developers blue/white).
- **List row**: dividers `outline-variant`, `py-gutter-md` (16px), avatar + name (label-lg) + meta (label-md variant) + body (body-lg).
- **Section group header**: badge + "3 of 4 posted" + totals on the right, then a 2px bottom border in the section colour.
- **Inputs**: `px-3 py-2(.5) rounded-sm border-outline-variant`, body-lg; focus → border `primary`. Textareas same, resizable.
- **Counter**: label (label-md variant), value (headline-md), `-`/`+` 32px square buttons (desktop) / 36px (mobile).
- **Banners**: success `online-tint` box, radius 10, check_circle icon, dismiss ×.
- **Modal**: overlay `founders/60`, white card radius 16, 24px padding, title-lg header with close ×.
- **Drawer/popover** (task detail): bottom-right floating card, radius 12, border, shadow.

---

## 3. Screens

### 1. Login / set password — `1._login_set_password` (desktop + responsive)
Purpose: sign in; first-time users replace their temporary password.
- 12-col grid: left 5 cols dark Founders panel (40px padding): logo tile 36px white with `hub` icon + wordmark; H1 display-lg
  "One quiet place for daily updates, tasks, chat, and calls."; body text; three section chips (Founders / BDE / Developers with
  coloured dots); footer label-md "Private internal workspace · ContractToCode".
- Right 7 cols: form max ~448px centered vertically. Segmented "Sign in | First-time setup". H2 headline "Sign in" + helper
  ("Use your ContractToCode work email and password."). Fields: Work email, Password. Full-width dark button "Sign in to Team Hub" (44px).
- State "First-time setup": "Set your new password", Work email, New password ("At least 10 characters"), Confirm, "Save password & continue".
- At 390px the dark panel stacks on top.

### 2. Founder dashboard — `2._founder_dashboard` (desktop) and 10. mobile version
Purpose: who posted, who is stuck, who hasn't posted; reply; date picker; CSV export.
- Hero (dark): chip "Founders" + "Thursday, 17 Dec 2026"; H1 "9 of 12 people have posted today"; right: date input (outlined on dark) + white "Export CSV".
- Success banner after export: "Prepared CSV summary for 17 Dec 2026 (9 updates, 2 blockers)."
- Main 12-col, gap 32: left 7 cols / right 5 cols with a 1px left divider.
- Left: **Blockers (2)** (red dot, title-lg, "Needs founder unblock" in on-blocker-tint, 2px red rule). Each blocker row: 40px avatar,
  name + "Developers · 17:42 IST", body-lg text, outlined "Reply" button. Reply opens inline input + "Send", then "Reply sent to Ananya in #developers."
  Then one **group per section** (BDE, Developers): header with badge, "3 of 4 posted", totals (42 calls · 11 leads · 6 meetings · 4 proposals · "1 closed" chip),
  then rows: 36px avatar, name, per-person numbers right-aligned (label-md variant), update text body-lg, "Next: …" label-md variant.
- Right: **Who hasn't posted yet (3)** "Due 19:00 IST"; rows with initials avatar, name, "BDE · Online", text link "Message".
  **14-day posting grid** "04 – 17 Dec": rows per person (label-md), 14 columns of 12px dots: filled section colour = posted,
  light grey (`outline-variant`) = not posted, red = posted with a blocker. Today's column header bold.
- Mobile (390): top bar + hero H1 display-lg-mobile, a segmented progress bar of 12 dashes coloured per person status,
  "Founders 2/2 · BDE 3/4 · Dev 4/6" + "2 blockers"; Blockers; Not posted yet; per-section groups with a 4-column number strip
  (metric value + label, `surface-container-low` cells); posting grid (scrolls horizontally); bottom nav.

### 3. My day (BDE / Developer) — `3._my_day_bde_dev` (desktop) and 9. mobile version
Purpose: post the daily update in under two minutes; drafts autosave.
- Hero in the person's section colour: chip "BDE · Priya Nair"; H1 "My day — Thursday, 17 Dec"; right: "Draft saved at 18:10 IST" + white "Post update".
- Top bar right: BDE | Developers segmented switch (prototype-only, see questions) + avatar.
- Number strip (`surface-container-low`, 5 columns with dividers, 2 columns on small screens): Calls, New leads, Meetings, Proposals,
  Deals closed — each label, value headline-md, `-` `+` buttons. Developer variant: Tasks finished, Bugs fixed, Code reviews, Hours.
- Left 7 cols: textareas "What I did today", "What's next", "Blockers (optional)" (label in blocker red, placeholder "Anything slowing you down?").
- Right 5 cols: "My tasks for today" + "All tasks" link; rows with circle checkbox; done = filled check + strikethrough.
- Posted state: green banner "Daily update posted to Founder Dashboard."
- Mobile: header "BDE · 17 Dec" chip, H1 "My day", "Draft saved"; BDE/Developer segmented; "Today's numbers" 2-col tiles
  (label, `−` value `+`, 36px buttons); textareas; full-width orange "Post today's update" (48px); tasks; bottom nav.
  Posted state: "Posted for today!".

### 4. Section page — `4._section_page_bde_dev` (desktop)
Purpose: one section's updates today and its members.
- Hero in section colour: chips "Active section", "Design (soon)", "Marketing (soon)"; H1 "Business Development (BDE)";
  buttons "Open #bde chat" (white) and "Join section call" (outlined).
- Left 7: "Today's section updates" — avatar, "Priya Nair · 18:05 IST", update text.
- Right 5: "Section members" — avatar, name, status right-aligned ("Posted" green text, "Blocker" red text).

### 5. Tasks board — `5._tasks_board` (desktop; stacks on mobile)
Purpose: tasks by status with section filter.
- Dark hero: "All sections" label, H1 "Tasks board"; filter chips All (12) white / BDE (4) orange / Developers (6) blue.
- 4 columns: To do (grey rule), Doing (blue rule), Review (orange rule), Done (green rule); header title-lg + count.
- Task row: meta line label-md in section colour ("BDE · Priya Nair", or "Blocker · Ananya Iyer" in red), title body-lg, divider.
- Task detail: small floating card bottom-right "Task detail" (content mostly empty in the prototype).
- At 390 the columns stack vertically. **No client, priority or due date shown** (see questions).

### 6. Team chat — `6._team_chat` (desktop) and 11. mobile chat
Purpose: channels with unread counts, messages, join live call.
- Left 3 cols: "Channels" label; rows `px-3 py-2.5 rounded-sm`, active = `developers-tint`; unread badge 20px circle in section colour.
  Channels shown: #developers, #bde, #founders, #all-hands. **No direct messages list.**
- Right 9 cols: header chip "#developers" (blue) + "6 members · Live call active" + green "Join live call"; 2px rule in section colour.
  Messages: 40px avatar, name label-lg + "· 17:42 IST", body-lg, dividers. Composer: input (48px) + dark "Send".
- Mobile: green live bar "Call is live in #developers" + "Join"; channel title with coloured dot, "#bde (2)" chip to switch;
  initials avatars 32px; composer above bottom nav with a 44px dark send icon button.

### 7. Video call — `7._video_call` (desktop) and 12. mobile video call
Purpose: in-call view with controls and floating window.
- Full dark page, 24px padding. Top: "Back to Hub" outlined, blue dot + "#developers standup" + "· 18:24"; segmented "2 people | 6 people | 15 people"
  (prototype switch for density) + "Pop out window".
- Grid 3 columns of 16:9 tiles, radius 12, 1px border; active speaker 2px blue border; name label "Rohan Kulkarni · Developers" bottom-left.
- Controls bar: Mute, Stop video, Share screen (outlined on dark), Leave call (red).
- Floating window (PiP): 288px wide, bottom-right, 2px section-colour border, "Rohan Kulkarni · Speaking".
- Mobile: light background, 2-col tiles with initials avatars, speaking icon on active tile, round controls (mic, camera, red hang-up).
- Note: in the export the desktop tile photos are broken (template `${p.img}`) — treat tiles as video/initials.

### 8. People & roles — `8._people_roles` (desktop)
Purpose: list members, roles, status, account actions.
- Dark hero: "12 active members", H1 "People & Roles", white "Add person".
- Table: Person (36px avatar + name), Section (badge), Email (body-lg variant), Status ("Active" green), Actions ("Reset password" / "Owner").
- Add person modal: Full name, Work email, "Send invite". **No role/section field and no temporary password shown** (see questions).
- At 390 the table overflows horizontally (no mobile design).

### 9. Team calendar — `9._team_calendar` (desktop) and 13. mobile calendar — **not in the feature list**
Week view with mini-month, team calendars, "In calls right now", events, New event modal. See questions.

---

## 4. Accessibility findings (WCAG 2.2 AA) and smallest fixes

| Issue | Measured | Smallest fix |
|---|---|---|
| Input, textarea, checkbox and secondary-button borders use `outline-variant` | 1.29:1 on white (needs 3:1 for form controls) | Add one token `field-border: #8E8D93` (3.3:1) for form controls only; dividers stay `#E3E2E7` |
| Focus shown only by border colour change (`focus:ring-0`) | — | 2px `#15161A` focus ring with 2px offset (white ring on dark bars) |
| Date-input border on dark hero uses `on-surface-variant` | 2.80:1 | Use `outline` `#C7C6CB` (10.6:1) |
| Posting-grid "not posted" dot is light grey only | 1.29:1, colour-only meaning | Keep look; add hollow ring style + hidden text "not posted" per cell, and a small legend |
| Colour-only status (BDE vs Dev dots, red blocker dot) | — | Visible legend + `aria-label` per cell |
| White text on BDE orange would fail | 3.58:1 | Already avoided: screens use dark text on orange (5.05:1). Keep `on-bde` dark everywhere |
| BDE orange line/dot on white (non-text) | 3.58:1 | Passes 3:1 for graphics — no change |
| `on-surface-variant` meta text | 6.45:1 | Passes |
| Mobile 32px counter buttons on desktop strip | 32px | Passes 24px target minimum; keep |

---

## 5. Gaps and conflicts — resolved by owner (17 Dec 2026)

1. **Calendar** (screens 9 and 13): build it (Stage D).
2. **Leads & clients and missing mobile screens**: I design them in this style; screenshots go to the owner for approval before wiring to real data. Quick-add lead on a phone must take under 15 seconds.
3. **Mobile bottom bar**, clear labels: Founders = Dashboard, Tasks, Chat, People (Clients, own update, Calendar one tap away on Dashboard); BDE = My day, Leads, Chat, More; Developer = My day, Tasks, Chat, More. Calls start from Chat; a live call shows a Join bar on every screen.
4. **Demo controls removed**: BDE/Developers toggle (role decides My day), 2/6/15 people switch (grid adapts), "(soon)" chips (only existing sections shown).
5. **Add person**: Name, Email, Role; button "Add person"; temporary password shown once with Copy; no emails; must change at first login; expires 48 h unused.
6. **Co-founder**: separate role in Founders; cannot create, change, reset or remove a Founder.
7. **Replies**: stay under the update (owner + founders only), notify the person; message reads "Reply sent to Ananya". Separate "Discuss in chat" button posts to the section channel only when chosen.
8. **Accessibility**: AccessLint skipped; axe-core in Playwright on every screen each stage.
9. **Video tiles**: video when camera is on, initials tile (mobile style) when off.
10. Duplicate "9" numbering noted only; no conflict.
