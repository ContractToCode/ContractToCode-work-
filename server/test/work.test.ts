import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addDays, istDate } from '@hub/shared/updates.ts';
import { Lead, Notification, User } from '../src/db/models.ts';
import { idOf, startHarness, wait, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h.stop());
beforeEach(async () => h.reset());

const login = (email: string) => h.agent().login(`${email}@contracttocode.in`);
async function del(agent: Awaited<ReturnType<typeof login>>, path: string) {
  const request = (await import('supertest')).default;
  return request(h.baseUrl).delete(path).set('Origin', h.origin).set('Cookie', agent.cookie).set('x-csrf-token', agent.csrf);
}

async function newLead(company = 'Zephyr Foods') {
  const priya = await login('priya');
  const res = await priya.post('/api/leads', { company, phone: '+91 98450 12873', nextFollowUp: addDays(istDate(), 1) });
  expect(res.status).toBe(201);
  return { priya, id: res.body.lead.id as string };
}

describe('Leads & clients', () => {
  it('BDE adds a lead in one request; it shows as open with tomorrow’s follow-up', async () => {
    const { priya, id } = await newLead();
    const list = await priya.get('/api/leads?view=open');
    expect(list.body.leads.map((l: { id: string }) => l.id)).toContain(id);
    expect(list.body.counts.open).toBe(1);
    expect(list.body.leads[0]).toMatchObject({ status: 'talking', openDays: 0, nextFollowUp: addDays(istDate(), 1) });
    // Every BDE shares the list.
    const vikram = await login('vikram');
    expect((await vikram.get('/api/leads?view=open')).body.counts.open).toBe(1);
  });

  it('validates input and rejects $-operators', async () => {
    const priya = await login('priya');
    expect((await priya.post('/api/leads', { company: '' })).status).toBe(400);
    expect((await priya.post('/api/leads', { company: 'X', phone: 'call me' })).status).toBe(400);
    expect((await priya.post('/api/leads', { company: { $gt: '' } })).status).toBe(400);
    expect((await priya.get('/api/leads?view=everything')).status).toBe(400);
    // Bracket syntax is not parsed into objects (Express 5 simple query parser), so it can't smuggle operators.
    expect((await priya.get('/api/leads?view[$ne]=x')).body.leads).toEqual([]);
  });

  it('flags leads open 3+ days and lists follow-ups due today or overdue', async () => {
    const { priya, id } = await newLead();
    await Lead.updateOne({ _id: id }, { openedAt: new Date(Date.now() - 4 * 86_400_000), nextFollowUp: addDays(istDate(), -1) });
    const res = await priya.get('/api/leads?view=followup');
    expect(res.body.leads[0]).toMatchObject({ id, openDays: 4 });
    expect(res.body.counts).toMatchObject({ followup: 1, stale: 1 });
  });

  it('closes a deal, notifies the developer, and moves along the client path', async () => {
    const { priya, id } = await newLead();
    const rohan = await idOf('rohan@contracttocode.in');
    const bad = await priya.post(`/api/leads/${id}/close`, { amount: '1,00,000', advancePaid: '2,00,000', deliveryDate: '2027-01-30', developerId: rohan });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.advancePaid).toBeTruthy();
    const empty = await priya.post(`/api/leads/${id}/close`, { amount: '', advancePaid: '', deliveryDate: '', developerId: '' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.fields).toMatchObject({
      amount: 'Enter an amount in rupees.',
      deliveryDate: 'Pick the delivery date.',
      developerId: 'Pick a developer.',
    });
    const notDev = await priya.post(`/api/leads/${id}/close`, { amount: 100, advancePaid: 0, deliveryDate: '2027-01-30', developerId: await idOf('vikram@contracttocode.in') });
    expect(notDev.status).toBe(400);

    const ok = await priya.post(`/api/leads/${id}/close`, { amount: '12,00,000', advancePaid: '4,00,000', deliveryDate: '2027-01-30', developerId: rohan });
    expect(ok.status).toBe(200);
    expect(await Notification.countDocuments({ userId: rohan, kind: 'client' })).toBe(1);
    expect((await priya.post(`/api/leads/${id}/close`, { amount: 1, advancePaid: 0, deliveryDate: '2027-01-30', developerId: rohan })).status).toBe(409);

    expect((await priya.post(`/api/leads/${id}/status`, { status: 'building' })).status).toBe(200);
    expect((await priya.post(`/api/leads/${id}/status`, { status: 'talking' })).status).toBe(409);
    const detail = (await priya.get(`/api/leads/${id}`)).body.lead;
    expect(detail).toMatchObject({ status: 'building', deal: { amount: 1200000, advancePaid: 400000, deliveryDate: '2027-01-30' } });
    expect(detail.history.map((x: { text: string }) => x.text)).toEqual([
      'moved it to Building',
      'closed the deal (₹12,00,000, ₹4,00,000 advance)',
      'added the lead',
    ]);
  });

  it('a partial edit keeps the phone; odd amounts are refused; reopening clears the old follow-up', async () => {
    const { priya, id } = await newLead();
    await priya.patch(`/api/leads/${id}`, { contact: 'Anil' });
    expect((await priya.get(`/api/leads/${id}`)).body.lead).toMatchObject({ contact: 'Anil', phone: '+91 98450 12873' });
    const rohan = await idOf('rohan@contracttocode.in');
    for (const amount of ['1e5', '0x10', '12.5', '0']) {
      const res = await priya.post(`/api/leads/${id}/close`, { amount, advancePaid: '0', deliveryDate: '2027-01-30', developerId: rohan });
      expect(res.status, amount).toBe(400);
    }
    await priya.post(`/api/leads/${id}/status`, { status: 'lost' });
    await priya.post(`/api/leads/${id}/status`, { status: 'talking' });
    expect((await priya.get(`/api/leads/${id}`)).body.lead.nextFollowUp).toBeNull();
  });

  it('two people closing the same deal at once: one wins, the other is told', async () => {
    const { priya, id } = await newLead();
    const vikram = await login('vikram');
    const deal = { advancePaid: 0, deliveryDate: '2027-01-30', developerId: await idOf('rohan@contracttocode.in') };
    const both = await Promise.all([
      priya.post(`/api/leads/${id}/close`, { ...deal, amount: 100 }),
      vikram.post(`/api/leads/${id}/close`, { ...deal, amount: 200 }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const { lead } = (await priya.get(`/api/leads/${id}`)).body;
    expect(lead.deal.amount).toBe(both[0]!.status === 200 ? 100 : 200);
    expect(lead.history.filter((x: { text: string }) => x.text.startsWith('closed the deal'))).toHaveLength(1);
  });

  it('client stages need a closed deal', async () => {
    const { priya, id } = await newLead();
    expect((await priya.post(`/api/leads/${id}/status`, { status: 'building' })).status).toBe(409);
    expect((await priya.post(`/api/leads/${id}/status`, { status: 'lost' })).status).toBe(200);
    expect((await priya.post(`/api/leads/${id}/status`, { status: 'talking' })).status).toBe(200);
  });

  it('developers see only clients they build, read-only, with no amounts anywhere', async () => {
    const { priya, id } = await newLead('NammaHealth');
    const other = await newLead('Other Co');
    await priya.patch(`/api/leads/${id}`, { note: 'Their budget is about 12 lakh' });
    const rohanId = await idOf('rohan@contracttocode.in');
    await priya.post(`/api/leads/${id}/close`, { amount: 1200000, advancePaid: 400000, deliveryDate: '2027-01-30', developerId: rohanId });

    const rohan = await login('rohan');
    const list = (await rohan.get('/api/leads?view=clients')).body;
    expect(list.leads).toHaveLength(1);
    expect(list.leads[0].deal).toMatchObject({ amount: null, advancePaid: null, deliveryDate: '2027-01-30' });
    expect((await rohan.get('/api/leads?view=open')).body.leads).toHaveLength(0);
    const detail = (await rohan.get(`/api/leads/${id}`)).body.lead;
    expect(detail.canEdit).toBe(false);
    expect(detail.note).toBe('');
    expect((await priya.get(`/api/leads/${id}`)).body.lead.note).toContain('12 lakh');
    expect(JSON.stringify(detail)).not.toContain('12,00,000');
    expect(JSON.stringify(detail)).not.toContain('1200000');
    expect((await rohan.get(`/api/leads/${other.id}`)).status).toBe(404);
    expect((await rohan.post(`/api/leads/${id}/status`, { status: 'review' })).status).toBe(403);
    expect((await rohan.patch(`/api/leads/${id}`, { note: 'x' })).status).toBe(403);
    expect((await rohan.post('/api/leads', { company: 'Mine' })).status).toBe(403);
    expect((await rohan.get('/api/leads/developers')).status).toBe(403);

    // Another developer can't see it at all.
    const ananya = await login('ananya');
    expect((await ananya.get(`/api/leads/${id}`)).status).toBe(404);
    expect((await ananya.get('/api/leads?view=clients')).body.leads).toHaveLength(0);

    // Reassigning removes the old developer's access.
    await priya.post(`/api/leads/${id}/developer`, { developerId: await idOf('ananya@contracttocode.in') });
    expect((await rohan.get(`/api/leads/${id}`)).status).toBe(404);
    expect((await ananya.get(`/api/leads/${id}`)).status).toBe(200);
  });

  it('tells the right browsers about lead changes (never developers in general)', async () => {
    const rohan = await login('rohan');
    const sock = await h.socket(rohan.cookie);
    const got: string[] = [];
    sock.onAny((e) => got.push(e));
    await newLead();
    await wait(300);
    expect(got).not.toContain('lead:changed');
  });
});

describe('Tasks', () => {
  async function makeTask(agentEmail: string, assignee: string, extra: Record<string, unknown> = {}) {
    const a = await login(agentEmail);
    const res = await a.post('/api/tasks', { title: `Task for ${assignee}`, assigneeId: await idOf(`${assignee}@contracttocode.in`), ...extra });
    return { a, res };
  }

  it('founder creates a task for a developer; the developer is notified and sees it', async () => {
    const { res } = await makeTask('aarav', 'rohan', { priority: 'high', dueDate: addDays(istDate(), 2) });
    expect(res.status).toBe(201);
    expect(res.body.task).toMatchObject({ section: 'developers', status: 'todo', priority: 'high' });
    const rohanId = await idOf('rohan@contracttocode.in');
    expect(await Notification.countDocuments({ userId: rohanId, kind: 'task' })).toBe(1);
    const rohan = await login('rohan');
    expect((await rohan.get('/api/tasks')).body.tasks).toHaveLength(1);
  });

  it('BDE cannot see, assign to, move or delete Developer or Founder tasks', async () => {
    const dev = await makeTask('aarav', 'rohan');
    const founderTask = await makeTask('aarav', 'kavita');
    const priya = await login('priya');
    const visible = (await priya.get('/api/tasks')).body.tasks;
    expect(visible).toHaveLength(0);
    expect((await priya.get('/api/tasks?section=developers')).body.tasks).toHaveLength(0);
    for (const t of [dev.res.body.task.id, founderTask.res.body.task.id]) {
      expect((await priya.patch(`/api/tasks/${t}`, { title: 'hijack' })).status).toBe(404);
      expect((await priya.post(`/api/tasks/${t}/move`, { status: 'done' })).status).toBe(404);
      expect((await del(priya, `/api/tasks/${t}`)).status).toBe(404);
    }
    const cross = await priya.post('/api/tasks', { title: 'x', assigneeId: await idOf('rohan@contracttocode.in') });
    expect(cross.status).toBe(400);
    const opts = (await priya.get('/api/tasks/options')).body;
    expect(opts.assignees.every((p: { section: string }) => p.section === 'bde')).toBe(true);
  });

  it('a task assigned across sections is visible to its assignee only (not their section-mates)', async () => {
    const { res } = await makeTask('aarav', 'priya');
    const id = res.body.task.id;
    // Founder reassigns to a developer; the BDE section loses it.
    const aarav = await login('aarav');
    await aarav.patch(`/api/tasks/${id}`, { assigneeId: await idOf('ananya@contracttocode.in') });
    const priya = await login('priya');
    expect((await priya.get('/api/tasks')).body.tasks).toHaveLength(0);
    const ananya = await login('ananya');
    expect((await ananya.get('/api/tasks')).body.tasks[0].section).toBe('developers');
  });

  it('hides client names from people who can’t see that client', async () => {
    const { priya, id: leadId } = await newLead('Secret Client');
    const t = await priya.post('/api/tasks', { title: 'Send proposal', assigneeId: await idOf('priya@contracttocode.in'), clientId: leadId });
    expect(t.body.task.client).toMatchObject({ company: 'Secret Client' });
    // A developer may not attach a client they don't build.
    const rohan = await login('rohan');
    const bad = await rohan.post('/api/tasks', { title: 'x', assigneeId: await idOf('rohan@contracttocode.in'), clientId: leadId });
    expect(bad.status).toBe(400);
    // Founder assigns the BDE's task to a developer: the client name is hidden from him.
    const aarav = await login('aarav');
    await aarav.patch(`/api/tasks/${t.body.task.id}`, { assigneeId: await idOf('rohan@contracttocode.in') });
    const seen = (await rohan.get('/api/tasks')).body.tasks[0];
    expect(seen.client).toBeNull();
    expect(JSON.stringify(seen)).not.toContain('Secret Client');
  });

  it('saving a task never drops a client the editor can’t see, and /move ignores hidden neighbours', async () => {
    const { id: leadId } = await newLead('Hidden Client');
    const aarav = await login('aarav');
    const t = await aarav.post('/api/tasks', { title: 'Dev work', assigneeId: await idOf('rohan@contracttocode.in'), clientId: leadId });
    const rohan = await login('rohan');
    // The form sends clientId: null because Rohan sees no client.
    await rohan.patch(`/api/tasks/${t.body.task.id}`, { title: 'Dev work v2', clientId: null });
    const seen = (await aarav.get('/api/tasks')).body.tasks.find((x: { id: string }) => x.id === t.body.task.id);
    expect(seen).toMatchObject({ title: 'Dev work v2', client: { company: 'Hidden Client' } });

    const secret = await aarav.post('/api/tasks', { title: 'Founder only', assigneeId: await idOf('kavita@contracttocode.in') });
    const mine = await rohan.post('/api/tasks', { title: 'Mine', assigneeId: await idOf('rohan@contracttocode.in') });
    const moved = await rohan.post(`/api/tasks/${mine.body.task.id}/move`, { status: 'todo', beforeId: secret.body.task.id, afterId: null });
    expect(moved.status).toBe(200);
    expect(moved.body.task.order).not.toBe(secret.body.task.order + 1024);
  });

  it('drag and drop orders tasks within and across columns', async () => {
    const aarav = await login('aarav');
    const rohan = await idOf('rohan@contracttocode.in');
    const ids: string[] = [];
    for (const title of ['A', 'B', 'C']) ids.push((await aarav.post('/api/tasks', { title, assigneeId: rohan })).body.task.id);
    // Move C between A and B.
    await aarav.post(`/api/tasks/${ids[2]}/move`, { status: 'todo', beforeId: ids[0], afterId: ids[1] });
    const order = (await aarav.get('/api/tasks')).body.tasks.filter((t: { status: string }) => t.status === 'todo').map((t: { title: string }) => t.title);
    expect(order).toEqual(['A', 'C', 'B']);
    // Move B to Done.
    const moved = await aarav.post(`/api/tasks/${ids[1]}/move`, { status: 'done' });
    expect(moved.body.task.status).toBe('done');
    // Many drags into the same gap respace the column instead of breaking order.
    for (let i = 0; i < 60; i++) {
      await aarav.post(`/api/tasks/${ids[i % 2 === 0 ? 2 : 0]}/move`, { status: 'todo', beforeId: null, afterId: null });
    }
    expect((await aarav.get('/api/tasks')).body.tasks.filter((t: { status: string }) => t.status === 'todo')).toHaveLength(2);
  });

  it('only founders or the creator can delete', async () => {
    const vikram = await login('vikram');
    const t = await vikram.post('/api/tasks', { title: 'Mine', assigneeId: await idOf('priya@contracttocode.in') });
    const priya = await login('priya');
    expect(t.body.task.canDelete).toBe(true);
    expect((await del(priya, `/api/tasks/${t.body.task.id}`)).status).toBe(403);
    expect((await del(vikram, `/api/tasks/${t.body.task.id}`)).status).toBe(200);
  });

  it('sends task changes only to the right rooms', async () => {
    const priya = await login('priya');
    const sock = await h.socket(priya.cookie);
    const got: string[] = [];
    sock.onAny((e) => got.push(e));
    await makeTask('aarav', 'rohan');
    await wait(300);
    expect(got).not.toContain('task:changed');
  });
});

describe('Calendar', () => {
  const at = (date: string, hhmm: string) => `${date}T${hhmm}:00+05:30`;
  const today = () => istDate();

  it('BDE writes to their own calendar only; founders add holidays', async () => {
    const priya = await login('priya');
    const ok = await priya.post('/api/events', { calendar: 'bde', title: 'Pipeline review', start: at(today(), '10:00'), end: at(today(), '11:00') });
    expect(ok.status).toBe(201);
    for (const calendar of ['developers', 'founders', 'company', 'holiday']) {
      expect((await priya.post('/api/events', { calendar, title: 'x', start: at(today(), '10:00'), end: at(today(), '11:00') })).status).toBe(403);
    }
    const aarav = await login('aarav');
    const hol = await aarav.post('/api/events', { calendar: 'holiday', title: 'Republic Day', allDay: true, start: at('2027-01-26', '00:00'), end: at('2027-01-27', '00:00') });
    expect(hol.status).toBe(201);
    expect(hol.body.event.start).toBe('2027-01-25T18:30:00.000Z');
  });

  it('rejects bad times, long ranges and $-operators', async () => {
    const priya = await login('priya');
    expect((await priya.post('/api/events', { calendar: 'bde', title: 'x', start: at(today(), '11:00'), end: at(today(), '10:00') })).status).toBe(400);
    expect((await priya.get(`/api/events?from=${today()}&to=${addDays(today(), 90)}`)).status).toBe(400);
    expect((await priya.get('/api/events?from[$gt]=a&to=b')).status).toBe(400); // from missing → invalid
  });

  it('BDE never sees Developer or Founder calendars, unless invited', async () => {
    const aarav = await login('aarav');
    const rohan = await login('rohan');
    await rohan.post('/api/events', { calendar: 'developers', title: 'Dev standup', start: at(today(), '09:30'), end: at(today(), '09:45') });
    await aarav.post('/api/events', { calendar: 'founders', title: 'Board prep', start: at(today(), '12:00'), end: at(today(), '13:00') });
    const invite = await aarav.post('/api/events', {
      calendar: 'founders',
      title: 'Hiring chat',
      start: at(today(), '15:00'),
      end: at(today(), '15:30'),
      attendeeIds: [await idOf('priya@contracttocode.in')],
    });
    await aarav.post('/api/events', { calendar: 'company', title: 'All hands', start: at(today(), '17:00'), end: at(today(), '17:30') });

    const priya = await login('priya');
    const seen = (await priya.get(`/api/events?from=${today()}&to=${today()}`)).body.events.map((e: { title: string }) => e.title);
    expect(seen.sort()).toEqual(['All hands', 'Hiring chat']);
    const ev = invite.body.event.id;
    expect((await priya.patch(`/api/events/${ev}`, { calendar: 'founders', title: 'mine now', start: at(today(), '15:00'), end: at(today(), '15:30') })).status).toBe(403);
    expect((await del(priya, `/api/events/${ev}`)).status).toBe(403);

    const founderSees = (await aarav.get(`/api/events?from=${today()}&to=${today()}`)).body.events;
    expect(founderSees).toHaveLength(4);
  });

  it('shows deadlines from tasks and blockers from updates, by permission', async () => {
    const aarav = await login('aarav');
    await aarav.post('/api/tasks', { title: 'Ship v2', assigneeId: await idOf('rohan@contracttocode.in'), dueDate: today() });
    const priya = await login('priya');
    const bdeMarkers = (await priya.get(`/api/events?from=${addDays(today(), -3)}&to=${today()}`)).body.markers;
    expect(bdeMarkers.find((m: { title: string }) => m.title === 'Ship v2')).toBeUndefined();
    // Seeded data has blockers on other people's updates: a BDE sees none of theirs.
    const priyaId = await idOf('priya@contracttocode.in');
    expect(bdeMarkers.filter((m: { kind: string; person: { id: string } }) => m.kind === 'blocker' && m.person.id !== priyaId)).toHaveLength(0);
    const founderMarkers = (await aarav.get(`/api/events?from=${addDays(today(), -3)}&to=${today()}`)).body.markers;
    expect(founderMarkers.find((m: { title: string }) => m.title === 'Ship v2')).toBeTruthy();
    expect(founderMarkers.some((m: { kind: string }) => m.kind === 'blocker')).toBe(true);
  });

  it('deactivated people can’t be invited', async () => {
    const divya = await User.findOne({ email: 'divya@contracttocode.in' });
    const aarav = await login('aarav');
    const res = await aarav.post('/api/events', { calendar: 'company', title: 'x', start: at(today(), '10:00'), end: at(today(), '11:00'), attendeeIds: [divya!.id] });
    expect(res.status).toBe(400);
  });
});
