import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import type { ActiveCall } from '@hub/shared/types.ts';
import { Call, CallVisit, Channel, Session, User } from '../src/db/models.ts';
import { livekitBackend } from '../src/calls/livekit.ts';
import { createCalls } from '../src/calls/service.ts';
import { pollingRealtime } from '../src/realtime/io.ts';
import { loadEnv } from '../src/config/env.ts';
import { idOf, startHarness, type Agent, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, 60_000);
afterAll(() => h.stop());
beforeEach(() => h.reset());

const login = (who: string) => h.agent().login(`${who}@contracttocode.in`);
const channelId = async (key: string) => (await Channel.findOne({ key }))!.id as string;
const token = (a: Agent, id: string) => a.post(`/api/calls/${id}/token`);
const calls = async (a: Agent) => (await a.get('/api/calls')).body.calls as ActiveCall[];
/** Gets a token and connects with it, as the browser would. */
async function joinCall(a: Agent, id: string, at?: Date) {
  const res = await token(a, id);
  expect(res.status).toBe(200);
  const sid = h.livekit.connect(res.body.token, at);
  await h.calls.check();
  return sid;
}
const hook = (event: string, room: string, sid = '', auth: string | null = 'signed') =>
  fetch(`${h.baseUrl}/api/livekit/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/webhook+json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify({ event, room, sid }),
  });

describe('Who can join a call', () => {
  it('follows the channel rules, with the same answer for hidden and missing channels', async () => {
    const [priya, ananya, aarav] = [await login('priya'), await login('ananya'), await login('aarav')];
    const id = Object.fromEntries(
      await Promise.all(
        ['company', 'section:bde', 'section:developers', 'section:founders'].map(async (k) => [
          k,
          await channelId(k),
        ]),
      ),
    ) as Record<string, string>;
    const status = async (a: Agent) =>
      Promise.all(Object.values(id).map(async (c) => (await token(a, c)).status));
    expect(await status(priya)).toEqual([200, 200, 404, 404]);
    expect(await status(ananya)).toEqual([200, 404, 200, 404]);
    expect(await status(aarav)).toEqual([200, 200, 200, 200]);
    const hidden = await token(priya, id['section:developers']!);
    const missing = await token(priya, '0123456789abcdef01234567');
    expect(hidden.body).toEqual(missing.body);
    expect((await token(priya, 'nope')).status).toBe(400);
    expect((await token(h.agent(), id.company!)).status).toBe(401);
  });

  it('a direct call is only for its two people: founders can’t join or see it', async () => {
    const [priya, rohan, aarav] = [await login('priya'), await login('rohan'), await login('aarav')];
    const dm = (await priya.post('/api/chat/dm', { userId: await idOf('rohan@contracttocode.in') })).body
      .channel.id as string;
    expect((await token(aarav, dm)).status).toBe(404);
    await joinCall(priya, dm);
    expect(await calls(aarav)).toEqual([]);
    const [seen] = await calls(rohan);
    expect(seen).toMatchObject({ channelId: dm, kind: 'dm', name: 'Priya Nair' });
    const mine = (await calls(priya))[0]!;
    expect(mine.name).toBe('Rohan Kulkarni');
  });

  it('a BDE never learns that developers or founders are in a call', async () => {
    const [priya, rohan, aarav] = [await login('priya'), await login('rohan'), await login('aarav')];
    const dev = await channelId('section:developers');
    const socket = await h.socket(priya.cookie);
    const heard: unknown[] = [];
    socket.onAny((event: string, p: unknown) => event === 'call:changed' && heard.push(p));
    const devSocket = await h.socket(rohan.cookie);
    const told = new Promise((r) => devSocket.once('call:changed', r));
    await joinCall(rohan, dev);
    await joinCall(aarav, await channelId('section:founders'));
    expect(await told).toEqual({ channelId: dev }); // ids only
    expect(heard).toEqual([]);
    expect(await calls(priya)).toEqual([]);
    expect((await calls(aarav)).map((c) => c.name).sort()).toEqual(['developers', 'founders']);
    expect((await calls(rohan)).map((c) => c.name)).toEqual(['developers']);
  });

  it('minutes used are for founders only', async () => {
    expect((await (await login('priya')).get('/api/calls/usage')).status).toBe(403);
    expect((await (await login('ananya')).get('/api/calls/usage')).status).toBe(403);
    expect((await (await login('kavita')).get('/api/calls/usage')).status).toBe(200);
  });

  it('limits how often one person can ask to join', async () => {
    const priya = await login('priya');
    const bde = await channelId('section:bde');
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) codes.push((await token(priya, bde)).status);
    expect(codes.slice(0, 20).every((c) => c === 200)).toBe(true);
    expect(codes[20]).toBe(429);
  });
});

describe('Access ends at once', () => {
  it('deactivating someone removes them from the call, and an old token is no use', async () => {
    const [aarav, rohan] = [await login('aarav'), await login('rohan')];
    const dev = await channelId('section:developers');
    const pass = (await token(rohan, dev)).body.token as string;
    h.livekit.connect(pass);
    await h.calls.check();
    const rohanId = await idOf('rohan@contracttocode.in');
    expect((await aarav.post(`/api/people/${rohanId}/deactivate`)).status).toBe(200);
    await vi.waitFor(() => expect(h.livekit.removed).toContain(`channel-${dev}|${rohanId}`));
    await vi.waitFor(async () => expect(await calls(aarav)).toEqual([]));
    // Coming back with the token they still have: put out as soon as LiveKit reports it.
    h.livekit.removed = [];
    const sid = h.livekit.connect(pass);
    expect((await hook('participant_joined', `channel-${dev}`, sid)).status).toBe(200);
    await vi.waitFor(() => expect(h.livekit.removed).toContain(`channel-${dev}|${rohanId}`));
    expect(await calls(aarav)).toEqual([]);
  });

  it('a new role keeps company calls and ends the old section’s', async () => {
    const [aarav, priya] = [await login('aarav'), await login('priya')];
    const [bde, company] = [await channelId('section:bde'), await channelId('company')];
    await joinCall(priya, bde);
    await joinCall(priya, company);
    const priyaId = await idOf('priya@contracttocode.in');
    expect((await aarav.patch(`/api/people/${priyaId}`, { role: 'developer' })).status).toBe(200);
    await vi.waitFor(() => expect(h.livekit.removed).toEqual([`channel-${bde}|${priyaId}`]));
    await vi.waitFor(async () => expect((await calls(aarav)).map((c) => c.name)).toEqual(['all-hands']));
  });

  it('a password reset ends their calls; signing out ends only calls from that browser', async () => {
    const [aarav, laptop, phone] = [await login('aarav'), await login('priya'), await login('priya')];
    const bde = await channelId('section:bde');
    const priyaId = await idOf('priya@contracttocode.in');
    await joinCall(phone, bde);
    await laptop.post('/api/auth/logout');
    await h.calls.check();
    expect(h.livekit.removed).toEqual([]);
    await phone.post('/api/auth/logout');
    await vi.waitFor(() => expect(h.livekit.removed).toEqual([`channel-${bde}|${priyaId}`]));
    h.livekit.removed = [];
    await joinCall(await login('priya'), bde);
    await aarav.post(`/api/people/${priyaId}/reset-password`);
    await vi.waitFor(() => expect(h.livekit.removed).toContain(`channel-${bde}|${priyaId}`));
  });

  it('asking for a pass on another device doesn’t change who the first one belongs to', async () => {
    const [laptop, phone] = [await login('priya'), await login('priya')];
    const bde = await channelId('section:bde');
    const priyaId = await idOf('priya@contracttocode.in');
    await joinCall(laptop, bde);
    expect((await token(phone, bde)).status).toBe(200); // never connects
    await phone.post('/api/auth/logout');
    await h.calls.check();
    expect(h.livekit.removed).toEqual([]);
    await laptop.post('/api/auth/logout');
    await vi.waitFor(() => expect(h.livekit.removed).toEqual([`channel-${bde}|${priyaId}`]));
  });

  it('a pass fetched before deactivation is no use, even if LiveKit’s message never arrives', async () => {
    const [aarav, rohan] = [await login('aarav'), await login('rohan')];
    const dev = await channelId('section:developers');
    const rohanId = await idOf('rohan@contracttocode.in');
    const pass = (await token(rohan, dev)).body.token as string;
    await aarav.post(`/api/people/${rohanId}/deactivate`);
    h.livekit.connect(pass);
    await h.calls.check();
    expect(h.livekit.removed).toContain(`channel-${dev}|${rohanId}`);
    expect(await calls(aarav)).toEqual([]);
  });

  it('a sign-in that runs out ends the call it joined', async () => {
    const rohan = await login('rohan');
    const dev = await channelId('section:developers');
    const rohanId = await idOf('rohan@contracttocode.in');
    await joinCall(rohan, dev);
    await Session.updateMany({ userId: rohanId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await h.calls.check();
    expect(h.livekit.removed).toContain(`channel-${dev}|${rohanId}`);
  });

  it('nobody can call someone who is deactivated', async () => {
    const [aarav, priya] = [await login('aarav'), await login('priya')];
    const rohanId = await idOf('rohan@contracttocode.in');
    const dm = (await priya.post('/api/chat/dm', { userId: rohanId })).body.channel.id as string;
    await aarav.post(`/api/people/${rohanId}/deactivate`);
    expect((await token(priya, dm)).status).toBe(409);
  });

  it('if LiveKit can’t be reached at that moment, the next check still removes them', async () => {
    const [aarav, rohan] = [await login('aarav'), await login('rohan')];
    const dev = await channelId('section:developers');
    await joinCall(rohan, dev);
    h.livekit.down = true;
    const rohanId = await idOf('rohan@contracttocode.in');
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await aarav.post(`/api/people/${rohanId}/deactivate`)).status).toBe(200);
    await vi.waitFor(() => expect(quiet).toHaveBeenCalled());
    quiet.mockRestore();
    h.livekit.down = false;
    await h.calls.check();
    expect(h.livekit.removed).toContain(`channel-${dev}|${rohanId}`);
  });
});

describe('Live calls and minutes', () => {
  it('shows who is in a call until the last person leaves', async () => {
    const [priya, vikram] = [await login('priya'), await login('vikram')];
    const bde = await channelId('section:bde');
    const a = await joinCall(priya, bde);
    const b = await joinCall(vikram, bde);
    expect((await calls(priya))[0]!.people.map((p) => p.name)).toEqual(['Priya Nair', 'Vikram Joshi']);
    h.livekit.hangUp(a);
    await hook('participant_left', `channel-${bde}`, a);
    await vi.waitFor(async () => expect((await calls(priya))[0]!.people).toHaveLength(1));
    h.livekit.hangUp(b);
    await hook('room_finished', `channel-${bde}`);
    await vi.waitFor(async () => expect(await calls(priya)).toEqual([]));
    await joinCall(priya, bde);
    expect(await Call.countDocuments({ channelId: bde })).toBe(2); // a new call, not the old one again
  });

  it('repeated, late and simultaneous events never count someone twice', async () => {
    const priya = await login('priya');
    const bde = await channelId('section:bde');
    const sid = h.livekit.connect((await token(priya, bde)).body.token);
    await Promise.all(Array.from({ length: 12 }, () => hook('participant_joined', `channel-${bde}`, sid)));
    await h.calls.check();
    expect(await Call.countDocuments({ open: true })).toBe(1);
    expect(await CallVisit.countDocuments({})).toBe(1);
    h.livekit.hangUp(sid);
    await hook('participant_left', `channel-${bde}`, sid);
    await hook('participant_joined', `channel-${bde}`, sid); // arrives late
    await h.calls.check();
    expect(await calls(priya)).toEqual([]);
  });

  it('someone LiveKit briefly loses sight of is back in the same call, counted once', async () => {
    const priya = await login('priya');
    const bde = await channelId('section:bde');
    await joinCall(priya, bde);
    const room = h.livekit.rooms.get(`channel-${bde}`)!;
    h.livekit.rooms.set(`channel-${bde}`, []);
    await h.calls.check();
    expect(await calls(priya)).toEqual([]);
    h.livekit.rooms.set(`channel-${bde}`, room);
    await h.calls.check();
    await h.calls.check();
    expect((await calls(priya))[0]!.people).toHaveLength(1);
    expect(await CallVisit.countDocuments({})).toBe(1);
    expect(await Call.countDocuments({})).toBe(2);
  });

  it('a direct call only shows in the founders’ minutes once it’s over', async () => {
    const [aarav, priya] = [await login('aarav'), await login('priya')];
    const dm = (await priya.post('/api/chat/dm', { userId: await idOf('rohan@contracttocode.in') })).body
      .channel.id as string;
    const minutes = async () => (await aarav.get('/api/calls/usage')).body.usage.minutes as number;
    const sid = await joinCall(priya, dm, new Date(Math.max(Date.now() - 1000, 0)));
    expect(await minutes()).toBe(0);
    h.livekit.hangUp(sid);
    await h.calls.check();
    expect(await minutes()).toBe(1);
  });

  it('adds up this month’s minutes per person and warns from 80%', async () => {
    const [aarav, priya] = [await login('aarav'), await login('priya')];
    const bde = await channelId('section:bde');
    const now = Date.now();
    const visit = (sid: string, joined: number, left: number | null) => ({
      sid,
      callId: bde,
      channelId: bde,
      userId: bde,
      joinedAt: new Date(joined),
      leftAt: left === null ? null : new Date(left),
    });
    const usage = async () => (await aarav.get('/api/calls/usage')).body.usage;
    expect(await usage()).toEqual({ minutes: 0, limit: 5000, warn: false });
    const start = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
    await CallVisit.create([
      visit('a', start, start + 90_000), // 1.5 → 2 minutes
      visit('b', start, start + 3997 * 60_000),
      visit('old', start - 86_400_000, start - 80_000_000), // last month
    ]);
    expect(await usage()).toEqual({ minutes: 3999, limit: 5000, warn: false });
    await CallVisit.create([visit('c', start, start + 60_000)]);
    expect((await usage()).warn).toBe(true);
    await CallVisit.create([visit('d', start, start + 1000 * 60_000)]);
    expect((await token(priya, bde)).body.outOfMinutes).toBe(true);
    h.livekit.down = true;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const refused = await token(priya, bde);
    quiet.mockRestore();
    expect(refused.status).toBe(503);
    expect(refused.body.error.message).toContain('used up');
  });
});

describe('LiveKit tokens and webhooks (real signing)', () => {
  const key = 'testkey';
  const secret = 'a-test-secret-that-is-long-enough-for-hs256';
  const base = { NODE_ENV: 'test', MONGODB_URI: 'x', APP_ORIGIN: 'http://localhost:1' } as const;
  const env = loadEnv({
    ...base,
    LIVEKIT_URL: 'ws://127.0.0.1:1',
    LIVEKIT_API_KEY: key,
    LIVEKIT_API_SECRET: secret,
  });
  const lk = livekitBackend(env)!;
  const sign = async (body: string, s = secret) => {
    const t = new AccessToken(key, s, { ttl: 60 });
    t.sha256 = createHash('sha256').update(body).digest('base64');
    return t.toJwt();
  };

  it('a token opens one room, for two minutes, with no admin powers', async () => {
    const jwt = await lk.token('channel-abc', { id: 'u1', name: 'Priya Nair', section: 'bde', grant: 'g1' });
    const claims = (await new TokenVerifier(key, secret).verify(jwt)) as Record<string, unknown> & {
      video: object;
    };
    expect(claims.video).toEqual({
      room: 'channel-abc',
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
      canPublishSources: ['microphone', 'camera', 'screen_share', 'screen_share_audio'],
    });
    const { exp, nbf } = JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()) as {
      exp: number;
      nbf: number;
    };
    expect(exp - nbf).toBe(120);
    expect(jwt).not.toContain(secret);
  });

  it('a room LiveKit no longer knows is an empty one, other errors are errors', async () => {
    const answers = [
      new Response(JSON.stringify({ code: 'not_found', msg: 'requested room does not exist' }), {
        status: 404,
      }),
      new Response(JSON.stringify({ code: 'internal', msg: 'x' }), { status: 500 }),
    ];
    const net = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answers.shift() ?? answers[0]!);
    expect(await lk.people('channel-gone')).toEqual([]);
    answers.push(new Response('{}', { status: 500 }), new Response('{}', { status: 500 }));
    await expect(lk.people('channel-gone')).rejects.toThrow();
    net.mockRestore();
  });

  it('the browser may only connect to our own LiveKit, and only this site may use the camera', async () => {
    const res = await h.agent().get('/api/auth/me');
    expect(res.headers['content-security-policy']).toMatch(/connect-src [^;]*'self'/);
    expect(res.headers['permissions-policy']).toContain('camera=(self)');
    expect(res.headers['permissions-policy']).toContain('microphone=(self)');
  });

  it('accepts only webhooks signed with our secret for exactly that body', async () => {
    const body = JSON.stringify({
      event: 'participant_left',
      room: { name: 'channel-x' },
      participant: { sid: 'PA_1' },
    });
    expect(await lk.readWebhook(body, await sign(body))).toEqual({
      event: 'participant_left',
      room: 'channel-x',
      sid: 'PA_1',
    });
    await expect(lk.readWebhook(body, undefined)).rejects.toThrow();
    await expect(lk.readWebhook(body, await sign(body, `${secret}x`))).rejects.toThrow();
    await expect(lk.readWebhook(body.replace('PA_1', 'PA_2'), await sign(body))).rejects.toThrow();
  });

  it('the webhook address refuses unsigned requests', async () => {
    expect((await hook('room_finished', 'channel-x', '', null)).status).toBe(401);
    expect((await hook('room_finished', 'channel-x', '', 'forged')).status).toBe(401);
  });

  it('settings: all three or none, and encrypted in production', () => {
    expect(() => loadEnv({ ...base, LIVEKIT_URL: 'wss://x.livekit.cloud' })).toThrow('together');
    expect(livekitBackend(loadEnv({ ...base, LIVEKIT_URL: '', LIVEKIT_API_KEY: '' }))).toBeNull();
    const prod = {
      NODE_ENV: 'production',
      MONGODB_URI: 'x',
      APP_ORIGIN: 'https://hub.test',
      TRUST_PROXY: '1',
    };
    expect(() =>
      loadEnv({ ...prod, LIVEKIT_URL: 'ws://calls.test', LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret }),
    ).toThrow('wss://');
  });
});

describe('Without an always-on server (Vercel)', () => {
  it('asking which calls are on compares first; losing access ends the call after the answer', async () => {
    const work: Promise<unknown>[] = [];
    const keepAlive = (p: Promise<unknown>) => void work.push(p);
    const realtime = pollingRealtime(keepAlive);
    const service = createCalls(h.livekit, realtime, { poll: false, checkOnRead: true, keepAlive });
    const id = await channelId('section:developers');
    const rohan = await login('rohan');
    const rohanId = await idOf('rohan@contracttocode.in');
    const sid = h.livekit.connect((await token(rohan, id)).body.token);

    // Nobody told us about the connection: asking is enough.
    const seen = await service.active({ id: rohanId, role: 'developer' });
    expect(seen.map((c) => c.people.map((p) => p.id))).toEqual([[rohanId]]);

    await User.updateOne({ _id: rohanId }, { $set: { status: 'deactivated' } });
    realtime.revokeUser(rohanId);
    expect(work.length).toBeGreaterThan(0); // handed over, so the function stays awake for it
    await Promise.all(work);
    expect(h.livekit.removed).toEqual([`channel-${id}|${rohanId}`]);
    expect((await CallVisit.findOne({ sid }))!.leftAt).not.toBeNull();
  });

  it('tries again when LiveKit doesn’t answer', async () => {
    const work: Promise<unknown>[] = [];
    const keepAlive = (p: Promise<unknown>) => void work.push(p);
    const realtime = pollingRealtime(keepAlive);
    createCalls(h.livekit, realtime, { poll: false, checkOnRead: true, keepAlive });
    const id = await channelId('section:developers');
    const rohan = await login('rohan');
    const rohanId = await idOf('rohan@contracttocode.in');
    await joinCall(rohan, id);
    await Session.deleteMany({ userId: rohanId });
    h.livekit.down = true;
    realtime.revokeUser(rohanId);
    await work[0];
    expect(h.livekit.removed).toEqual([]);
    h.livekit.down = false;
    for (let i = 0; i < work.length; i++) await work[i]; // later tries add themselves
    expect(h.livekit.removed).toEqual([`channel-${id}|${rohanId}`]);
  });
});

describe('Ringing', () => {
  const dmOf = async (a: Agent, other: string) =>
    (await a.post('/api/chat/dm', { userId: await idOf(`${other}@contracttocode.in`) })).body.channel.id as string;

  it('a new call rings for those it’s for, until they join, decline or time passes', async () => {
    const [priya, rohan, aarav] = [await login('priya'), await login('rohan'), await login('aarav')];
    const id = await dmOf(priya, 'rohan');
    expect(id).toMatch(/^[0-9a-f]{24}$/);
    await joinCall(priya, id);
    expect((await calls(rohan))[0]).toMatchObject({ channelId: id, ringing: true, declined: [] });
    expect((await calls(priya))[0]!.ringing).toBe(false); // the caller

    // Only the two people may decline it.
    expect((await aarav.post(`/api/calls/${id}/decline`)).status).toBe(404);
    expect((await rohan.post(`/api/calls/${id}/decline`)).status).toBe(200);
    expect((await calls(rohan))[0]!.ringing).toBe(false);
    expect((await calls(priya))[0]!.declined).toEqual([await idOf('rohan@contracttocode.in')]);
  });

  it('a section call rings for the section, keeps who declined private, and stops after 45 seconds', async () => {
    const [rohan, ananya, karthik, priya] = [await login('rohan'), await login('ananya'), await login('karthik'), await login('priya')];
    const id = await channelId('section:developers');
    const first = await joinCall(rohan, id);
    expect((await calls(ananya))[0]!.ringing).toBe(true);
    expect(await calls(priya)).toEqual([]);
    expect((await priya.post(`/api/calls/${id}/decline`)).status).toBe(404);
    await ananya.post(`/api/calls/${id}/decline`);
    expect((await calls(karthik))[0]).toMatchObject({ ringing: true, declined: [] });
    // Leaving while others stay doesn't ring you back.
    await joinCall(await login('siddharth'), id);
    h.livekit.hangUp(first);
    await h.calls.check();
    expect((await calls(rohan))[0]!.ringing).toBe(false);
    await Call.updateOne({ open: true }, { $set: { startedAt: new Date(Date.now() - 46_000) } });
    expect((await calls(karthik))[0]!.ringing).toBe(false);
  });

  it('the quick check follows the same rules and changes with every message and read', async () => {
    const [rohan, ananya, priya] = [await login('rohan'), await login('ananya'), await login('priya')];
    expect((await h.agent().get('/api/pulse')).status).toBe(401);
    const pulse = async (a: Agent) => (await a.get('/api/pulse')).body as { chat: string; calls: { calls: ActiveCall[] } };
    const id = await channelId('section:developers');
    const before = { ananya: await pulse(ananya), priya: await pulse(priya) };
    expect((await pulse(ananya)).chat).toBe(before.ananya.chat);
    const sent = await rohan.post(`/api/chat/${id}/messages`, { text: 'hello', clientId: crypto.randomUUID() });
    const after = await pulse(ananya);
    expect(after.chat).not.toBe(before.ananya.chat);
    expect((await pulse(priya)).chat).toBe(before.priya.chat); // a BDE learns nothing about developers' messages
    await ananya.post(`/api/chat/${id}/read`, { lastId: sent.body.message.id });
    expect((await pulse(ananya)).chat).not.toBe(after.chat);
    await joinCall(rohan, id);
    expect((await pulse(ananya)).calls.calls).toHaveLength(1);
    expect((await pulse(priya)).calls.calls).toEqual([]);
  });
});
