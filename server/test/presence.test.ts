import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { ChatPerson, Pulse } from '@hub/shared/types.ts';
import { createApp, serveApp } from '../src/app.ts';
import { loadEnv } from '../src/config/env.ts';
import { Session, User } from '../src/db/models.ts';
import { pollingRealtime } from '../src/realtime/io.ts';
import { Agent, idOf, startHarness, type Harness } from './harness.ts';

// Online status without live connections: the same app, started the way Vercel starts it.
let h: Harness;
let server: http.Server;
let site: { baseUrl: string; origin: string };
beforeAll(async () => {
  h = await startHarness();
  server = http.createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const env = loadEnv({ NODE_ENV: 'test', MONGODB_URI: 'x', APP_ORIGIN: origin, CLIENT_DIST: '/nonexistent' });
  serveApp(server, createApp({ env, realtime: pollingRealtime(() => undefined) }));
  site = { baseUrl: origin, origin };
}, 60_000);
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.stop();
});
beforeEach(() => h.reset());

const login = (who: string) => new Agent(site).login(`${who}@contracttocode.in`);
const pulse = async (a: Agent) => (await a.get('/api/pulse')).body as Pulse;
const again = () => new Promise((r) => setTimeout(r, 3100)); // the answer is kept for 3 s
async function online(viewer: Agent, who: string) {
  const id = await idOf(`${who}@contracttocode.in`);
  const { people } = (await viewer.get('/api/chat/people')).body as { people: ChatPerson[] };
  return people.find((p) => p.id === id)!.online;
}

it('online while their Hub is open; offline when it closes, and at once after signing out', async () => {
  const [rohan, ananya] = [await login('rohan'), await login('ananya')];
  await again();
  expect(await online(ananya, 'rohan')).toBe(false); // signed in, but no open Hub
  const before = (await pulse(ananya)).online;
  await pulse(rohan);
  await again();
  expect(await online(ananya, 'rohan')).toBe(true);
  expect((await pulse(ananya)).online).not.toBe(before); // so the screen refreshes

  // The laptop was closed: no report for over 30 seconds.
  const userId = await idOf('rohan@contracttocode.in');
  await Session.updateMany({ userId }, { $set: { pulseAt: new Date(Date.now() - 31_000) } });
  await again();
  expect(await online(ananya, 'rohan')).toBe(false);

  await pulse(rohan);
  await again();
  expect(await online(ananya, 'rohan')).toBe(true);
  expect((await rohan.post('/api/auth/logout')).status).toBe(200);
  expect(await online(ananya, 'rohan')).toBe(false); // no waiting
}, 30_000);

it('only founders and the own section learn who is online', async () => {
  const [rohan, priya, aarav] = [await login('rohan'), await login('priya'), await login('aarav')];
  await Promise.all([pulse(priya), pulse(aarav)]);
  await again();
  const before = { priya: (await pulse(priya)).online, aarav: (await pulse(aarav)).online };
  await pulse(rohan);
  await again();
  expect(await online(priya, 'rohan')).toBeNull();
  expect((await pulse(priya)).online).toBe(before.priya); // not even that something changed
  expect(await online(aarav, 'rohan')).toBe(true);
  expect((await pulse(aarav)).online).not.toBe(before.aarav);

  await User.updateOne({ _id: await idOf('rohan@contracttocode.in') }, { $set: { status: 'deactivated' } });
  expect((await pulse(aarav)).online).toBe(before.aarav);
}, 30_000);
