import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { User } from '../src/db/models.ts';
import { SEED_TEMP_PASSWORD, SETUP_TOKEN, startHarness, wait, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h.stop());

describe('first-founder setup', () => {
  beforeEach(async () => h.reset(false));

  it('creates the first Founder once, then locks', async () => {
    const status = await h.agent().get('/api/auth/setup-status');
    expect(status.body).toEqual({ needsSetup: true, setupEnabled: true });

    const body = {
      setupToken: SETUP_TOKEN,
      name: 'Aarav Mehta',
      email: 'aarav@contracttocode.in',
      password: 'a-long-password',
      confirm: 'a-long-password',
    };
    const a = h.agent();
    const res = await a.post('/api/auth/setup', body);
    expect(res.status).toBe(201);
    expect(res.body.me.role).toBe('founder');

    const again = await h.agent().post('/api/auth/setup', { ...body, email: 'other@contracttocode.in' });
    expect(again.status).toBe(409);
    expect((await h.agent().get('/api/auth/setup-status')).body.needsSetup).toBe(false);
  });

  it('rejects a wrong setup code', async () => {
    const res = await h.agent().post('/api/auth/setup', {
      setupToken: 'wrong-token-wrong-token-wrong',
      name: 'X Person',
      email: 'x@contracttocode.in',
      password: 'a-long-password',
      confirm: 'a-long-password',
    });
    expect(res.status).toBe(403);
    expect(await User.countDocuments()).toBe(0);
  });

  it('only one of two simultaneous setups wins', async () => {
    const mk = (email: string) =>
      h
        .agent()
        .post('/api/auth/setup', {
          setupToken: SETUP_TOKEN,
          name: 'Some Founder',
          email,
          password: 'a-long-password',
          confirm: 'a-long-password',
        });
    const results = await Promise.all([
      mk('a@contracttocode.in'),
      mk('b@contracttocode.in'),
      mk('c@contracttocode.in'),
    ]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await User.countDocuments()).toBe(1);
  });
});

