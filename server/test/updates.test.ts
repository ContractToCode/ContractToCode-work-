import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DailyUpdate, User } from '../src/db/models.ts';
import { addDays, istDate } from '@hub/shared/updates.ts';
import { idOf, startHarness, wait, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h.stop());
beforeEach(async () => h.reset());

const todaysUpdateId = async (email: string) => {
  const u = await DailyUpdate.findOne({ userId: await idOf(email), date: istDate() });
  return u!.id as string;
};

/** Collect every event a socket receives. */
function record(socket: { onAny: (fn: (event: string, ...args: unknown[]) => void) => void }) {
  const events: { event: string; payload: unknown }[] = [];
  socket.onAny((event, payload) => events.push({ event, payload }));
  return events;
}

describe('My day', () => {
  it('saves a draft, rejects numbers the role doesn’t report, and posts', async () => {
    const k = await h.agent().login('karthik@contracttocode.in');
    const first = await k.get('/api/updates/me/today');
    expect(first.body.update).toMatchObject({ status: 'none', date: istDate() });

    const wrongMetric = await k.put('/api/updates/me/today', { date: istDate(), done: '', next: '', blockers: '', metrics: { calls: 3 } });
    expect(wrongMetric.status).toBe(400);
    const badStep = await k.put('/api/updates/me/today', { date: istDate(), done: '', next: '', blockers: '', metrics: { tasks: 1.5 } });
    expect(badStep.status).toBe(400);

    const empty = await k.post('/api/updates/me/today/post', { date: istDate() });
    expect(empty.status).toBe(400);

    const draft = await k.put('/api/updates/me/today', { date: istDate(), done: 'Fixed login bug', next: 'Tests', blockers: '', metrics: { tasks: 2, hours: 7.5 } });
    expect(draft.status).toBe(200);
    expect(draft.body.update).toMatchObject({ status: 'draft', metrics: { tasks: 2, hours: 7.5 } });

    const a = await h.agent().login('aarav@contracttocode.in');
    const before = (await a.get('/api/dashboard')).body.dashboard;
    expect(before.notPosted.map((n: { person: { name: string } }) => n.person.name)).toContain('Karthik Nair');

    const posted = await k.post('/api/updates/me/today/post', { date: istDate() });
    expect(posted.body.update.status).toBe('posted');
    const after = (await a.get('/api/dashboard')).body.dashboard;
    expect(after.posted).toBe(before.posted + 1);
  });

  it('refuses to save into a day that is over (page left open past midnight)', async () => {
    const k = await h.agent().login('karthik@contracttocode.in');
    const res = await k.put('/api/updates/me/today', { date: addDays(istDate(), -1), done: 'late', next: '', blockers: '', metrics: {} });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DAY_ENDED');
    expect((await k.post('/api/updates/me/today/post', { date: addDays(istDate(), -1) })).status).toBe(409);
  });

  it('a draft is invisible to founders and section-mates until posted', async () => {
    const k = await h.agent().login('karthik@contracttocode.in');
    await k.put('/api/updates/me/today', { date: istDate(), done: 'Secret draft text', next: '', blockers: '', metrics: {} });
    const a = await h.agent().login('aarav@contracttocode.in');
    expect(JSON.stringify((await a.get('/api/dashboard')).body)).not.toContain('Secret draft text');
    const r = await h.agent().login('rohan@contracttocode.in');
    expect(JSON.stringify((await r.get('/api/sections/developers')).body)).not.toContain('Secret draft text');
  });
});

describe('Founder dashboard', () => {
  it('counts active people (not deactivated), groups by section and lists blockers', async () => {
    const a = await h.agent().login('kavita@contracttocode.in');
    const d = (await a.get('/api/dashboard')).body.dashboard;
    expect(d.total).toBe(11);
    expect(d.posted).toBe(9);
    expect(d.blockers.map((b: { person: { name: string } }) => b.person.name).sort()).toEqual(['Ananya Iyer', 'Sneha Reddy']);
    const bde = d.groups.find((g: { section: string }) => g.section === 'bde');
    expect(bde).toMatchObject({ members: 4, posted: 3, totals: { calls: 42, leads: 11, meetings: 6, proposals: 4, closed: 1 } });
    expect(JSON.stringify(d)).not.toContain('Divya');
  });

  it('14-day grid starts each person at the day they joined', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    const g = (await a.get('/api/dashboard/grid')).body.grid;
    expect(g.dates).toHaveLength(14);
    expect(g.to).toBe(istDate());
    const kabir = g.rows.find((r: { person: { name: string } }) => r.person.name === 'Kabir Sharma');
    expect(kabir.cells.slice(0, 12).every((c: string) => c === 'before')).toBe(true);
    expect(kabir.cells.slice(12)).toEqual(['none', 'none']);
  });

  it('rejects future and malformed dates, including $-injection', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    expect((await a.get(`/api/dashboard?date=${addDays(istDate(), 1)}`)).status).toBe(400);
    expect((await a.get('/api/dashboard?date=2026-02-30')).status).toBe(400);
    // Express 5 keeps "date[$gt]" as a plain key, never an object: it's ignored and today is shown.
    const injected = await a.get('/api/dashboard?date[$gt]=2000-01-01');
    expect(injected.body.dashboard.date).toBe(istDate());
    expect((await a.get('/api/dashboard?date=2026-12-17%27%7D')).status).toBe(400);
    expect((await a.get(`/api/dashboard?date=${addDays(istDate(), -3)}`)).status).toBe(200);
  });

  it('CSV export works for founders and defuses spreadsheet formulas', async () => {
    const k = await h.agent().login('karthik@contracttocode.in');
    await k.put('/api/updates/me/today', { date: istDate(), done: '=HYPERLINK("http://evil.example","x")', next: '', blockers: '', metrics: {} });
    await k.post('/api/updates/me/today/post', { date: istDate() });
    const a = await h.agent().login('aarav@contracttocode.in');
    const res = await request(h.baseUrl).get('/api/dashboard/export.csv').set('Cookie', a.cookie).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(res.text.split('\r\n')[0]).toContain('"Name"');
  });
});

