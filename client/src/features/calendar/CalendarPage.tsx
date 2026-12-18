import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CALENDAR_IDS, canSeeCalendar, canWriteCalendar } from '@hub/shared/roles.ts';
import { addDays, dateRange, istDate } from '@hub/shared/updates.ts';
import type { CalendarEvent, CalendarMarker, Me } from '@hub/shared/types.ts';
import { CALENDAR_LABEL } from '@hub/shared/work.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Button, IconButton } from '../../components/Button.tsx';
import { ErrorState } from '../../components/Feedback.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Modal } from '../../components/Modal.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { formatDay } from '../../lib/format.ts';
import { useEvents } from './api.ts';
import { useChannels } from '../chat/api.ts';
import { useActiveCalls } from '../calls/api.ts';
import { callPlace, callTitle } from '../calls/parts.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { EventDialog } from './EventDialog.tsx';
import {
  addMonths,
  chipTone,
  dotTone,
  endMinutes,
  eventDays,
  hhmm,
  isTimedOn,
  istMinutes,
  lanes,
  markerLabel,
  monthTitle,
  shortWeekday,
  startOfMonth,
  startOfWeek,
  timeRange,
  type Layer,
} from './time.ts';

type View = 'day' | 'week' | 'month';
const FIRST_HOUR = 8;
const LAST_HOUR = 20; // grid shows 08:00–21:00
const HOUR_PX = 64;

function useNowMinutes() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return { today: istDate(now), minutes: istMinutes(new Date(now).toISOString()) };
}