describe('sign in', () => {
  beforeEach(async () => h.reset());

  it('signs in, reads me, signs out', async () => {
    const a = await h.agent().login('priya@contracttocode.in');
    const me = await a.get('/api/auth/me');
    expect(me.body.me).toMatchObject({ name: 'Priya Nair', role: 'bde', section: 'bde' });
    expect((await a.post('/api/auth/logout')).status).toBe(200);
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });

  it('gives the same answer for unknown email and wrong password', async () => {
    const r1 = await h
      .agent()
      .post('/api/auth/login', { email: 'nobody@contracttocode.in', password: 'whatever-123' });
    const r2 = await h
      .agent()
      .post('/api/auth/login', { email: 'priya@contracttocode.in', password: 'whatever-123' });
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r1.body).toEqual(r2.body);
  });

  it('pauses the account after 5 wrong passwords, with the same answer as a wrong password', async () => {
    for (let i = 0; i < 5; i++)
      await h
        .agent()
        .post('/api/auth/login', { email: 'vikram@contracttocode.in', password: 'nope-nope-nope' });
    const locked = await h
      .agent()
      .post('/api/auth/login', { email: 'vikram@contracttocode.in', password: 'hub-dev-password-1' });
    const unknown = await h
      .agent()
      .post('/api/auth/login', { email: 'nobody@contracttocode.in', password: 'hub-dev-password-1' });
    expect(locked.status).toBe(401);
    expect(locked.body).toEqual(unknown.body); // can't tell a locked account from a missing one
  });

  it('counts parallel wrong guesses correctly (no race past the lock)', async () => {
    const guesses = Array.from({ length: 8 }, () =>
      h.agent().post('/api/auth/login', { email: 'vikram@contracttocode.in', password: 'nope-nope-nope' }),
    );
    await Promise.all(guesses);
    const user = await User.findOne({ email: 'vikram@contracttocode.in' });
    expect(user!.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    const res = await h
      .agent()
      .post('/api/auth/login', { email: 'vikram@contracttocode.in', password: 'hub-dev-password-1' });
    expect(res.status).toBe(401);
  });

  it('signing in ends the previous session on the same browser', async () => {
    const a = await h.agent().login('priya@contracttocode.in');
    const oldCookie = a.cookie;
    await a.login('vikram@contracttocode.in');
    const old = h.agent();
    old.cookie = oldCookie;
    expect((await old.get('/api/auth/me')).status).toBe(401);
  });

  it('ignores a malformed (object) session cookie instead of crashing', async () => {
    const a = h.agent();
    a.cookie = 'hub_sid=j%3A%7B%22a%22%3A1%7D'; // "j:{"a":1}" — cookie-parser makes this an object
    expect((await a.get('/api/auth/me')).status).toBe(401);
    expect(
      (await a.post('/api/auth/login', { email: 'priya@contracttocode.in', password: 'hub-dev-password-1' }))
        .status,
    ).toBe(200);
  });

  it('refuses deactivated accounts', async () => {
    const res = await h
      .agent()
      .post('/api/auth/login', { email: 'divya@contracttocode.in', password: 'hub-dev-password-1' });
    expect(res.status).toBe(401);
  });

  it('rejects $-operator injection in login', async () => {
    const res = await h.agent().post('/api/auth/login', { email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('rejects state-changing requests from another origin', async () => {
    const res = await (
      await import('supertest')
    )
      .default(h.baseUrl)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'priya@contracttocode.in', password: 'hub-dev-password-1' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('BAD_ORIGIN');
  });

  it('requires the CSRF token on signed-in writes', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    a.csrf = 'forged';
    const res = await a.post('/api/people', {
      name: 'New Person',
      email: 'new@contracttocode.in',
      role: 'bde',
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF');
  });
});

describe('temporary passwords', () => {
  beforeEach(async () => h.reset());

  it('must be replaced before anything else works', async () => {
    const a = await h.agent().login('kabir@contracttocode.in', SEED_TEMP_PASSWORD);
    expect((await a.get('/api/auth/me')).body.me.mustChangePassword).toBe(true);
    const blocked = await a.get('/api/people');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('MUST_CHANGE_PASSWORD');
    await expect(h.socket(a.cookie)).rejects.toThrow();

    const same = await a.post('/api/auth/set-password', {
      password: SEED_TEMP_PASSWORD,
      confirm: SEED_TEMP_PASSWORD,
    });
    expect(same.status).toBe(400);
    const ok = await a.post('/api/auth/set-password', {
      password: 'kabir-new-password',
      confirm: 'kabir-new-password',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.me.mustChangePassword).toBe(false);
    await h.agent().login('kabir@contracttocode.in', 'kabir-new-password');
  });

  it('works through the First-time setup tab in one step', async () => {
    const res = await h.agent().post('/api/auth/first-login', {
      email: 'kabir@contracttocode.in',
      tempPassword: SEED_TEMP_PASSWORD,
      password: 'kabir-new-password',
      confirm: 'kabir-new-password',
    });
    expect(res.status).toBe(200);
    expect(res.body.me.mustChangePassword).toBe(false);
  });

  it('First-time setup signs out anyone who used the temporary password first', async () => {
    const intruder = await h.agent().login('kabir@contracttocode.in', SEED_TEMP_PASSWORD);
    const res = await h.agent().post('/api/auth/first-login', {
      email: 'kabir@contracttocode.in',
      tempPassword: SEED_TEMP_PASSWORD,
      password: 'kabir-new-password',
      confirm: 'kabir-new-password',
    });
    expect(res.status).toBe(200);
    expect((await intruder.get('/api/auth/me')).status).toBe(401);
    expect((await intruder.get('/api/people')).status).toBe(401);
  });

  it('a session opened with a temporary password cannot set a password after it expires', async () => {
    const a = await h.agent().login('kabir@contracttocode.in', SEED_TEMP_PASSWORD);
    await User.updateOne(
      { email: 'kabir@contracttocode.in' },
      { $set: { tempPasswordExpiresAt: new Date(Date.now() - 1000) } },
    );
    const res = await a.post('/api/auth/set-password', {
      password: 'kabir-new-password',
      confirm: 'kabir-new-password',
    });
    expect(res.status).toBe(410);
  });

  it('expires after 48 hours unused', async () => {
    await User.updateOne(
      { email: 'kabir@contracttocode.in' },
      { $set: { tempPasswordExpiresAt: new Date(Date.now() - 1000) } },
    );
    const res = await h
      .agent()
      .post('/api/auth/login', { email: 'kabir@contracttocode.in', password: SEED_TEMP_PASSWORD });
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe('TEMP_EXPIRED');
  });
});

describe('server settings', () => {
  it('normalises APP_ORIGIN and refuses unsafe production settings', async () => {
    const { loadEnv } = await import('../src/config/env.ts');
    const base = { MONGODB_URI: 'x', SETUP_TOKEN: undefined };
    expect(
      loadEnv({ ...base, NODE_ENV: 'production', TRUST_PROXY: '1', APP_ORIGIN: 'https://hub.example.com/' })
        .APP_ORIGIN,
    ).toBe('https://hub.example.com');
    expect(() => loadEnv({ ...base, APP_ORIGIN: 'https://hub.example.com' })).toThrow(/NODE_ENV/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', APP_ORIGIN: 'https://hub.example.com' })).toThrow(
      /TRUST_PROXY/,
    );
    // Plain HTTP on a public address is refused; the sslip.io HTTPS address is accepted.
    expect(() =>
      loadEnv({ ...base, NODE_ENV: 'production', TRUST_PROXY: '1', APP_ORIGIN: 'http://13.233.45.67' }),
    ).toThrow(/https/);
    const live = loadEnv({ ...base, NODE_ENV: 'production', TRUST_PROXY: '1', APP_ORIGIN: 'https://13-233-45-67.sslip.io' });
    expect(live.HOST).toBe('127.0.0.1');
  });
});

describe('change password', () => {
  beforeEach(async () => h.reset());

  it('needs the current password and signs out other devices', async () => {
    const phone = await h.agent().login('rohan@contracttocode.in');
    const laptop = await h.agent().login('rohan@contracttocode.in');
    const wrong = await laptop.post('/api/auth/change-password', {
      currentPassword: 'nope',
      password: 'rohan-new-password',
      confirm: 'rohan-new-password',
    });
    expect(wrong.status).toBe(400);
    const ok = await laptop.post('/api/auth/change-password', {
      currentPassword: 'hub-dev-password-1',
      password: 'rohan-new-password',
      confirm: 'rohan-new-password',
    });
    expect(ok.status).toBe(200);
    expect((await laptop.get('/api/auth/me')).status).toBe(200);
    expect((await phone.get('/api/auth/me')).status).toBe(401);
  });

  it('a temporary password can only be replaced on the set-password screen, which checks the 48 hours', async () => {
    const kabir = await h.agent().login('kabir@contracttocode.in', SEED_TEMP_PASSWORD);
    const res = await kabir.post('/api/auth/change-password', {
      currentPassword: SEED_TEMP_PASSWORD,
      password: 'kabir-new-password',
      confirm: 'kabir-new-password',
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MUST_CHANGE_PASSWORD');
  });

  it('tells other devices they were signed out, but not the device that changed it', async () => {
    const phone = await h.agent().login('rohan@contracttocode.in');
    const laptop = await h.agent().login('rohan@contracttocode.in');
    const phoneSocket = await h.socket(phone.cookie);
    const laptopSocket = await h.socket(laptop.cookie);
    const phoneEvents: string[] = [];
    const laptopEvents: string[] = [];
    phoneSocket.onAny((e: string) => phoneEvents.push(e));
    laptopSocket.onAny((e: string) => laptopEvents.push(e));
    await laptop.post('/api/auth/change-password', {
      currentPassword: 'hub-dev-password-1',
      password: 'rohan-new-password',
      confirm: 'rohan-new-password',
    });
    await wait(300);
    expect(phoneEvents).toContain('session:revoked');
    expect(laptopEvents).not.toContain('session:revoked');
    expect(phoneSocket.connected).toBe(false);
    expect(laptopSocket.connected).toBe(false); // old session's socket is dropped; the browser reconnects with the new one
    const fresh = await h.socket(laptop.cookie);
    expect(fresh.connected).toBe(true);
    fresh.close();
  });
});
