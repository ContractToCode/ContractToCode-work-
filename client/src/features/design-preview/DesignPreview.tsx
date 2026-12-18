/**
 * DEV ONLY — screens designed for the owner's approval, filled with sample data.
 * Excluded from production builds (see App.tsx). Not wired to the API.
 */
import { useState, type ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router';
import { SECTIONS, type SectionId } from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { AppFrame, HeroChip } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { Field, inputClass } from '../../components/Field.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Avatar, SectionDot } from '../../components/Identity.tsx';
import { Modal } from '../../components/Modal.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import {
  CHANNELS,
  DEVELOPERS,
  DMS,
  LEADS,
  LEAD_STATUSES,
  TASKS,
  bdeMe,
  devMe,
  founder,
  type Lead,
  type Task,
} from './sample.ts';

const SCREENS: { path: string; title: string; el: ReactNode }[] = [
  { path: 'leads', title: 'Leads list (BDE)', el: <LeadsScreen me={bdeMe} /> },
  { path: 'quick-add', title: 'Quick add lead', el: <LeadsScreen me={bdeMe} open="add" /> },
  { path: 'close-deal', title: 'Close deal', el: <LeadsScreen me={bdeMe} open="close" /> },
  { path: 'client', title: 'Client detail + status list', el: <ClientScreen /> },
  { path: 'tasks', title: 'Tasks (mobile layout, filters)', el: <TasksScreen me={founder} /> },
  { path: 'task-detail', title: 'Task detail', el: <TasksScreen me={founder} detail /> },
  { path: 'section', title: 'Section page (mobile)', el: <SectionScreen /> },
  { path: 'chat-list', title: 'Chat list with DMs + Join bar', el: <ChatListScreen /> },
  { path: 'more', title: 'More (BDE / Developer)', el: <MoreScreen me={devMe} /> },
  { path: 'call-window', title: 'Floating call window', el: <ChatListScreen floating /> },
];

export function DesignPreview() {
  return (
    <Routes>
      <Route index element={<PreviewIndex />} />
      {SCREENS.map((s) => (
        <Route key={s.path} path={s.path} element={s.el} />
      ))}
    </Routes>
  );
}