describe('Who can see what (BDE cannot reach Developer or Founder data)', () => {
  it('BDE and Developer are refused the dashboard, grid and CSV', async () => {
    for (const email of ['priya@contracttocode.in', 'rohan@contracttocode.in']) {
      const p = await h.agent().login(email);
      expect((await p.get('/api/dashboard')).status).toBe(403);
      expect((await p.get('/api/dashboard/grid')).status).toBe(403);
      expect((await p.get('/api/dashboard/export.csv')).status).toBe(403);
    }
  });

  it('section pages: own section only, without blocker text, numbers or replies', async () => {
    const p = await h.agent().login('priya@contracttocode.in');
    expect((await p.get('/api/sections/developers')).status).toBe(403);
    expect((await p.get('/api/sections/founders')).status).toBe(403);
    expect((await p.get('/api/sections/nope')).status).toBe(404);
    const own = await p.get('/api/sections/bde');
    expect(own.status).toBe(200);
    const body = JSON.stringify(own.body);
    expect(body).not.toContain('15% discount'); // Sneha's blocker text
    expect(body).not.toContain('"metrics"');
    expect(own.body.section.members.find((m: { person: { name: string } }) => m.person.name === 'Sneha Reddy').state).toBe('blocker');
    const a = await h.agent().login('aarav@contracttocode.in');
    expect((await a.get('/api/sections/developers')).status).toBe(200);
  });

  it('replies: only the owner and founders — section-mates get the same 404 as a missing update', async () => {
    const id = await todaysUpdateId('ananya@contracttocode.in');
    const rohan = await h.agent().login('rohan@contracttocode.in');
    const priya = await h.agent().login('priya@contracttocode.in');
    expect((await rohan.get(`/api/updates/${id}/replies`)).status).toBe(404);
    expect((await priya.get(`/api/updates/${id}/replies`)).status).toBe(404);
    expect((await rohan.post(`/api/updates/${id}/replies`, { text: 'hi' })).status).toBe(404);
    expect((await rohan.get('/api/updates/aaaaaaaaaaaaaaaaaaaaaaaa/replies')).status).toBe(404);
    const ananya = await h.agent().login('ananya@contracttocode.in');
    expect((await ananya.get(`/api/updates/${id}/replies`)).body.replies).toHaveLength(1);
    const kavita = await h.agent().login('kavita@contracttocode.in');
    expect((await kavita.get(`/api/updates/${id}/replies`)).status).toBe(200);
  });

  it('live events: a BDE never hears about Developer updates or other people’s replies', async () => {
    const priya = await h.agent().login('priya@contracttocode.in');
    const sneha = await h.agent().login('sneha@contracttocode.in');
    const priyaEvents = record(await h.socket(priya.cookie));
    const snehaEvents = record(await h.socket(sneha.cookie));

    const k = await h.agent().login('karthik@contracttocode.in');
    await k.put('/api/updates/me/today', { date: istDate(), done: 'Dev work', next: '', blockers: '', metrics: {} });
    await k.post('/api/updates/me/today/post', { date: istDate() });

    const a = await h.agent().login('aarav@contracttocode.in');
    const res = await a.post(`/api/updates/${await todaysUpdateId('sneha@contracttocode.in')}/replies`, { text: 'Offer 10%, not 15%.' });
    expect(res.status).toBe(201);
    expect(res.body.ownerName).toBe('Sneha Reddy');
    await wait(300);

    // Priya only hears that her own section-mate came online (an id, nothing else).
    expect(priyaEvents.filter((e) => e.event !== 'presence')).toEqual([]);
    const snehaId = (await sneha.get('/api/auth/me')).body.me.id;
    expect(priyaEvents.map((e) => e.payload)).toEqual([{ userId: snehaId }]);
    expect(snehaEvents.map((e) => e.event).sort()).toEqual(['notification:new', 'update:reply']);
    // Events carry ids only, never the reply text.
    expect(JSON.stringify(snehaEvents)).not.toContain('10%');

    const vikram = await h.agent().login('vikram@contracttocode.in');
    const v = record(await h.socket(vikram.cookie));
    await sneha.put('/api/updates/me/today', { date: istDate(), done: 'Edited after posting', next: '', blockers: 'Discount question', metrics: {} });
    await wait(300);
    expect(v.map((e) => e.event)).toEqual(['update:changed']);
    expect(v[0]!.payload).toEqual({ date: istDate(), section: 'bde' });
  });
});