/** Screens 9 and 13: week/day/month with team calendars, deadlines & blockers, holidays, new event. */
export function CalendarPage({ me }: { me: Me }) {
  const now = useNowMinutes();
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(now.today);
  const layers: Layer[] = [...CALENDAR_IDS.filter((c) => canSeeCalendar(me, c)), 'markers'];
  const [hidden, setHidden] = useState<Set<Layer>>(() => new Set());
  const [selected, setSelected] = useState<CalendarEvent | null>(null);
  const [editing, setEditing] = useState<{ event: CalendarEvent | null; date: string; time?: string } | null>(null);
  const writable = CALENDAR_IDS.filter((c) => canWriteCalendar(me, c));

  // Phones always use the day list with a week strip (screen 13); the range follows the desktop view otherwise.
  const range = useMemo(() => {
    if (view === 'day') return { from: startOfWeek(anchor), to: addDays(startOfWeek(anchor), 6) };
    if (view === 'week') return { from: startOfWeek(anchor), to: addDays(startOfWeek(anchor), 6) };
    const first = startOfWeek(startOfMonth(anchor));
    return { from: first, to: addDays(first, 41) };
  }, [view, anchor]);
  const q = useEvents(range.from, range.to);
  const events = (q.data?.events ?? []).filter((e) => !hidden.has(e.calendar));
  const markers = hidden.has('markers') ? [] : (q.data?.markers ?? []);
  const counts = (l: Layer) =>
    l === 'markers' ? (q.data?.markers.length ?? 0) : (q.data?.events.filter((e) => e.calendar === l).length ?? 0);

  const step = (dir: 1 | -1) =>
    setAnchor((a) => (view === 'month' ? addMonths(a, dir) : addDays(a, view === 'week' ? 7 * dir : dir)));
  const newEvent = (date = anchor, time?: string) => setEditing({ event: null, date, time });

  const dayData = (d: string) => ({
    allDay: events.filter((e) => !isTimedOn(e) && eventDays(e).includes(d)),
    timed: events.filter((e) => isTimedOn(e) && eventDays(e)[0] === d),
    markers: markers.filter((m) => m.date === d),
  });

  return (
    <AppFrame
      me={me}
      title="Calendar"
      tone="founders"
      heroMobileOnly
      bleed
      hero={
        <MobileHeader
          anchor={anchor}
          today={now.today}
          setAnchor={setAnchor}
          canAdd={writable.length > 0}
          onAdd={() => newEvent(anchor)}
          dots={(d) => {
            const x = dayData(d);
            return [...new Set([...x.allDay, ...x.timed].map((e) => e.calendar as Layer).concat(x.markers.length ? ['markers'] : []))];
          }}
        />
      }
    >
      <div className="lg:flex lg:min-h-[calc(100dvh-4rem)]">
        <aside className="hidden w-72 shrink-0 flex-col gap-gutter-xl border-r border-outline-variant bg-surface-low p-gutter-lg lg:flex">
          <MiniMonth key={startOfMonth(anchor)} anchor={anchor} today={now.today} onPick={(d) => setAnchor(d)} />
          <fieldset>
            <legend className="mb-3 text-label-md text-on-surface-variant">Team calendars</legend>
            <ul className="flex flex-col gap-1">
              {layers.map((l) => (
                <li key={l}>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={!hidden.has(l)}
                      onChange={(e) =>
                        setHidden((h) => {
                          const n = new Set(h);
                          if (e.target.checked) n.delete(l);
                          else n.add(l);
                          return n;
                        })
                      }
                      className="size-4 accent-primary"
                    />
                    <span aria-hidden="true" className={['size-2.5 rounded-full', dotTone[l]].join(' ')} />
                    <span className="flex-1 text-label-lg">{l === 'markers' ? 'Deadlines & Blockers' : CALENDAR_LABEL[l]}</span>
                    <span className="text-label-md text-on-surface-variant tabular">{counts(l)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <InCallsNow />
        </aside>

        <div className="min-w-0 flex-1">
          {/* Desktop header (screen 9) */}
          <div className="hidden flex-wrap items-center justify-between gap-gutter-md border-b border-outline-variant px-gutter-lg py-gutter-md lg:flex">
            <div className="flex items-center gap-gutter-md">
              <h1 className="text-headline-lg">{monthTitle(anchor)}</h1>
              <div className="flex items-center rounded-base border border-outline-variant">
                <IconButton icon="chevron_left" label={`Previous ${view}`} onClick={() => step(-1)} />
                <button
                  type="button"
                  onClick={() => setAnchor(now.today)}
                  className="min-h-9 border-x border-outline-variant px-3.5 text-label-md hover:bg-surface-low"
                >
                  Today
                </button>
                <IconButton icon="chevron_right" label={`Next ${view}`} onClick={() => step(1)} />
              </div>
            </div>
            <div className="flex items-center gap-gutter-md">
              <Segmented
                label="Calendar view"
                value={view}
                onChange={setView}
                options={[
                  { value: 'day', label: 'Day' },
                  { value: 'week', label: 'Week' },
                  { value: 'month', label: 'Month' },
                ]}
              />
              {writable.length ? (
                <Button icon="add" onClick={() => newEvent()}>
                  New event
                </Button>
              ) : null}
            </div>
          </div>

          {q.isError ? (
            <div className="page py-gutter-lg">
              <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
            </div>
          ) : (
            <>
              <div className="hidden lg:block" aria-busy={q.isPending}>
                {view === 'month' ? (
                  <MonthGrid
                    from={range.from}
                    anchor={anchor}
                    today={now.today}
                    dayData={dayData}
                    onOpen={setSelected}
                    onDay={(d) => {
                      setAnchor(d);
                      setView('day');
                    }}
                  />
                ) : (
                  <TimeGrid
                    days={view === 'week' ? dateRange(range.from, range.to) : [anchor]}
                    today={now.today}
                    nowMinutes={now.minutes}
                    dayData={dayData}
                    onOpen={setSelected}
                    onSlot={writable.length ? newEvent : undefined}
                  />
                )}
              </div>
              <div className="lg:hidden">
                <DayList
                  day={anchor}
                  today={now.today}
                  nowMinutes={now.minutes}
                  data={dayData(anchor)}
                  loading={q.isPending}
                  onOpen={setSelected}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <EventInspector
        event={selected}
        onClose={() => setSelected(null)}
        onEdit={(e) => {
          setSelected(null);
          setEditing({ event: e, date: eventDays(e)[0]! });
        }}
      />
      <EventDialog me={me} state={editing} writable={writable} onClose={() => setEditing(null)} />
    </AppFrame>
  );
}

/** Screen 9: who is in a call now (only calls you can join). */
function InCallsNow() {
  const { data } = useActiveCalls();
  if (!data?.enabled) return null;
  return (
    <section aria-labelledby="in-calls" className="border-t border-outline-variant pt-gutter-lg">
      <h2 id="in-calls" className="mb-3 text-label-md text-on-surface-variant">
        In calls right now
      </h2>
      {data.calls.length ? (
        <ul className="flex flex-col gap-1">
          {data.calls.map((c) => {
            const first = c.people[0]!;
            const names = c.people.slice(0, 3).map((p) => p.name.split(' ')[0]);
            const rest = c.people.length - names.length;
            return (
              <li key={c.channelId}>
                <Link
                  to={`/call/${c.channelId}`}
                  className="-mx-2 flex min-h-12 items-center gap-3 rounded-sm px-2 py-1 hover:bg-surface-mid"
                >
                  <Avatar name={first.name} section={first.section} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-label-lg">
                      {names.join(', ')}
                      {rest ? ` +${rest}` : ''}
                    </span>
                    <span className="block truncate text-label-md text-on-surface-variant">
                      <span className="sr-only">Call </span>
                      {callTitle(c)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-body-md text-on-surface-variant">No one right now.</p>
      )}
    </section>
  );
}

/** The call for an event: the channel with the same people as its calendar. */
function EventCall({ event }: { event: CalendarEvent }) {
  const channels = useChannels().data?.channels;
  const enabled = useActiveCalls().data?.enabled;
  const c = channels?.find((x) =>
    event.calendar === 'company' ? x.kind === 'company' : x.kind === 'section' && x.section === event.calendar,
  );
  if (!enabled || !c || event.allDay) return null;
  return (
    <Link
      to={`/call/${c.id}`}
      className="inline-flex min-h-11 items-center gap-2 rounded-base bg-online px-4 text-label-lg text-on-online hover:bg-[#166534]"
    >
      <Icon name="videocam" size={18} />
      Join call<span className="sr-only"> {callPlace(c)}</span>
    </Link>
  );
}

type DayData = { allDay: CalendarEvent[]; timed: CalendarEvent[]; markers: CalendarMarker[] };

function MobileHeader({
  anchor,
  today,
  setAnchor,
  canAdd,
  onAdd,
  dots,
}: {
  anchor: string;
  today: string;
  setAnchor: (d: string) => void;
  canAdd: boolean;
  onAdd: () => void;
  dots: (d: string) => Layer[];
}) {
  const week = dateRange(startOfWeek(anchor), addDays(startOfWeek(anchor), 6));
  return (
    <div className="flex w-full flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-headline-lg">{monthTitle(anchor)}</h1>
        {canAdd ? (
          <Button variant="on-dark" size="sm" icon="add" onClick={onAdd}>
            Event
          </Button>
        ) : null}
      </div>
      <div className="flex items-center gap-1">
        <IconButton icon="chevron_left" label="Previous week" onClick={() => setAnchor(addDays(anchor, -7))} className="text-on-founders! hover:text-on-surface!" />
        <ol className="grid flex-1 grid-cols-7 gap-1">
          {week.map((d) => {
            const active = d === anchor;
            const layers = dots(d);
            return (
              <li key={d}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAnchor(d)}
                  className={[
                    'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-sm text-label-md',
                    active ? 'bg-surface text-on-surface' : 'text-outline hover:text-on-founders',
                  ].join(' ')}
                >
                  <span className="sr-only">
                    {formatDay(d)}
                    {d === today ? ' (today)' : ''}
                    {layers.length ? ', has events' : ''}
                  </span>
                  <span aria-hidden="true">{shortWeekday(d).slice(0, 1)}</span>
                  <span aria-hidden="true" className={['tabular', d === today && !active ? 'font-bold text-on-founders' : ''].join(' ')}>
                    {Number(d.slice(8))}
                  </span>
                  <span className="flex h-1.5 gap-0.5" aria-hidden="true">
                    {layers.slice(0, 3).map((l) => (
                      <span key={l} className={['size-1.5 rounded-full', dotTone[l]].join(' ')} />
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <IconButton icon="chevron_right" label="Next week" onClick={() => setAnchor(addDays(anchor, 7))} className="text-on-founders! hover:text-on-surface!" />
      </div>
    </div>
  );
}

function MiniMonth({ anchor, today, onPick }: { anchor: string; today: string; onPick: (d: string) => void }) {
  // Remounted (key) when the selected day moves to another month, so it follows the main view.
  const [month, setMonth] = useState(startOfMonth(anchor));
  const first = startOfWeek(month);
  const days = dateRange(first, addDays(first, 41)).filter((d, i) => i < 35 || d.slice(0, 7) === month.slice(0, 7));
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-title-md">{monthTitle(month)}</h2>
        <div className="flex">
          <IconButton icon="chevron_left" label="Previous month" onClick={() => setMonth(addMonths(month, -1))} />
          <IconButton icon="chevron_right" label="Next month" onClick={() => setMonth(addMonths(month, 1))} />
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-label-md">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <span key={i} aria-hidden="true" className="py-1 text-on-surface-variant">
            {d}
          </span>
        ))}
        {days.map((d) =>
          d.slice(0, 7) !== month.slice(0, 7) ? (
            <span key={d} />
          ) : (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              aria-label={formatDay(d, 'full')}
              aria-current={d === today ? 'date' : undefined}
              className={[
                'mx-auto flex size-8 items-center justify-center rounded-full tabular',
                d === anchor ? 'bg-founders font-semibold text-on-founders' : d === today ? 'font-bold text-on-surface' : 'hover:bg-surface-mid',
              ].join(' ')}
            >
              {Number(d.slice(8))}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

function Chip({
  layer,
  title,
  onClick,
  to,
}: {
  layer: Layer;
  title: string;
  onClick?: () => void;
  to?: string;
}) {
  const cls = ['block w-full truncate rounded-sm px-2 py-1 text-left text-label-md', chipTone[layer]].join(' ');
  return to ? (
    <Link to={to} className={cls} title={title}>
      {title}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} title={title}>
      {title}
    </button>
  );
}

function TimeGrid({
  days,
  today,
  nowMinutes,
  dayData,
  onOpen,
  onSlot,
}: {
  days: string[];
  today: string;
  nowMinutes: number;
  dayData: (d: string) => DayData;
  onOpen: (e: CalendarEvent) => void;
  onSlot: ((date: string, time: string) => void) | undefined;
}) {
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  const cols = `4.5rem repeat(${days.length}, minmax(0, 1fr))`;
  const clamp = (m: number) => Math.min(Math.max(m, FIRST_HOUR * 60), (LAST_HOUR + 1) * 60);
  return (
    <div>
      <div className="grid border-b border-outline-variant" style={{ gridTemplateColumns: cols }}>
        <div className="border-r border-outline-variant px-3 py-3 text-right text-label-md text-on-surface-variant">IST</div>
        {days.map((d) => (
          <div
            key={d}
            className={[
              'flex items-center justify-center gap-1.5 border-r border-outline-variant py-3 text-label-md tabular last:border-r-0',
              d === today ? 'font-semibold text-on-surface' : 'text-on-surface-variant',
            ].join(' ')}
          >
            {shortWeekday(d)}{' '}
            {d === today ? (
              <span className="inline-flex size-7 items-center justify-center rounded-full bg-founders text-on-founders">
                {Number(d.slice(8))}
              </span>
            ) : (
              Number(d.slice(8))
            )}
          </div>
        ))}
      </div>
      <div className="grid border-b border-outline-variant bg-surface-low" style={{ gridTemplateColumns: cols }}>
        <div className="border-r border-outline-variant px-3 py-2 text-right text-label-md text-on-surface-variant">all-day</div>
        {days.map((d) => {
          const x = dayData(d);
          return (
            <div key={d} className="flex min-h-12 flex-col gap-1 border-r border-outline-variant p-1 last:border-r-0">
              {x.allDay.map((e) => (
                <Chip key={e.id} layer={e.calendar} title={e.title} onClick={() => onOpen(e)} />
              ))}
              {x.markers.map((m, i) => (
                <Chip key={`m${i}`} layer="markers" title={`${markerLabel(m)} · ${m.title}`} to={m.link} />
              ))}
            </div>
          );
        })}
      </div>
      <div className="grid" style={{ gridTemplateColumns: cols }}>
        <div className="border-r border-outline-variant">
          {hours.map((h) => (
            <div key={h} className="h-16 px-3 pt-1 text-right text-label-md text-on-surface-variant tabular">
              {hhmm(h * 60)}
            </div>
          ))}
        </div>
        {days.map((d) => {
          const x = dayData(d);
          return (
            <div key={d} className={['relative border-r border-outline-variant last:border-r-0', d === today ? 'bg-surface-low/60' : ''].join(' ')}>
              {hours.map((h) => (
                <div key={h} className="h-16 border-b border-outline-variant">
                  {onSlot ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      onClick={() => onSlot(d, hhmm(h * 60))}
                      className="size-full hover:bg-surface-low"
                    />
                  ) : null}
                </div>
              ))}
              {lanes(x.timed).map(({ e, lane, of }) => {
                const top = ((clamp(istMinutes(e.start)) - FIRST_HOUR * 60) / 60) * HOUR_PX;
                const height = Math.max(((clamp(endMinutes(e)) - clamp(istMinutes(e.start))) / 60) * HOUR_PX, 28);
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onOpen(e)}
                    style={{ top, height, left: `calc(${(lane / of) * 100}% + 4px)`, width: `calc(${100 / of}% - 8px)` }}
                    className={[
                      'absolute overflow-hidden rounded-sm border-l-4 text-left text-label-md',
                      height < 48 ? 'px-2 py-1' : 'p-2',
                      chipTone[e.calendar],
                    ].join(' ')}
                  >
                    {height < 48 ? (
                      <span className="block truncate">
                        <span className="font-semibold">{e.title}</span> <span className="tabular">{hhmm(istMinutes(e.start))}</span>
                      </span>
                    ) : (
                      <>
                        <span className="block font-semibold">{e.title}</span>
                        <span className="block tabular">{hhmm(istMinutes(e.start))}</span>
                      </>
                    )}
                  </button>
                );
              })}
              {d === today && nowMinutes >= FIRST_HOUR * 60 && nowMinutes <= (LAST_HOUR + 1) * 60 ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 flex items-center"
                  style={{ top: ((nowMinutes - FIRST_HOUR * 60) / 60) * HOUR_PX - 5 }}
                >
                  <span className="-ml-1.5 size-2.5 rounded-full bg-blocker" />
                  <span className="h-0.5 flex-1 bg-blocker" />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MonthGrid({
  from,
  anchor,
  today,
  dayData,
  onOpen,
  onDay,
}: {
  from: string;
  anchor: string;
  today: string;
  dayData: (d: string) => DayData;
  onOpen: (e: CalendarEvent) => void;
  onDay: (d: string) => void;
}) {
  const days = dateRange(from, addDays(from, 41));
  return (
    <div>
      <div className="grid grid-cols-7 border-b border-outline-variant">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="py-3 text-center text-label-md text-on-surface-variant">
            {shortWeekday(d)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const x = dayData(d);
          const items = [
            ...x.allDay.map((e) => ({ key: e.id, layer: e.calendar as Layer, title: e.title, e })),
            ...x.timed.map((e) => ({ key: e.id, layer: e.calendar as Layer, title: `${hhmm(istMinutes(e.start))} ${e.title}`, e })),
            ...x.markers.map((m, i) => ({ key: `m${i}`, layer: 'markers' as Layer, title: `${markerLabel(m)} · ${m.title}`, link: m.link })),
          ];
          const outside = d.slice(0, 7) !== anchor.slice(0, 7);
          return (
            <div key={d} className={['min-h-28 border-r border-b border-outline-variant p-1 [&:nth-child(7n)]:border-r-0', outside ? 'bg-surface-low' : ''].join(' ')}>
              <button
                type="button"
                onClick={() => onDay(d)}
                aria-label={`${formatDay(d, 'full')}, ${items.length} item${items.length === 1 ? '' : 's'}`}
                className={[
                  'mb-1 flex size-7 items-center justify-center rounded-full text-label-md tabular hover:bg-surface-mid',
                  d === today ? 'bg-founders text-on-founders hover:bg-founders' : outside ? 'text-on-surface-variant' : '',
                ].join(' ')}
              >
                {Number(d.slice(8))}
              </button>
              <div className="flex flex-col gap-1">
                {items.slice(0, 3).map((it) =>
                  'e' in it ? (
                    <Chip key={it.key} layer={it.layer} title={it.title} onClick={() => onOpen(it.e)} />
                  ) : (
                    <Chip key={it.key} layer={it.layer} title={it.title} to={it.link} />
                  ),
                )}
                {items.length > 3 ? (
                  <button type="button" onClick={() => onDay(d)} className="px-2 text-left text-label-md text-on-surface-variant hover:underline">
                    {items.length - 3} more
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Screen 13: the selected day as a list. */
function DayList({
  day,
  today,
  nowMinutes,
  data,
  loading,
  onOpen,
}: {
  day: string;
  today: string;
  nowMinutes: number;
  data: DayData;
  loading: boolean;
  onOpen: (e: CalendarEvent) => void;
}) {
  const timed = [...data.timed].sort((a, b) => a.start.localeCompare(b.start));
  const allDayCount = data.allDay.length;
  const nowIndex = day === today ? timed.findIndex((e) => istMinutes(e.start) > nowMinutes) : -2;
  const nowLine = (
    <li aria-hidden="true" className="flex items-center gap-3 py-2">
      <span className="w-12 text-label-md text-on-blocker-tint tabular">{hhmm(nowMinutes)}</span>
      <span className="size-2.5 rounded-full bg-blocker" />
      <span className="h-0.5 flex-1 bg-blocker" />
    </li>
  );
  return (
    <div className="page py-gutter-lg">
      <div className="flex items-baseline justify-between gap-3 border-b border-outline-variant pb-3">
        <h2 className="text-title-lg">{formatDay(day)}</h2>
        <p className="text-label-md text-on-surface-variant">
          {timed.length} event{timed.length === 1 ? '' : 's'}
          {allDayCount ? ` · ${allDayCount} all-day` : ''}
        </p>
      </div>
      <div className="mt-gutter-md flex flex-col gap-2">
        {data.allDay.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => onOpen(e)}
            className={['rounded-sm border-l-4 px-3 py-2.5 text-left text-label-lg', chipTone[e.calendar]].join(' ')}
          >
            All-day · {e.title}
          </button>
        ))}
        {data.markers.map((m, i) => (
          <Link key={i} to={m.link} className={['rounded-sm border-l-4 px-3 py-2.5 text-label-lg', chipTone.markers].join(' ')}>
            {markerLabel(m)} · {m.title} <span className="font-normal">({m.person.name})</span>
          </Link>
        ))}
      </div>
      {loading ? (
        <p className="py-gutter-lg text-label-md text-on-surface-variant">Loading…</p>
      ) : timed.length === 0 && !data.allDay.length && !data.markers.length ? (
        <p className="py-gutter-lg text-body-md text-on-surface-variant">Nothing on this day.</p>
      ) : (
        <ul className="mt-gutter-md divide-y divide-outline-variant border-b border-outline-variant">
          {timed.map((e, i) => (
            <FragmentWithNow key={e.id} showNow={i === nowIndex} nowLine={nowLine}>
              <li>
                <button type="button" onClick={() => onOpen(e)} className="flex w-full gap-4 py-gutter-md text-left hover:bg-surface-low">
                  <span className="w-12 shrink-0 pt-0.5 text-label-md text-on-surface-variant tabular">{hhmm(istMinutes(e.start))}</span>
                  <span className={['w-1 shrink-0 self-stretch rounded-full', dotTone[e.calendar]].join(' ')} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-title-md">{e.title}</span>
                      <span className="shrink-0 text-label-md text-on-surface-variant">{CALENDAR_LABEL[e.calendar]}</span>
                    </span>
                    <span className="block text-body-md text-on-surface-variant">
                      {[e.attendees.map((p) => p.name).join(', '), timeRange(e)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            </FragmentWithNow>
          ))}
          {day === today && nowIndex === -1 && timed.length ? nowLine : null}
        </ul>
      )}
    </div>
  );
}

function FragmentWithNow({ showNow, nowLine, children }: { showNow: boolean; nowLine: ReactNode; children: ReactNode }) {
  return (
    <>
      {showNow ? nowLine : null}
      {children}
    </>
  );
}

function EventInspector({
  event,
  onClose,
  onEdit,
}: {
  event: CalendarEvent | null;
  onClose: () => void;
  onEdit: (e: CalendarEvent) => void;
}) {
  const days = event ? eventDays(event) : [];
  return (
    <Modal open={event !== null} onClose={onClose} title={event?.title ?? ''}>
      {event ? (
        <div className="flex flex-col gap-3">
          <span className={['self-start rounded-sm border-l-4 px-2.5 py-0.5 text-label-md', chipTone[event.calendar]].join(' ')}>
            {CALENDAR_LABEL[event.calendar]}
          </span>
          <p className="text-label-lg tabular">
            {formatDay(days[0]!, 'short')}
            {days.length > 1 ? ` – ${formatDay(days[days.length - 1]!, 'short')}` : ''} · {timeRange(event)}
          </p>
          {event.attendees.length ? (
            <p className="text-body-md">
              <span className="text-on-surface-variant">With </span>
              {event.attendees.map((p) => p.name).join(', ')}
            </p>
          ) : null}
          {event.note ? <p className="text-body-md whitespace-pre-wrap text-on-surface-variant">{event.note}</p> : null}
          <div className="mt-2 flex flex-wrap gap-3">
            <EventCall event={event} />
            {event.canEdit ? (
              <Button variant="secondary" icon="edit" onClick={() => onEdit(event)}>
                Edit event
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