function PreviewIndex() {
  return (
    <div className="page py-section">
      <h1 className="text-headline-lg">Design preview</h1>
      <p className="mt-2 max-w-prose text-body-lg text-on-surface-variant">
        New screens for approval. Sample data only — nothing here saves.
      </p>
      <ul className="mt-gutter-lg divide-y divide-outline-variant border-y border-outline-variant">
        {SCREENS.map((s) => (
          <li key={s.path}>
            <Link
              to={s.path}
              className="flex items-center justify-between py-gutter-md text-label-lg hover:underline"
            >
              {s.title}
              <Icon name="chevron_right" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Leads ---------- */

const statusText: Record<string, string> = {
  Talking: 'text-on-surface',
  Closed: 'text-on-online-tint',
  Building: 'text-on-developers-tint',
  'Client review': 'text-on-bde-tint',
  Delivered: 'text-on-online-tint',
  Lost: 'text-on-surface-variant',
};
const followTone = {
  overdue: 'text-on-blocker-tint',
  today: 'text-on-surface font-semibold',
  later: 'text-on-surface-variant',
  none: 'text-on-surface-variant',
};

function LeadRow({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const stale = lead.status === 'Talking' && lead.openDays >= 3;
  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-x-gutter-md gap-y-1 py-gutter-md md:grid-cols-[minmax(0,2.2fr)_1fr_1.2fr_auto] md:items-center">
      <div className="min-w-0">
        <p className="truncate text-label-lg text-on-surface" title={lead.company}>
          {lead.company}
        </p>
        <p className="truncate text-label-md text-on-surface-variant">
          {lead.contact} ·{' '}
          <a href={`tel:${lead.phone.replace(/\s/g, '')}`} className="underline-offset-2 hover:underline">
            {lead.phone}
          </a>
        </p>
      </div>
      <p className={['text-label-md md:text-label-lg', statusText[lead.status]].join(' ')}>
        {lead.status}
        {stale ? (
          <span className="mt-0.5 flex items-center gap-1 text-label-md text-on-blocker-tint">
            <Icon name="flag" size={14} />
            Open {lead.openDays} days
          </span>
        ) : null}
      </p>
      <p
        className={['col-start-1 text-label-md md:col-start-auto', followTone[lead.followUp.tone]].join(' ')}
      >
        <span className="md:hidden">Follow up: </span>
        {lead.followUp.label}
      </p>
      <div className="col-start-2 row-span-3 row-start-1 flex items-center md:col-start-auto md:row-span-1 md:row-start-auto">
        {lead.status === 'Talking' ? (
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close deal
          </Button>
        ) : (
          <Button variant="text" size="sm">
            Open
          </Button>
        )}
      </div>
    </li>
  );
}

function LeadsScreen({ me, open }: { me: Me; open?: 'add' | 'close' }) {
  const [filter, setFilter] = useState<'open' | 'today' | 'clients' | 'lost'>('open');
  const [adding, setAdding] = useState(open === 'add');
  const [closing, setClosing] = useState<Lead | null>(open === 'close' ? LEADS[0]! : null);
  const rows = LEADS.filter((l) =>
    filter === 'open'
      ? l.status === 'Talking'
      : filter === 'today'
        ? l.followUp.tone === 'today' || l.followUp.tone === 'overdue'
        : filter === 'lost'
          ? l.status === 'Lost'
          : !['Talking', 'Lost'].includes(l.status),
  );
  return (
    <AppFrame
      me={me}
      title="Preview"
      tone="bde"
      plannedNav
      hero={
        <>
          <div className="flex flex-col gap-3">
            <div>
              <HeroChip tone="bde">BDE · 5 open, 1 needs a push</HeroChip>
            </div>
            <h1 className="text-display-sm lg:text-display-lg">Leads &amp; clients</h1>
          </div>
          <Button variant="on-dark" icon="add" onClick={() => setAdding(true)} className="w-full sm:w-auto">
            Add lead
          </Button>
        </>
      }
    >
      <div className="mb-gutter-md overflow-x-auto">
        <Segmented
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: 'Open (5)' },
            { value: 'today', label: 'Follow up (2)' },
            { value: 'clients', label: 'Clients (2)' },
            { value: 'lost', label: 'Lost (1)' },
          ]}
        />
      </div>
      <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1.2fr_auto] gap-gutter-md border-b border-outline-variant pb-3 text-label-md text-on-surface-variant md:grid">
        <span>Lead</span>
        <span>Status</span>
        <span>Next follow-up</span>
        <span className="w-24" />
      </div>
      <ul className="divide-y divide-outline-variant border-b border-outline-variant">
        {rows.map((l) => (
          <LeadRow key={l.id} lead={l} onClose={() => setClosing(l)} />
        ))}
      </ul>
      <QuickAddLead open={adding} onClose={() => setAdding(false)} />
      <CloseDeal lead={closing} onClose={() => setClosing(null)} />
    </AppFrame>
  );
}

function QuickAddLead({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [when, setWhen] = useState('tomorrow');
  return (
    <Modal open={open} onClose={onClose} title="Add lead">
      <form className="flex flex-col gap-gutter-md" onSubmit={(e) => e.preventDefault()}>
        <Field label="Company or person" autoFocus placeholder="e.g. Zephyr Foods" enterKeyHint="next" />
        <Field
          label="Phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="+91 98450 12873"
          enterKeyHint="done"
        />
        <fieldset>
          <legend className="mb-2 text-label-lg">Next follow-up</legend>
          <div className="grid grid-cols-4 gap-2">
            {[
              ['today', 'Today'],
              ['tomorrow', 'Tomorrow'],
              ['2d', '+2 days'],
              ['pick', 'Pick…'],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={when === v}
                onClick={() => setWhen(v!)}
                className={[
                  'min-h-11 rounded-sm border text-label-lg',
                  when === v
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-field hover:bg-surface-low',
                ].join(' ')}
              >
                {l}
              </button>
            ))}
          </div>
        </fieldset>
        <details className="group">
          <summary className="cursor-pointer text-label-lg text-on-surface-variant">
            Add a note (optional)
          </summary>
          <textarea className={[inputClass, 'mt-2 min-h-20'].join(' ')} placeholder="What do they need?" />
        </details>
        <Button type="submit" icon="add" className="mt-1 w-full">
          Add lead
        </Button>
        <p className="text-center text-label-md text-on-surface-variant">
          Status starts as Talking. You can add email and details later.
        </p>
      </form>
    </Modal>
  );
}

function CloseDeal({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const [dev, setDev] = useState('Rohan Kulkarni');
  return (
    <Modal
      open={lead !== null}
      onClose={onClose}
      title={lead ? `Close deal: ${lead.company}` : ''}
      width="md"
    >
      <form className="flex flex-col gap-gutter-md" onSubmit={(e) => e.preventDefault()}>
        <div className="grid grid-cols-2 gap-gutter-md">
          <Field label="Deal amount (₹)" autoFocus inputMode="numeric" placeholder="12,00,000" />
          <Field label="Advance paid (₹)" inputMode="numeric" placeholder="4,00,000" />
        </div>
        <Field label="Delivery date" type="date" defaultValue="2027-01-30" />
        <fieldset>
          <legend className="mb-2 text-label-lg">Developer</legend>
          <div className="grid grid-cols-2 gap-2">
            {DEVELOPERS.map((d) => (
              <label
                key={d}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border border-field px-2 py-1.5 text-label-lg hover:bg-surface-low has-checked:border-primary has-checked:bg-surface-mid has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
              >
                <input
                  type="radio"
                  name="dev"
                  className="sr-only"
                  checked={dev === d}
                  onChange={() => setDev(d)}
                />
                <Avatar name={d} section="developers" size={32} />
                <span className="min-w-0 truncate">{d}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="submit" variant="success" icon="check" className="w-full">
          Mark as closed
        </Button>
      </form>
    </Modal>
  );
}

function ClientScreen() {
  const current = 'Building';
  const idx = LEAD_STATUSES.indexOf(current);
  return (
    <AppFrame
      me={founder}
      title="Preview"
      tone="founders"
      plannedNav
      hero={
        <div className="flex flex-col gap-3">
          <Link
            to="../leads"
            className="flex items-center gap-1 text-label-md text-outline hover:text-on-founders"
          >
            <Icon name="arrow_back" size={16} />
            Clients
          </Link>
          <h1 className="text-display-sm lg:text-display-lg">NammaHealth</h1>
          <p className="text-label-md text-outline">
            Dr. Kiran Shetty · +91 98860 20417 · Closed by Priya Nair
          </p>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-12">
        <section className="lg:col-span-5" aria-labelledby="st">
          <h2 id="st" className="border-b border-outline-variant pb-3 text-title-lg">
            Status
          </h2>
          <ol className="divide-y divide-outline-variant border-b border-outline-variant">
            {LEAD_STATUSES.map((s, i) => (
              <li
                key={s}
                aria-current={s === current ? 'step' : undefined}
                className="flex items-center gap-3 py-3.5"
              >
                <Icon
                  name={
                    i < idx ? 'check_circle' : i === idx ? 'radio_button_unchecked' : 'radio_button_unchecked'
                  }
                  size={20}
                  className={i < idx ? 'text-online' : i === idx ? 'text-developers' : 'text-outline'}
                />
                <span
                  className={['flex-1 text-label-lg', i > idx ? 'text-on-surface-variant' : ''].join(' ')}
                >
                  {s}
                </span>
                <span className="text-label-md text-on-surface-variant">
                  {i === 0 ? '9 Dec' : i === 1 ? '11 Dec' : i === idx ? 'Now · since 12 Dec' : ''}
                </span>
                {i === idx + 1 ? (
                  <Button variant="secondary" size="sm">
                    Move here
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
          <Button variant="text" size="sm" className="mt-3 text-on-blocker-tint!">
            Mark as lost
          </Button>
        </section>
        <section
          className="lg:col-span-7 lg:border-l lg:border-outline-variant lg:pl-gutter-xl"
          aria-labelledby="deal"
        >
          <h2 id="deal" className="border-b border-outline-variant pb-3 text-title-lg">
            Deal
          </h2>
          <dl className="grid grid-cols-2 gap-x-gutter-lg gap-y-gutter-md py-gutter-md tabular">
            {[
              ['Amount', '₹12,00,000'],
              ['Advance paid', '₹4,00,000'],
              ['Balance', '₹8,00,000'],
              ['Delivery', 'Fri, 30 Jan 2027'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-label-md text-on-surface-variant">{k}</dt>
                <dd className="text-title-md">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center gap-3 border-y border-outline-variant py-gutter-md">
            <Avatar name="Rohan Kulkarni" section="developers" />
            <div className="flex-1">
              <p className="text-label-lg">Rohan Kulkarni</p>
              <p className="text-label-md text-on-surface-variant">
                Developer on this project · 3 open tasks
              </p>
            </div>
            <Button variant="secondary" size="sm">
              Change
            </Button>
          </div>
          <h3 className="mt-gutter-lg mb-2 text-title-md">History</h3>
          <ul className="flex flex-col gap-2 text-label-md text-on-surface-variant">
            <li>12 Dec · Priya moved it to Building</li>
            <li>11 Dec · Priya closed the deal (₹12L, ₹4L advance)</li>
            <li>9 Dec · Priya added the lead</li>
          </ul>
        </section>
      </div>
    </AppFrame>
  );
}

/* ---------- Tasks ---------- */

const ruleColor: Record<Task['status'], string> = {
  'To do': 'border-outline',
  Doing: 'border-developers',
  Review: 'border-bde',
  Done: 'border-online',
};

function TaskRow({ t, onOpen }: { t: Task; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col items-start gap-1 py-3.5 text-left hover:bg-surface-low"
      >
        <span
          className={[
            'text-label-md',
            t.blocker
              ? 'text-on-blocker-tint'
              : t.section === 'bde'
                ? 'text-on-bde-tint'
                : 'text-on-developers-tint',
          ].join(' ')}
        >
          {t.blocker ? 'Blocker' : SECTIONS[t.section].short} · {t.assignee}
        </span>
        <span className="text-body-lg">{t.title}</span>
        <span className="flex flex-wrap gap-x-3 text-label-md text-on-surface-variant">
          <span>{t.client}</span>
          <span className={t.due.overdue ? 'text-on-blocker-tint' : ''}>Due {t.due.label}</span>
          {t.priority === 'High' ? <span className="text-on-surface">High priority</span> : null}
        </span>
      </button>
    </li>
  );
}

function TasksScreen({ me, detail = false }: { me: Me; detail?: boolean }) {
  const [scope, setScope] = useState<'all' | 'bde' | 'developers' | 'mine'>('all');
  const [open, setOpen] = useState<Task | null>(detail ? TASKS[2]! : null);
  const [column, setColumn] = useState<Task['status']>('Doing');
  const statuses: Task['status'][] = ['To do', 'Doing', 'Review', 'Done'];
  const list = TASKS.filter(
    (t) => scope === 'all' || (scope === 'mine' ? t.assignee === me.name : t.section === scope),
  );
  return (
    <AppFrame
      me={me}
      title="Preview"
      tone="founders"
      plannedNav
      hero={
        <>
          <div className="flex flex-col gap-2">
            <p className="text-label-md text-outline">All sections</p>
            <h1 className="text-display-sm lg:text-display-lg">Tasks board</h1>
          </div>
          <Button variant="on-dark" icon="add">
            New task
          </Button>
        </>
      }
    >
      <div className="mb-gutter-md flex flex-wrap items-center gap-2">
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Whose tasks"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'all', label: 'All (6)' },
              { value: 'bde', label: 'BDE (2)' },
              { value: 'developers', label: 'Developers (4)' },
              { value: 'mine', label: 'Mine' },
            ]}
          />
        </div>
        <Button variant="secondary" size="sm" icon="filter_list">
          Client, priority, due
        </Button>
      </div>
      <div className="mb-gutter-md md:hidden">
        <Segmented
          label="Status"
          value={column}
          onChange={setColumn}
          className="flex w-full [&>button]:flex-1"
          options={statuses.map((s) => ({
            value: s,
            label: `${s} ${list.filter((t) => t.status === s).length}`,
          }))}
        />
      </div>
      <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2 lg:grid-cols-4">
        {statuses.map((s) => {
          const items = list.filter((t) => t.status === s);
          return (
            <section key={s} aria-label={s} className={s === column ? '' : 'max-md:hidden'}>
              <h2
                className={[
                  'flex items-baseline justify-between border-b-2 pb-2 text-title-lg',
                  ruleColor[s],
                ].join(' ')}
              >
                {s}
                <span className="text-label-md text-on-surface-variant tabular">{items.length}</span>
              </h2>
              {items.length ? (
                <ul className="divide-y divide-outline-variant border-b border-outline-variant">
                  {items.map((t) => (
                    <TaskRow key={t.id} t={t} onOpen={() => setOpen(t)} />
                  ))}
                </ul>
              ) : (
                <p className="border-b border-outline-variant py-gutter-md text-label-md text-on-surface-variant">
                  Nothing here.
                </p>
              )}
            </section>
          );
        })}
      </div>
      <Modal open={open !== null} onClose={() => setOpen(null)} title={open?.title ?? ''} width="md">
        {open ? (
          <div className="flex flex-col gap-gutter-md">
            {open.blocker ? (
              <p className="flex items-center gap-2 rounded-base bg-blocker-tint p-3 text-label-lg text-on-blocker-tint">
                <Icon name="warning" size={18} />
                Marked as a blocker in today’s update
              </p>
            ) : null}
            <dl className="grid grid-cols-2 gap-gutter-md">
              {[
                ['Client', open.client],
                ['Assignee', open.assignee],
                ['Priority', open.priority],
                ['Due', open.due.label],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-label-md text-on-surface-variant">{k}</dt>
                  <dd className="text-label-lg">{v}</dd>
                </div>
              ))}
            </dl>
            <Segmented
              label="Status"
              value={open.status}
              onChange={() => {}}
              options={statuses.map((s) => ({ value: s, label: s }))}
            />
            <label className="flex flex-col gap-2 text-label-lg">
              Notes
              <textarea
                className={[inputClass, 'min-h-24'].join(' ')}
                defaultValue="Waiting on FinServe IT for the production webhook secret. Aarav pinged their CTO."
              />
            </label>
            <Button className="w-full">Save task</Button>
          </div>
        ) : null}
      </Modal>
    </AppFrame>
  );
}

/* ---------- Section page ---------- */

function SectionScreen() {
  return (
    <AppFrame
      me={bdeMe}
      title="Preview"
      tone="bde"
      plannedNav
      hero={
        <>
          <div className="flex flex-col gap-3">
            <div>
              <HeroChip tone="bde">Your section</HeroChip>
            </div>
            <h1 className="text-display-sm lg:text-display-lg">Business Development (BDE)</h1>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button variant="on-dark" className="flex-1 sm:flex-none">
              Open #bde chat
            </Button>
            <Button variant="secondary" className="flex-1 border-on-bde! bg-transparent! sm:flex-none">
              Join section call
            </Button>
          </div>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-12">
        <section className="lg:col-span-7">
          <h2 className="border-b border-outline-variant pb-3 text-title-lg">Today’s section updates</h2>
          <ul className="divide-y divide-outline-variant border-b border-outline-variant">
            {[
              [
                'Priya Nair',
                '18:05',
                'Closed the 6-month MVP contract with NammaHealth (₹12L). Sent signed SOW to finance.',
              ],
              [
                'Vikram Joshi',
                '17:50',
                'Ran 3 product demos for logistics SaaS leads in Pune and shared two tailored proposals.',
              ],
            ].map(([n, t, x]) => (
              <li key={n} className="flex gap-3 py-gutter-md">
                <Avatar name={n!} section="bde" size={40} />
                <div>
                  <p className="text-label-lg">
                    {n} · <span className="tabular">{t} IST</span>
                  </p>
                  <p className="text-body-lg">{x}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="lg:col-span-5 lg:border-l lg:border-outline-variant lg:pl-gutter-xl">
          <h2 className="border-b border-outline-variant pb-3 text-title-lg">Section members</h2>
          <ul className="divide-y divide-outline-variant border-b border-outline-variant">
            {[
              ['Priya Nair', 'Posted', 'text-on-online-tint'],
              ['Vikram Joshi', 'Posted', 'text-on-online-tint'],
              ['Sneha Reddy', 'Blocker', 'text-on-blocker-tint'],
              ['Kabir Sharma', 'Not posted yet', 'text-on-surface-variant'],
            ].map(([n, s, c]) => (
              <li key={n} className="flex items-center gap-3 py-3">
                <Avatar name={n!} section="bde" />
                <span className="flex-1 text-label-lg">{n}</span>
                <span className={['text-label-md', c].join(' ')}>{s}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppFrame>
  );
}

/* ---------- Chat list, Join bar, floating call ---------- */

function JoinBar() {
  return (
    <div
      role="status"
      className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-online-tint px-gutter-md py-2 text-label-lg text-on-online-tint"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="size-2 shrink-0 rounded-full bg-online" />
        <span className="truncate">Call is live in #developers · 3 people</span>
      </span>
      <Button variant="success" size="sm" icon="videocam">
        Join
      </Button>
    </div>
  );
}

const channelDot = (s: SectionId | 'company') =>
  s === 'company' ? (
    <span className="size-2 rounded-full bg-on-surface-variant" aria-hidden />
  ) : (
    <SectionDot section={s} />
  );

function ChatListScreen({ floating = false }: { floating?: boolean }) {
  return (
    <>
      {floating ? null : <JoinBar />}
      <AppFrame
        me={founder}
        title="Preview"
        tone="founders"
        plannedNav
        hero={<h1 className="text-display-sm lg:text-display-lg">Chat</h1>}
      >
        <h2 className="pb-2 text-label-md text-on-surface-variant">Channels</h2>
        <ul className="divide-y divide-outline-variant border-y border-outline-variant">
          {CHANNELS.map((c) => (
            <li key={c.name}>
              <a href="#" className="flex items-center gap-3 py-3 hover:bg-surface-low">
                {channelDot(c.section)}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-label-lg">
                    #{c.name}
                    {c.live ? (
                      <span className="flex items-center gap-1 text-label-md text-on-online-tint">
                        <Icon name="videocam" size={14} />
                        Live
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-label-md text-on-surface-variant">{c.last}</span>
                </span>
                {c.unread ? (
                  <span
                    className="min-w-5 rounded-full bg-primary px-1.5 text-center text-label-md text-on-primary tabular"
                    aria-label={`${c.unread} unread`}
                  >
                    {c.unread}
                  </span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-gutter-lg flex items-center justify-between pb-2">
          <h2 className="text-label-md text-on-surface-variant">Direct messages</h2>
          <Button variant="text" size="sm" icon="add">
            New message
          </Button>
        </div>
        <ul className="divide-y divide-outline-variant border-y border-outline-variant">
          {DMS.map((d) => (
            <li key={d.name}>
              <a href="#" className="flex items-center gap-3 py-3 hover:bg-surface-low">
                <span className="relative">
                  <Avatar name={d.name} section={d.section} />
                  {d.online ? (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface bg-online"
                      aria-label="Online"
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-label-lg">{d.name}</span>
                  <span className="block truncate text-label-md text-on-surface-variant">{d.last}</span>
                </span>
                {d.unread ? (
                  <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-label-md text-on-primary tabular">
                    {d.unread}
                  </span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
      </AppFrame>
      {floating ? <FloatingCall /> : null}
    </>
  );
}

function FloatingCall() {
  return (
    <div
      role="region"
      aria-label="Call in #developers"
      className="fixed right-gutter-md bottom-24 z-40 w-56 overflow-hidden rounded-md border-2 border-developers bg-founders text-on-founders shadow-2xl lg:right-gutter-xl lg:bottom-gutter-xl lg:w-72"
    >
      <div className="flex aspect-video items-center justify-center bg-[#23242a]">
        <Avatar name="Rohan Kulkarni" section="developers" size={40} />
      </div>
      <div className="flex items-center justify-between gap-2 p-2">
        <span className="min-w-0 truncate text-label-md">Rohan K. · Speaking</span>
        <span className="flex gap-1">
          <button
            type="button"
            aria-label="Mute"
            className="flex size-9 items-center justify-center rounded-full bg-white/10"
          >
            <Icon name="mic" size={18} />
          </button>
          <button
            type="button"
            aria-label="Leave call"
            className="flex size-9 items-center justify-center rounded-full bg-blocker"
          >
            <Icon name="call_end" size={18} />
          </button>
        </span>
      </div>
    </div>
  );
}

/* ---------- More ---------- */

function MoreScreen({ me }: { me: Me }) {
  const items: [string, string, Parameters<typeof Icon>[0]['name']][] = [
    ['Calendar', 'Team events, deadlines and holidays', 'event'],
    ['My clients', 'Projects you’re building', 'business_center'],
    ['My section', 'Developers today', 'group'],
    ['Your account', 'Password and sign-in', 'person'],
  ];
  return (
    <AppFrame
      me={me}
      title="Preview"
      tone={me.section}
      plannedNav
      hero={
        <div className="flex items-center gap-3">
          <Avatar name={me.name} section={me.section} size={40} />
          <div>
            <h1 className="text-title-lg">{me.name}</h1>
            <p className="text-label-md opacity-85">Developer · {me.email}</p>
          </div>
        </div>
      }
    >
      <ul className="divide-y divide-outline-variant border-y border-outline-variant">
        {items.map(([t, d, i]) => (
          <li key={t}>
            <a href="#" className="flex min-h-16 items-center gap-3 py-3 hover:bg-surface-low">
              <Icon name={i} size={24} className="text-on-surface-variant" />
              <span className="flex-1">
                <span className="block text-label-lg">{t}</span>
                <span className="block text-label-md text-on-surface-variant">{d}</span>
              </span>
              <Icon name="chevron_right" className="text-on-surface-variant" />
            </a>
          </li>
        ))}
      </ul>
      <Button variant="secondary" icon="logout" className="mt-gutter-lg w-full sm:w-auto">
        Sign out
      </Button>
    </AppFrame>
  );
}