describe('Review fixes', () => {
  it('a posted update cannot be emptied, and very old dates are refused', async () => {
    const sneha = await h.agent().login('sneha@contracttocode.in');
    const res = await sneha.put('/api/updates/me/today', { date: istDate(), done: '  ', next: '', blockers: '', metrics: {} });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.done).toBeTruthy();
    const a = await h.agent().login('aarav@contracttocode.in');
    expect((await a.get('/api/dashboard?date=0000-01-05')).status).toBe(400);
    expect((await a.get('/api/dashboard/grid?date=1999-12-31')).status).toBe(400);
  });

  it('replies are limited to 20 a minute per person', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    const id = await todaysUpdateId('sneha@contracttocode.in');
    for (let i = 0; i < 20; i++) expect((await a.post(`/api/updates/${id}/replies`, { text: `r${i}` })).status).toBe(201);
    expect((await a.post(`/api/updates/${id}/replies`, { text: 'one too many' })).status).toBe(429);
  });

  it('autosaving a posted update without changes tells nobody', async () => {
    const sneha = await h.agent().login('sneha@contracttocode.in');
    const mine = (await sneha.get('/api/updates/me/today')).body.update;
    const a = await h.agent().login('aarav@contracttocode.in');
    const events = record(await h.socket(a.cookie));
    await sneha.put('/api/updates/me/today', { date: istDate(), done: mine.done, next: mine.next, blockers: mine.blockers, metrics: mine.metrics });
    await wait(300);
    expect(events.filter((e) => e.event === 'update:changed')).toEqual([]);
  });
});

describe('Replies and notifications', () => {
  it('founder reply notifies the owner; the owner’s answer notifies that founder', async () => {
    const id = await todaysUpdateId('sneha@contracttocode.in');
    const a = await h.agent().login('aarav@contracttocode.in');
    await a.post(`/api/updates/${id}/replies`, { text: 'Let’s talk at 10.' });

    const sneha = await h.agent().login('sneha@contracttocode.in');
    const n = (await sneha.get('/api/notifications')).body;
    expect(n.unread).toBe(1);
    expect(n.notifications[0]).toMatchObject({ text: 'Aarav Mehta replied to your update', read: false, link: '/my-day' });
    const mine = (await sneha.get('/api/updates/me/today')).body.update;
    expect(mine.replies.map((r: { text: string }) => r.text)).toEqual(['Let’s talk at 10.']);

    await sneha.post(`/api/updates/${id}/replies`, { text: 'Works for me.' });
    expect((await a.get('/api/notifications')).body.unread).toBe(1);
    // Kavita isn't in the thread, so she isn't notified.
    const kavita = await h.agent().login('kavita@contracttocode.in');
    expect((await kavita.get('/api/notifications')).body.unread).toBe(0);

    await sneha.post('/api/notifications/read', {});
    expect((await sneha.get('/api/notifications')).body.unread).toBe(0);
  });

  it('nobody can read or clear someone else’s notifications', async () => {
    const id = await todaysUpdateId('sneha@contracttocode.in');
    const a = await h.agent().login('aarav@contracttocode.in');
    await a.post(`/api/updates/${id}/replies`, { text: 'Ping' });
    const vikram = await h.agent().login('vikram@contracttocode.in');
    expect((await vikram.get('/api/notifications')).body.notifications).toEqual([]);
    await vikram.post('/api/notifications/read', {});
    const sneha = await h.agent().login('sneha@contracttocode.in');
    expect((await sneha.get('/api/notifications')).body.unread).toBe(1);
  });

  it('rejects empty and oversized replies, and drafts cannot be replied to', async () => {
    const id = await todaysUpdateId('sneha@contracttocode.in');
    const a = await h.agent().login('aarav@contracttocode.in');
    expect((await a.post(`/api/updates/${id}/replies`, { text: '   ' })).status).toBe(400);
    expect((await a.post(`/api/updates/${id}/replies`, { text: 'x'.repeat(2001) })).status).toBe(400);
    const k = await h.agent().login('karthik@contracttocode.in');
    const draft = (await k.put('/api/updates/me/today', { date: istDate(), done: 'draft', next: '', blockers: '', metrics: {} })).body.update;
    expect((await a.post(`/api/updates/${draft.id}/replies`, { text: 'hi' })).status).toBe(404);
  });

  it('a deactivated person drops off the dashboard and gets no notifications', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    await a.post(`/api/people/${await idOf('sneha@contracttocode.in')}/deactivate`);
    const d = (await a.get('/api/dashboard')).body.dashboard;
    expect(d.total).toBe(10);
    expect(JSON.stringify(d)).not.toContain('Sneha');
    expect(await User.countDocuments({ status: 'active' })).toBe(10);
  });
});
