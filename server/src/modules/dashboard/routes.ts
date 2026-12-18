import { Router, type Request, type RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ACTIVE_SECTION_IDS, ROLES, SECTIONS, canSeeDashboard, canSeeSection, sectionOf, type SectionId } from '@hub/shared/roles.ts';
import { GRID_DAYS, METRICS, addDays, dateRange, istDate } from '@hub/shared/updates.ts';
import { dateSchema } from '@hub/shared/schemas.ts';
import type { Dashboard, DashboardGroup, GridCell, PostingGrid, SectionView } from '@hub/shared/types.ts';
import { HttpError, forbidden, notFound, parse } from '../../http/errors.ts';
import { DailyUpdate, type DailyUpdateDoc, type UserDoc } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { hasBlocker, metricsOf, peopleOn, personRef, repliesFor, roleOf, toEntry } from '../updates/shared.ts';

const requireFounder: RequestHandler = (req, _res, next) => {
  if (!canSeeDashboard(req.auth!.actor)) return next(forbidden());
  next();
};

/** Team Hub has no data before this; older dates would also break date maths. */
export const EARLIEST_DATE = '2020-01-01';

/** ?date=YYYY-MM-DD, defaulting to today; never in the future. */
function dateParam(req: Request): string {
  const today = istDate();
  const date = req.query.date === undefined ? today : parse(dateSchema, req.query.date);
  if (date > today) throw new HttpError(400, 'VALIDATION', 'That day hasn’t happened yet.', { date: 'Pick today or an earlier day.' });
  if (date < EARLIEST_DATE) throw new HttpError(400, 'VALIDATION', 'Pick a more recent day.', { date: `Pick a day from ${EARLIEST_DATE} on.` });
  return date;
}

async function postedOn(date: string, sections?: SectionId[]): Promise<DailyUpdateDoc[]> {
  return DailyUpdate.find({
    date,
    status: 'posted',
    ...(sections ? { section: mongoose.trusted({ $in: sections }) } : {}),
  });
}

const stateOf = (u: DailyUpdateDoc | undefined): 'none' | 'blocker' | 'posted' =>
  !u ? 'none' : hasBlocker(u) ? 'blocker' : 'posted';

async function buildDashboard(date: string, realtime: Realtime): Promise<Dashboard> {
  const [people, updates] = await Promise.all([peopleOn(date), postedOn(date)]);
  const byUser = new Map(updates.map((u) => [String(u.userId), u]));
  const expected = people;
  const replies = await repliesFor(updates.map((u) => u._id));
  const entryFor = (p: UserDoc) => {
    const u = byUser.get(p.id as string)!;
    return toEntry(u, personRef(p), replies.get(u.id as string) ?? []);
  };
  const postedPeople = expected.filter((p) => byUser.has(p.id as string));

  const groups: DashboardGroup[] = ACTIVE_SECTION_IDS.map((section) => {
    const members = expected.filter((p) => sectionOf(roleOf(p)) === section);
    const posted = members.filter((p) => byUser.has(p.id as string));
    const totals: Record<string, number> = {};
    for (const p of posted) {
      for (const [k, v] of Object.entries(metricsOf(byUser.get(p.id as string)!))) totals[k] = (totals[k] ?? 0) + v;
    }
    return { section, members: members.length, posted: posted.length, totals, updates: posted.map(entryFor) };
  }).filter((g) => g.members > 0);

  return {
    date,
    today: istDate(),
    total: expected.length,
    posted: postedPeople.length,
    progress: expected.map((p) => ({ person: personRef(p), state: stateOf(byUser.get(p.id as string)) })),
    blockers: postedPeople.filter((p) => hasBlocker(byUser.get(p.id as string)!)).map(entryFor),
    groups,
    notPosted: expected
      .filter((p) => !byUser.has(p.id as string))
      .map((p) => ({
        person: personRef(p),
        online: realtime.isOnline(p.id as string),
        lastSeenAt: p.lastSeenAt?.toISOString() ?? null,
        pendingFirstLogin: p.mustChangePassword,
      })),
  };
}

