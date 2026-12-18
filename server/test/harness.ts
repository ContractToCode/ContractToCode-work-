import http from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createApp } from '../src/app.ts';
import { connectDb, User } from '../src/db/models.ts';
import { createRealtime, type Realtime } from '../src/realtime/io.ts';
import { cookieConfig } from '../src/auth/sessions.ts';
import { loadEnv } from '../src/config/env.ts';
import { SEED_PASSWORD, SEED_TEMP_PASSWORD, seed } from '../src/dev/seed.ts';

export { SEED_PASSWORD, SEED_TEMP_PASSWORD };
export const SETUP_TOKEN = 'test-setup-token-0123456789abcdef';

export interface Harness {
  baseUrl: string;
  origin: string;
  realtime: Realtime;
  agent(): Agent;
  socket(cookie: string, origin?: string): Promise<Socket>;
  reset(withSeed?: boolean): Promise<void>;
  stop(): Promise<void>;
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
    return this.capture(await this.wrap(request(this.h.baseUrl).put(path).send(body as object)));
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
  server.on('request', createApp({ env, realtime }));
  const sockets: Socket[] = [];

  const h: Harness = {
    baseUrl: origin,
    origin,
    realtime,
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
