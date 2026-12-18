import http from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createApp, serveApp } from '../src/app.ts';
import { connectDb, User } from '../src/db/models.ts';
import { createRealtime, type Realtime } from '../src/realtime/io.ts';
import { createCalls, type Calls } from '../src/calls/service.ts';
import type { CallBackend, InRoom } from '../src/calls/livekit.ts';
import { cookieConfig } from '../src/auth/sessions.ts';
import { loadEnv } from '../src/config/env.ts';
import { SEED_PASSWORD, SEED_TEMP_PASSWORD, seed } from '../src/dev/seed.ts';

export { SEED_PASSWORD, SEED_TEMP_PASSWORD };
export const SETUP_TOKEN = 'test-setup-token-0123456789abcdef';

export interface Harness {
  baseUrl: string;
  origin: string;
  realtime: Realtime;
  calls: Calls;
  livekit: FakeLiveKit;
  agent(): Agent;
  socket(cookie: string, origin?: string): Promise<Socket>;
  reset(withSeed?: boolean): Promise<void>;
  stop(): Promise<void>;
}

/** Stands in for the call server: rooms are just lists, so tests decide who is connected. */
export class FakeLiveKit implements CallBackend {
  url = 'ws://calls.test';
  rooms = new Map<string, InRoom[]>();
  removed: string[] = [];
  down = false;
  private n = 0;
  private check() {
    if (this.down) throw new Error('unreachable');
  }
  async openRoom(room: string) {
    this.check();
    if (!this.rooms.has(room)) this.rooms.set(room, []);
  }
  async token(room: string, person: { id: string; grant: string }) {
    return `${room}|${person.id}|${person.grant}`;
  }
  async people(room: string) {
    this.check();
    return [...(this.rooms.get(room) ?? [])];
  }
  async remove(room: string, identity: string) {
    this.check();
    this.removed.push(`${room}|${identity}`);
    this.rooms.set(
      room,
      (this.rooms.get(room) ?? []).filter((p) => p.identity !== identity),
    );
  }
  async readWebhook(body: string, auth: string | undefined) {
    if (auth !== 'signed') throw new Error('bad signature');
    return JSON.parse(body) as { event: string; room: string; sid: string };
  }
  /** What a browser does with its token. Returns the connection id. */
  connect(token: string, joinedAt = new Date()): string {
    const [room, identity, grant] = token.split('|') as [string, string, string];
    const sid = `PA_${++this.n}`;
    const others = (this.rooms.get(room) ?? []).filter((p) => p.identity !== identity);
    this.rooms.set(room, [...others, { sid, identity, grant, joinedAt }]);
    return sid;
  }
  hangUp(sid: string) {
    for (const [room, people] of this.rooms)
      this.rooms.set(
        room,
        people.filter((p) => p.sid !== sid),
      );
  }
  clear() {
    this.rooms.clear();
    this.removed = [];
    this.down = false;
  }
}

/** A signed-in browser: keeps its cookie and CSRF token. */
export class Agent {
  cookie = '';
  csrf = '';
  private readonly h: { baseUrl: string; origin: string };
  constructor(h: { baseUrl: string; origin: string }) {
    this.h = h;
  }

  private wrap(req: request.Test): request.Test {
    req.set('Origin', this.h.origin);
    if (this.cookie) req.set('Cookie', this.cookie);
    if (this.csrf) req.set('x-csrf-token', this.csrf);
    return req;
  }
  private capture(res: request.Response): request.Response {
    const set = res.headers['set-cookie'] as unknown as string[] | undefined;
    const sid = set?.find((c) => c.startsWith('hub_sid='));
    if (sid) this.cookie = sid.split(';')[0]!;
    const me = (res.body as { me?: { csrfToken?: string } })?.me;
    if (me?.csrfToken) this.csrf = me.csrfToken;
    return res;
  }
  async get(path: string) {
    return this.capture(await this.wrap(request(this.h.baseUrl).get(path)));
  }
  async post(path: string, body: unknown = {}) {
    return this.capture(
      await this.wrap(
        request(this.h.baseUrl)
          .post(path)
          .send(body as object),
      ),
    );
  }
  async patch(path: string, body: unknown = {}) {
    return this.capture(
      await this.wrap(
        request(this.h.baseUrl)
          .patch(path)
          .send(body as object),
      ),
    );
  }
  async put(path: string, body: unknown = {}) {
    return this.capture(
      await this.wrap(
        request(this.h.baseUrl)
          .put(path)
          .send(body as object),
      ),
    );
  }
  async login(email: string, password = SEED_PASSWORD) {
    const res = await this.post('/api/auth/login', { email, password });
    if (res.status !== 200)
      throw new Error(`login ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
    return this;
  }
}

export async function startHarness(): Promise<Harness> {
  const mongo = await MongoMemoryServer.create();
  await connectDb(mongo.getUri('test'));
  const server = http.createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const origin = `http://127.0.0.1:${port}`;
  const env = loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'x',
    APP_ORIGIN: origin,
    SETUP_TOKEN,
    CLIENT_DIST: '/nonexistent',
  });
  const realtime = createRealtime(server, origin, cookieConfig(false));
  const livekit = new FakeLiveKit();
  const calls = createCalls(livekit, realtime, { poll: false });
  serveApp(server, createApp({ env, realtime, calls }));
  const sockets: Socket[] = [];

  const h: Harness = {
    baseUrl: origin,
    origin,
    realtime,
    calls,
    livekit,
    agent: () => new Agent({ baseUrl: origin, origin }),
    socket(cookie, socketOrigin = origin) {
      return new Promise((resolve, reject) => {
        const s = ioClient(origin, {
          path: '/socket.io',
          transports: ['websocket'],
          extraHeaders: { Cookie: cookie, Origin: socketOrigin },
          reconnection: false,
          forceNew: true,
        });
        sockets.push(s);
        s.once('connect', () => resolve(s));
        s.once('connect_error', (e) => reject(e));
      });
    },
    async reset(withSeed = true) {
      livekit.clear();
      await mongoose.connection.db!.dropDatabase();
      await connectDb(mongo.getUri('test'));
      if (withSeed) await seed();
    },
    async stop() {
      sockets.forEach((s) => s.close());
      await realtime.close();
      await mongoose.disconnect();
      await mongo.stop();
    },
  };
  return h;
}

export async function idOf(email: string): Promise<string> {
  const u = await User.findOne({ email });
  if (!u) throw new Error(`no user ${email}`);
  return u.id as string;
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
