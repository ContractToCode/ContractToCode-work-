import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { SECTIONS, type SectionId } from '@hub/shared/roles.ts';
import { METRICS, UPDATE_DUE_IST, istDate, isIsoDate } from '@hub/shared/updates.ts';
import type { Dashboard, DashboardGroup, Me, NotPosted, UpdateEntry } from '@hub/shared/types.ts';
import { AppFrame, HeroChip } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Avatar, SectionBadge } from '../../components/Identity.tsx';
import { Banner, EmptyState, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { formatDay, istTime, relativeIst } from '../../lib/format.ts';
import { introDue, playDashboardIntro, preloadGsap } from '../../motion/moments.ts';
import { dashboardDay, useDashboard, useGrid, useMyUpdate, useMarkSeenOn } from '../updates/api.ts';
import { ReplyComposer, ReplyList, firstName } from '../updates/Replies.tsx';
import { PostingGrid } from './PostingGrid.tsx';
import { DiscussInChat } from '../chat/Discuss.tsx';
import { CallUsageWarning } from '../calls/Usage.tsx';

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "16 calls · 4 leads · 1 closed" — only the numbers someone actually reported. */
function metricLine(metrics: Record<string, number>, section: SectionId): string {
  const defs = section === 'bde' ? METRICS.bde : section === 'developers' ? METRICS.developer : [];
  return defs
    .filter((d) => (metrics[d.key] ?? 0) > 0)
    .map((d) => `${num(metrics[d.key]!)} ${d.unit}`)
    .join(' · ');
}

const sectionShort = (s: SectionId) => (s === 'developers' ? 'Dev' : SECTIONS[s].short);

export function DashboardPage({ me }: { me: Me }) {
  const [params, setParams] = useSearchParams();
  const today = istDate();
  const date = dashboardDay(params);
  const dash = useDashboard(date);
  const grid = useGrid(date);
  const [exported, setExported] = useState<string | null>(null);
  const dateId = useId();

  // Opening this page reads the notifications that point here (replies to you / answers to your replies).
  useMarkSeenOn('/dashboard');

  // GSAP first-load-of-the-day moment: only if GSAP is already loaded when the data arrives.
  const root = useRef<HTMLDivElement>(null);
  const gsap = useRef<Awaited<ReturnType<typeof preloadGsap>> | null>(null);
  useEffect(() => {
    if (introDue()) void preloadGsap().then((g) => (gsap.current = g));
  }, []);
  // Drawn in small slices (a long list on a slow phone would otherwise block taps).
  const d = useDeferredValue(dash.data);
  const days = useDeferredValue(grid.data);
  const ready = Boolean(d && !dash.isPlaceholderData);
  useEffect(() => {
    if (ready) playDashboardIntro(root.current, gsap.current);
  }, [ready]);

  const isToday = date === today;
  const setDate = (value: string) => {
    setExported(null);
    if (!isIsoDate(value) || value > today) return;
    setParams(value === today ? {} : { date: value }, { replace: true });
  };

  return (
    <AppFrame
      me={me}
      title="Founder dashboard"
      tone="founders"
      heroSize="roomy"
      hero={
        <>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <HeroChip tone="founders">Founders</HeroChip>
              <span className="text-label-md text-outline">{formatDay(date, 'full')}</span>
            </div>
            <h1 className="text-display-sm text-balance lg:text-display-lg" data-intro>
              {d ? (
                headline(d, isToday)
              ) : (
                <>
                  <span className="sr-only">Founder dashboard</span>
                  {/* Same length as the real line, so nothing below moves when it arrives. */}
                  <span aria-hidden="true" className="invisible">
                    0 of 00 people have posted today
                  </span>
                </>
              )}
            </h1>
            {d ? <ProgressBar d={d} /> : dash.isError ? null : <div aria-hidden="true" className="h-8 lg:hidden" />}
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label htmlFor={dateId} className="sr-only">
              Show day
            </label>
            <div className="relative">
              <Icon name="calendar_today" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-outline" />
              <input
                id={dateId}
                type="date"
                value={date}
                max={today}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-11 rounded-base border border-outline bg-transparent py-2 pr-3 pl-10 text-label-lg text-on-founders [color-scheme:dark] hover:border-on-founders"
              />
            </div>
            <a
              href={`/api/dashboard/export.csv?date=${date}`}
              download
              onClick={() =>
                d &&
                setExported(
                  `Prepared CSV summary for ${formatDay(date, 'full').replace(/^\w+, /, '')} (${d.posted} update${d.posted === 1 ? '' : 's'}, ${d.blockers.length} blocker${d.blockers.length === 1 ? '' : 's'}).`,
                )
              }
              className="inline-flex min-h-11 items-center gap-2 rounded-base bg-surface px-4 py-2.5 text-label-lg text-on-surface hover:bg-surface-mid"
            >
              <Icon name="download" size={18} />
              Export CSV
            </a>
            <MyUpdateLink />
            {/* Clients and Calendar are one tap away on the phone dashboard (owner's decision). */}
            <Link to="/leads?view=clients" className={phoneLink}>
              <Icon name="business_center" size={18} />
              Clients
            </Link>
            <Link to="/calendar" className={phoneLink}>
              <Icon name="event" size={18} />
              Calendar
            </Link>
          </div>
        </>
      }
    >
      <div ref={root} className="flex flex-col gap-gutter-lg">
        <CallUsageWarning />
        {exported ? (
          <Banner tone="success" onDismiss={() => setExported(null)}>
            {exported}
          </Banner>
        ) : null}
        {dash.isError ? (
          <ErrorState message={dash.error.message} onRetry={() => void dash.refetch()} />
        ) : !d ? (
          <RowSkeleton rows={6} />
        ) : d.total === 0 || (d.total === 1 && d.progress[0]?.person.id === me.id) ? (
          <EmptyState
            icon="group"
            title="It’s just you so far"
            action={
              <Link to="/people" className="inline-flex min-h-11 items-center gap-2 rounded-base bg-primary px-4 text-label-lg text-on-primary hover:opacity-90">
                <Icon name="person_add" size={18} />
                Add people
              </Link>
            }
          >
            Add your team on the People page. Their daily updates will appear here.
          </EmptyState>
        ) : (
          <div className={['grid grid-cols-1 gap-gutter-xl lg:grid-cols-12', dash.isPlaceholderData ? 'opacity-60' : ''].join(' ')} aria-busy={dash.isPlaceholderData}>
            <div className="flex flex-col gap-section lg:col-span-7">
              <Blockers entries={d.blockers} />
              <div className="flex flex-col gap-section lg:hidden">
                <NotPostedList items={d.notPosted} isToday={isToday} />
              </div>
              {d.groups.map((g) => (
                <Group key={g.section} group={g} />
              ))}
            </div>
            <aside aria-label="Who hasn’t posted and posting history" className="flex flex-col gap-section lg:col-span-5 lg:border-l lg:border-outline-variant lg:pl-gutter-xl">
              <div className="hidden lg:block">
                <NotPostedList items={d.notPosted} isToday={isToday} />
              </div>
              <section aria-labelledby="grid-title" data-intro>
                <div className="flex items-baseline justify-between pb-3">
                  <h2 id="grid-title" className="text-title-lg">
                    14-day posting grid
                  </h2>
                  {days ? (
                    <span className="text-label-md text-on-surface-variant tabular">
                      {formatDay(days.from, 'dayMonth')} – {formatDay(days.to, 'dayMonth')}
                    </span>
                  ) : null}
                </div>
                {grid.isError ? (
                  <ErrorState message={grid.error.message} onRetry={() => void grid.refetch()} />
                ) : days ? (
                  <PostingGrid grid={days} today={today} />
                ) : (
                  <RowSkeleton rows={4} />
                )}
              </section>
            </aside>
          </div>
        )}
      </div>
    </AppFrame>
  );
}

function headline(d: Dashboard, isToday: boolean): string {
  const people = d.total === 1 ? 'person' : 'people';
  if (isToday) return `${d.posted} of ${d.total} ${people} ${d.total === 1 ? 'has' : 'have'} posted today`;
  return `${d.posted} of ${d.total} ${people} posted on ${formatDay(d.date, 'dayMonth')}`;
}

/** Mobile progress (screen 10): one dash per person, section colour if posted, red for a blocker. */
function ProgressBar({ d }: { d: Dashboard }) {
  const bySection = d.groups.map((g) => `${sectionShort(g.section)} ${g.posted}/${g.members}`).join(' · ');
  const dash: Record<SectionId, string> = { founders: 'bg-on-founders', bde: 'bg-bde', developers: 'bg-developers' };
  return (
    <div className="flex flex-col gap-2 lg:hidden">
      <div className="flex gap-1" aria-hidden="true">
        {d.progress.map((p) => (
          <span
            key={p.person.id}
            className={['h-1 flex-1 rounded-full', p.state === 'none' ? 'bg-white/20' : p.state === 'blocker' ? 'bg-blocker' : dash[p.person.section]].join(' ')}
          />
        ))}
      </div>
      <p className="flex justify-between gap-2 text-label-md text-outline">
        <span>{bySection}</span>
        <span>
          {d.blockers.length} blocker{d.blockers.length === 1 ? '' : 's'}
        </span>
      </p>
    </div>
  );
}

const phoneLink =
  'inline-flex min-h-11 items-center gap-2 rounded-base border border-outline px-3 text-label-lg text-on-founders hover:bg-white/10 lg:hidden';

/** Founders' own update is one tap away on the phone dashboard (owner's decision). */
function MyUpdateLink() {
  const mine = useMyUpdate();
  const posted = mine.data?.status === 'posted';
  return (
    <Link
      to="/my-day"
      className={phoneLink}
    >
      <Icon name={posted ? 'check_circle' : 'edit'} size={18} />
      My update
      {mine.data ? (posted ? ' · posted' : ' · not posted') : <span className="invisible"> · not posted</span>}
    </Link>
  );
}

function UpdateMeta({ e, showSection = false }: { e: UpdateEntry; showSection?: boolean }) {
  return (
    <span className="text-label-md text-on-surface-variant">
      {showSection ? `${SECTIONS[e.person.section].short} · ` : ''}
      <span className="tabular">{istTime(e.postedAt)} IST</span>
    </span>
  );
}

function Blockers({ entries }: { entries: UpdateEntry[] }) {
  return (
    <section aria-labelledby="blockers-title" data-intro>
      <div className="flex items-baseline justify-between border-b-2 border-blocker pb-3">
        <h2 id="blockers-title" className="flex items-center gap-2 text-title-lg">
          <span className="size-2.5 rounded-full bg-blocker" aria-hidden="true" />
          Blockers ({entries.length})
        </h2>
        {entries.length ? <span className="text-label-md text-on-blocker-tint">Needs founder unblock</span> : null}
      </div>
      {entries.length === 0 ? (
        <p className="border-b border-outline-variant py-gutter-md text-body-md text-on-surface-variant">Nobody is stuck.</p>
      ) : (
        <ul className="divide-y divide-outline-variant border-b border-outline-variant">
          {entries.map((e) => (
            <BlockerRow key={e.id} e={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

function BlockerRow({ e }: { e: UpdateEntry }) {
  const [replying, setReplying] = useState(false);
  return (
    <li id={`blocker-${e.id}`} tabIndex={-1} className="scroll-mt-24 py-gutter-md outline-none">
      <div className="flex gap-3">
        <Avatar name={e.person.name} section={e.person.section} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
              <span className="text-label-lg">{e.person.name}</span>
              <UpdateMeta e={e} showSection />
            </p>
            {!replying ? (
              <Button variant="secondary" size="sm" icon="reply" onClick={() => setReplying(true)} aria-label={`Reply to ${e.person.name}`}>
                Reply
              </Button>
            ) : null}
          </div>
          <p className="mt-1 text-body-lg break-words whitespace-pre-wrap">{e.blockers}</p>
          <ReplyList replies={e.replies} label={`Replies to ${e.person.name}`} />
          {replying ? (
            <ReplyComposer updateId={e.id} to={e.person.name} onClose={() => setReplying(false)} />
          ) : (
            <DiscussInChat updateId={e.id} person={e.person.name} section={e.person.section} />
          )}
        </div>
      </div>
    </li>
  );
}

const chipFor: Partial<Record<string, string>> = { closed: 'bg-bde-tint text-on-bde-tint', hours: 'bg-developers-tint text-on-developers-tint' };
const rule: Record<SectionId, string> = { founders: 'border-founders', bde: 'border-bde', developers: 'border-developers' };

function Group({ group: g }: { group: DashboardGroup }) {
  const defs = g.section === 'bde' ? METRICS.bde : g.section === 'developers' ? METRICS.developer : [];
  const stripDefs = defs.filter((m) => !chipFor[m.key]).slice(0, 4);
  return (
    <section aria-label={`${SECTIONS[g.section].short}: ${g.posted} of ${g.members} posted`} data-intro>
      <div className={['flex flex-wrap items-center justify-between gap-2 border-b-2 pb-3', rule[g.section]].join(' ')}>
        <div className="flex items-center gap-3">
          <SectionBadge section={g.section} />
          <span className="text-label-md text-on-surface-variant">
            {g.posted} of {g.members} posted
          </span>
        </div>
        {defs.length ? (
          <p className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 text-label-md tabular">
            {defs.map((m) => {
              const v = num(g.totals[m.key] ?? 0);
              const chip = chipFor[m.key];
              return chip ? (
                <span key={m.key} className={['rounded-sm px-2 py-0.5', chip].join(' ')}>
                  {v} {m.unit}
                </span>
              ) : (
                <span key={m.key} className="hidden sm:inline">
                  {v} {m.unit}
                </span>
              );
            })}
          </p>
        ) : null}
      </div>
      {stripDefs.length ? (
        <dl className="grid grid-cols-4 divide-x divide-outline-variant border-b border-outline-variant bg-surface-low sm:hidden">
          {stripDefs.map((m) => (
            <div key={m.key} className="flex flex-col-reverse items-center py-3">
              <dt className="text-label-md text-on-surface-variant">{m.label.replace(/ (finished|fixed)$/, '').replace('New leads', 'Leads').replace('Code reviews', 'Reviews')}</dt>
              <dd className="text-headline-md tabular">{num(g.totals[m.key] ?? 0)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {g.updates.length === 0 ? (
        <p className="border-b border-outline-variant py-gutter-md text-body-md text-on-surface-variant">
          Nobody in {SECTIONS[g.section].short} has posted yet.
        </p>
      ) : (
        <ul className="divide-y divide-outline-variant border-b border-outline-variant">
          {g.updates.map((e) => (
            <GroupRow key={e.id} e={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

function GroupRow({ e }: { e: UpdateEntry }) {
  const [replying, setReplying] = useState(false);
  const line = metricLine(e.metrics, e.person.section);
  return (
    <li className="flex gap-3 py-gutter-md">
      <Avatar name={e.person.name} section={e.person.section} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="flex items-baseline gap-2">
            <span className="text-label-lg">{e.person.name}</span>
            <UpdateMeta e={e} />
          </p>
          {line ? <span className="text-label-md text-on-surface-variant tabular">{line}</span> : null}
        </div>
        <p className="mt-1 text-body-lg break-words whitespace-pre-wrap">{e.done}</p>
        {e.next ? <p className="mt-1 text-label-md break-words text-on-surface-variant">Next: {e.next}</p> : null}
        {e.blockers ? (
          // The blocker and its reply thread are shown once, under Blockers.
          <a href={`#blocker-${e.id}`} className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-label-md text-on-blocker-tint underline-offset-4 hover:underline">
            <span className="size-2 rounded-full bg-blocker" aria-hidden="true" />
            Has a blocker{e.replies.length ? ` · ${e.replies.length} repl${e.replies.length === 1 ? 'y' : 'ies'}` : ''} — see Blockers
          </a>
        ) : (
          <>
            <ReplyList replies={e.replies} label={`Replies to ${e.person.name}`} />
            {replying ? (
              <ReplyComposer updateId={e.id} to={e.person.name} onClose={() => setReplying(false)} />
            ) : (
              <div className="flex flex-wrap gap-x-2">
                <Button variant="text" size="sm" icon="reply" className="mt-1 min-h-9" onClick={() => setReplying(true)} aria-label={`Reply to ${firstName(e.person.name)}`}>
                  Reply
                </Button>
                <DiscussInChat updateId={e.id} person={e.person.name} section={e.person.section} />
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function NotPostedList({ items, isToday }: { items: NotPosted[]; isToday: boolean }) {
  return (
    <section aria-labelledby="not-posted-title" data-intro>
      <div className="flex items-baseline justify-between border-b border-outline-variant pb-3">
        <h2 id="not-posted-title" className="text-title-lg">
          {isToday ? 'Who hasn’t posted yet' : 'Who didn’t post'} ({items.length})
        </h2>
        {isToday ? <span className="text-label-md text-on-surface-variant">Due {UPDATE_DUE_IST} IST</span> : null}
      </div>
      {items.length === 0 ? (
        <p className="border-b border-outline-variant py-gutter-md text-body-md text-on-surface-variant">Everyone has posted.</p>
      ) : (
        <ul className="divide-y divide-outline-variant border-b border-outline-variant">
          {items.map((n) => (
            <li key={n.person.id} className="flex items-center gap-3 py-3">
              <Avatar name={n.person.name} section={n.person.section} size={40} />
              <div className="min-w-0">
                <p className="truncate text-label-lg">{n.person.name}</p>
                <p className="text-label-md text-on-surface-variant">
                  {SECTIONS[n.person.section].short} ·{' '}
                  {n.pendingFirstLogin ? (
                    'Hasn’t signed in yet'
                  ) : n.online ? (
                    <span className="text-on-online-tint">Online</span>
                  ) : n.lastSeenAt ? (
                    `Last seen ${relativeIst(n.lastSeenAt).replace('Today, ', '')}`
                  ) : (
                    'Not seen yet'
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
