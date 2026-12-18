import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CHAT_PAGE } from '@hub/shared/chat.ts';
import { addDays, istDate } from '@hub/shared/updates.ts';
import { Channel, ChannelRead, Message, User } from '../src/db/models.ts';
import { idOf, startHarness, wait, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h.stop());
beforeEach(async () => h.reset());

const login = (who: string) => h.agent().login(`${who}@contracttocode.in`);
type Agent = Awaited<ReturnType<typeof login>>;
interface Chan {
  id: string;
  kind: string;
  section: string | null;
  name: string;
  unread: number;
}

async function channels(a: Agent): Promise<Chan[]> {
  const res = await a.get('/api/chat');
  expect(res.status).toBe(200);
  return res.body.channels;
}
const byName = async (a: Agent, name: string) => (await channels(a)).find((c) => c.name === name)!;

describe('Chat channels', () => {
  it('each person sees company chat, their own section, and founders see every section', async () => {
    const names = async (who: string) => (await channels(await login(who))).map((c) => c.name).sort();
    expect(await names('priya')).toEqual(['all-hands', 'bde']);
    expect(await names('rohan')).toEqual(['all-hands', 'developers']);
    expect(await names('aarav')).toEqual(['all-hands', 'bde', 'developers', 'founders']);
    expect(await names('kavita')).toEqual(['all-hands', 'bde', 'developers', 'founders']);
  });

  it('a BDE can’t read or post in the developers or founders channels (same 404 as a missing channel)', async () => {
    const aarav = await login('aarav');
    const dev = await byName(aarav, 'developers');
    const founders = await byName(aarav, 'founders');
    await aarav.post(`/api/chat/${dev.id}/messages`, { text: 'Secret dev plan' });
    const priya = await login('priya');
    for (const c of [dev, founders]) {
      expect((await priya.get(`/api/chat/${c.id}/messages`)).status).toBe(404);
      expect((await priya.post(`/api/chat/${c.id}/messages`, { text: 'hi' })).status).toBe(404);
      expect((await priya.post(`/api/chat/${c.id}/read`, { lastId: c.id })).status).toBe(404);
    }
    expect((await priya.get('/api/chat/0123456789abcdef01234567/messages')).status).toBe(404);
    expect((await priya.get('/api/chat/not-an-id/messages')).status).toBe(400);
  });

  it('messages appear for the section, count as unread, and reading clears the count', async () => {
    const priya = await login('priya');
    const bde = await byName(priya, 'bde');
    const sent = await priya.post(`/api/chat/${bde.id}/messages`, { text: 'Kaveri want an answer by Friday.' });
    expect(sent.status).toBe(201);
    expect(sent.body.message).toMatchObject({ text: 'Kaveri want an answer by Friday.', author: { name: 'Priya Nair' } });
    // Your own message is never unread for you.
    expect((await byName(priya, 'bde')).unread).toBe(0);

    const vikram = await login('vikram');
    expect((await byName(vikram, 'bde')).unread).toBe(1);
    const aarav = await login('aarav');
    expect((await byName(aarav, 'bde')).unread).toBe(1);
    const list = await vikram.get(`/api/chat/${bde.id}/messages`);
    expect(list.body.messages.map((m: { text: string }) => m.text)).toEqual(['Kaveri want an answer by Friday.']);
    await vikram.post(`/api/chat/${bde.id}/read`, { lastId: sent.body.message.id });
    expect((await byName(vikram, 'bde')).unread).toBe(0);
    expect((await byName(aarav, 'bde')).unread).toBe(1);
  });

  it('validates messages and rejects $-operators', async () => {
    const priya = await login('priya');
    const bde = await byName(priya, 'bde');
    expect((await priya.post(`/api/chat/${bde.id}/messages`, { text: '   ' })).status).toBe(400);
    expect((await priya.post(`/api/chat/${bde.id}/messages`, { text: 'x'.repeat(4001) })).status).toBe(400);
    expect((await priya.post(`/api/chat/${bde.id}/messages`, { text: { $gt: '' } })).status).toBe(400);
    expect((await priya.post(`/api/chat/${bde.id}/read`, { lastId: { $gt: '' } })).status).toBe(400);
    expect((await priya.get(`/api/chat/${bde.id}/messages?before[$gt]=a`)).status).toBe(200);
  });

  it('pages history from newest to oldest', async () => {
    const priya = await login('priya');
    const bde = await byName(priya, 'bde');
    const userId = await idOf('priya@contracttocode.in');
    await Message.insertMany(
      Array.from({ length: CHAT_PAGE + 5 }, (_, i) => ({ channelId: bde.id, authorId: userId, text: `m${i}` })),
    );
    const first = await priya.get(`/api/chat/${bde.id}/messages`);
    expect(first.body.messages).toHaveLength(CHAT_PAGE);
    expect(first.body.more).toBe(true);
    expect(first.body.messages.at(-1).text).toBe(`m${CHAT_PAGE + 4}`);
    const older = await priya.get(`/api/chat/${bde.id}/messages?before=${first.body.messages[0].id}`);
    expect(older.body.messages.map((m: { text: string }) => m.text)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    expect(older.body.more).toBe(false);
  });
});

describe('Direct messages', () => {
  it('only the two people in a DM can read it', async () => {
    const priya = await login('priya');
    const rohanId = await idOf('rohan@contracttocode.in');
    const dm = await priya.post('/api/chat/dm', { userId: rohanId });
    expect(dm.status).toBe(200);
    expect(dm.body.channel).toMatchObject({ kind: 'dm', name: 'Rohan Kulkarni' });
    // Starting it again opens the same conversation.
    expect((await priya.post('/api/chat/dm', { userId: rohanId })).body.channel.id).toBe(dm.body.channel.id);
    await priya.post(`/api/chat/${dm.body.channel.id}/messages`, { text: 'Can you look at the BlueDart portal?' });

    const rohan = await login('rohan');
    const theirs = (await channels(rohan)).find((c) => c.kind === 'dm')!;
    expect(theirs).toMatchObject({ id: dm.body.channel.id, name: 'Priya Nair', unread: 1 });
    // Not even founders read other people's DMs.
    for (const who of ['vikram', 'ananya', 'aarav']) {
      const a = await login(who);
      expect((await a.get(`/api/chat/${dm.body.channel.id}/messages`)).status).toBe(404);
      expect((await channels(a)).some((c) => c.kind === 'dm')).toBe(false);
    }
    expect((await priya.post('/api/chat/dm', { userId: await idOf('priya@contracttocode.in') })).status).toBe(400);
  });

  it('a deactivated person loses chat at once, and can’t be messaged', async () => {
    const priya = await login('priya');
    const rohanId = await idOf('rohan@contracttocode.in');
    const dm = (await priya.post('/api/chat/dm', { userId: rohanId })).body.channel;
    const rohan = await login('rohan');
    const sock = await h.socket(rohan.cookie);
    const aarav = await login('aarav');
    expect((await aarav.post(`/api/people/${rohanId}/deactivate`, {})).status).toBe(200);
    await wait(200);
    expect(sock.connected).toBe(false);
    expect((await rohan.get('/api/chat')).status).toBe(401);
    const res = await priya.post(`/api/chat/${dm.id}/messages`, { text: 'Still there?' });
    expect(res.status).toBe(409);
    expect((await priya.post('/api/chat/dm', { userId: rohanId })).status).toBe(400);
  });
});

describe('Chat sockets', () => {
  it('tells only people who can read the channel, with ids only', async () => {
    const priya = await login('priya');
    const rohan = await login('rohan');
    const aarav = await login('aarav');
    const [sp, sr, sa] = await Promise.all([h.socket(priya.cookie), h.socket(rohan.cookie), h.socket(aarav.cookie)]);
    const got: Record<string, unknown[][]> = { priya: [], rohan: [], aarav: [] };
    sp.onAny((...a) => got.priya!.push(a));
    sr.onAny((...a) => got.rohan!.push(a));
    sa.onAny((...a) => got.aarav!.push(a));
    const bde = await byName(priya, 'bde');
    await priya.post(`/api/chat/${bde.id}/messages`, { text: 'Pipeline update' });
    await wait(300);
    const newMsg = (xs: unknown[][]) => xs.filter((x) => x[0] === 'message:new');
    expect(newMsg(got.priya!)).toHaveLength(1);
    expect(newMsg(got.aarav!)).toHaveLength(1);
    expect(newMsg(got.rohan!)).toHaveLength(0);
    expect(newMsg(got.aarav!)[0]![1]).toEqual({ channelId: bde.id });
    expect(JSON.stringify(got)).not.toContain('Pipeline update');
  });
});

describe('Discuss in chat', () => {
  async function postedUpdate(who: string, blockers: string) {
    const a = await login(who);
    const date = istDate();
    expect((await a.put('/api/updates/me/today', { date, done: 'Worked on it', next: 'More work', blockers, metrics: {} })).status).toBe(200);
    const res = await a.post('/api/updates/me/today/post', { date });
    expect(res.status).toBe(200);
    return res.body.update.id as string;
  }

  it('only a founder can post an update to its section channel', async () => {
    const id = await postedUpdate('ananya', 'Waiting on the webhook secret');
    const priya = await login('priya');
    expect((await priya.post(`/api/updates/${id}/discuss`, {})).status).toBe(404);
    const ananya = await login('ananya');
    expect((await ananya.post(`/api/updates/${id}/discuss`, {})).status).toBe(403);

    const aarav = await login('aarav');
    const res = await aarav.post(`/api/updates/${id}/discuss`, { text: 'Who can chase FinServe?' });
    expect(res.status).toBe(201);
    const dev = await byName(aarav, 'developers');
    expect(res.body.channelId).toBe(dev.id);
    const msgs = (await ananya.get(`/api/chat/${dev.id}/messages`)).body.messages;
    expect(msgs.at(-1)).toMatchObject({ text: 'Who can chase FinServe?', about: { label: expect.stringContaining('About Ananya’s update') } });
    // Teammates don't see each other's blocker text, so the chat message never quotes it.
    expect(JSON.stringify(msgs)).not.toContain('Waiting on the webhook secret');
    // BDEs never see it.
    expect((await priya.get(`/api/chat/${dev.id}/messages`)).status).toBe(404);
  });
});

describe('Chat reliability (review findings)', () => {
  it('one person is one DM, however the id is spelled', async () => {
    const priya = await login('priya');
    const rohanId = await idOf('rohan@contracttocode.in');
    const a = await priya.post('/api/chat/dm', { userId: rohanId });
    const b = await priya.post('/api/chat/dm', { userId: rohanId.toUpperCase() });
    expect(b.body.channel.id).toBe(a.body.channel.id);
    expect(await Channel.countDocuments({ kind: 'dm' })).toBe(1);
    const self = (await idOf('priya@contracttocode.in')).toUpperCase();
    expect((await priya.post('/api/chat/dm', { userId: self })).status).toBe(400);
  });

  it('retrying a message that did arrive does not post it twice', async () => {
    const priya = await login('priya');
    const bde = await byName(priya, 'bde');
    const body = { text: 'Sent once', clientId: '3f0f8c1e-6f0e-4f3c-9d57-0a6a3b1c2d4e' };
    const first = await priya.post(`/api/chat/${bde.id}/messages`, body);
    const again = await priya.post(`/api/chat/${bde.id}/messages`, body);
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.body.message.id).toBe(first.body.message.id);
    expect(await Message.countDocuments({ channelId: bde.id })).toBe(1);
    // The id only means something for its own author.
    const vikram = await login('vikram');
    expect((await vikram.post(`/api/chat/${bde.id}/messages`, body)).body.message.id).not.toBe(first.body.message.id);
    expect((await priya.post(`/api/chat/${bde.id}/messages`, { text: 'x', clientId: 'nope' })).status).toBe(400);
  });

  it('read markers survive simultaneous first reads and never move back', async () => {
    const priya = await login('priya');
    const vikram = await login('vikram');
    const bde = await byName(priya, 'bde');
    const ids: string[] = [];
    for (const text of ['one', 'two']) ids.push((await priya.post(`/api/chat/${bde.id}/messages`, { text })).body.message.id);
    const all = await Promise.all(
      Array.from({ length: 8 }, (_, i) => vikram.post(`/api/chat/${bde.id}/read`, { lastId: ids[i % 2] })),
    );
    expect(all.map((r) => r.status)).toEqual(Array(8).fill(200));
    await vikram.post(`/api/chat/${bde.id}/read`, { lastId: ids[0] });
    expect((await byName(vikram, 'bde')).unread).toBe(0);
    expect(await ChannelRead.countDocuments({ userId: await idOf('vikram@contracttocode.in') })).toBe(1);
  });

  it('history from before someone joined is not unread for them', async () => {
    const priya = await login('priya');
    const bde = await byName(priya, 'bde');
    await priya.post(`/api/chat/${bde.id}/messages`, { text: 'Old news' });
    await User.collection.updateOne({ email: 'vikram@contracttocode.in' }, { $set: { createdAt: new Date(Date.now() + 5000) } });
    expect((await byName(await login('vikram'), 'bde')).unread).toBe(0);
    expect((await byName(await login('sneha'), 'bde')).unread).toBe(1);
  });

  it('online status is only given to founders and section-mates', async () => {
    const rohan = await login('rohan');
    await h.socket(rohan.cookie);
    const seen = async (who: string) =>
      (await (await login(who)).get('/api/chat/people')).body.people.find((p: { name: string }) => p.name === 'Rohan Kulkarni').online;
    expect(await seen('aarav')).toBe(true);
    expect(await seen('ananya')).toBe(true);
    expect(await seen('priya')).toBeNull();
  });

  it('limits how fast one person can send messages', async () => {
    const priya = await login('priya');
    const bde = await byName(priya, 'bde');
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) codes.push((await priya.post(`/api/chat/${bde.id}/messages`, { text: `m${i}` })).status);
    expect(codes.slice(0, 30).every((c) => c === 201)).toBe(true);
    expect(codes[30]).toBe(429);
  });

  it('a section page can show an earlier day, with the same permissions', async () => {
    const ananya = await login('ananya');
    const yesterday = addDays(istDate(), -1);
    const res = await ananya.get(`/api/sections/developers?date=${yesterday}`);
    expect(res.status).toBe(200);
    expect(res.body.section.date).toBe(yesterday);
    for (const u of res.body.section.updates) expect(u).not.toHaveProperty('blockers');
    expect((await ananya.get(`/api/sections/bde?date=${yesterday}`)).status).toBe(403);
    expect((await ananya.get(`/api/sections/developers?date=${addDays(istDate(), 1)}`)).status).toBe(400);
  });
});