// ---------- CSV ----------

/** Quote for CSV and defuse formulas ("=SUM(...)" typed into an update must not run in Excel). */
function csvCell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const istTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

function toCsv(d: Dashboard): string {
  const metricDefs = [...METRICS.bde, ...METRICS.developer];
  const header = ['Date', 'Name', 'Section', 'Role', 'Status', 'Posted at (IST)', 'What I did', "What's next", 'Blockers', ...metricDefs.map((m) => m.label)];
  const entries = new Map(d.groups.flatMap((g) => g.updates).map((e) => [e.person.id, e]));
  const rows = d.progress.map(({ person, state }) => {
    const e = entries.get(person.id);
    return [
      d.date,
      person.name,
      SECTIONS[person.section].short,
      ROLES[person.role].label,
      state === 'none' ? 'Not posted' : state === 'blocker' ? 'Posted (blocker)' : 'Posted',
      e ? istTime(e.postedAt) : '',
      e?.done ?? '',
      e?.next ?? '',
      e?.blockers ?? '',
      ...metricDefs.map((m) => (e && m.key in e.metrics ? e.metrics[m.key]! : '')),
    ];
  });
  // BOM so Excel opens ₹ and Indian names correctly.
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function dashboardRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth, requireFounder);

  r.get('/', async (req, res) => {
    res.json({ dashboard: await buildDashboard(dateParam(req), realtime) });
  });

  r.get('/grid', async (req, res) => {
    const to = dateParam(req);
    const from = addDays(to, -(GRID_DAYS - 1));
    const dates = dateRange(from, to);
    const [people, updates] = await Promise.all([
      peopleOn(to),
      DailyUpdate.find(
        { status: 'posted', date: mongoose.trusted({ $gte: from, $lte: to }) },
        { userId: 1, date: 1, blockers: 1 },
      ),
    ]);
    const cell = new Map(updates.map((u) => [`${String(u.userId)}|${u.date}`, u]));
    const grid: PostingGrid = {
      from,
      to,
      dates,
      rows: people.map((p) => {
        const joined = istDate(p.createdAt);
        return {
          person: personRef(p),
          cells: dates.map((d): GridCell => {
            const u = cell.get(`${p.id as string}|${d}`);
            if (u) return hasBlocker(u) ? 'blocker' : 'posted';
            return d < joined ? 'before' : 'none';
          }),
        };
      }),
    };
    res.json({ grid });
  });

  r.get('/export.csv', async (req, res) => {
    const d = await buildDashboard(dateParam(req), realtime);
    res
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="team-updates-${d.date}.csv"`)
      .send(toCsv(d));
  });

  return r;
}

/** One section's day: everyone in that section and founders. */
export function sectionRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  r.get('/:section', async (req, res) => {
    const section = req.params.section as SectionId;
    if (!(ACTIVE_SECTION_IDS as string[]).includes(section)) throw notFound('That section');
    if (!canSeeSection(req.auth!.actor, section)) throw forbidden();
    const date = dateParam(req); // today, or an earlier day (links from "Discuss in chat")
    const [people, updates] = await Promise.all([peopleOn(date), postedOn(date, [section])]);
    const members = people.filter((p) => sectionOf(roleOf(p)) === section);
    const byUser = new Map(updates.map((u) => [String(u.userId), u]));
    const view: SectionView = {
      section,
      date,
      // Section-mates see what was done and whether someone is stuck — not the blocker text, numbers or replies.
      updates: members
        .filter((p) => byUser.has(p.id as string))
        .map((p) => {
          const u = byUser.get(p.id as string)!;
          return { id: u.id as string, person: personRef(p), postedAt: (u.postedAt ?? u.updatedAt).toISOString(), done: u.done, hasBlocker: hasBlocker(u) };
        })
        .sort((a, b) => b.postedAt.localeCompare(a.postedAt)),
      members: members.map((p) => ({
        person: personRef(p),
        state: stateOf(byUser.get(p.id as string)),
        online: realtime.isOnline(p.id as string),
      })),
    };
    res.json({ section: view });
  });

  return r;
}

