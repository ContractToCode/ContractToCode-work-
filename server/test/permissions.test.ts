import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Session, User } from '../src/db/models.ts';
import { roomsFor } from '../src/realtime/io.ts';
import { assignableRoles, canManageAccount, canSeeSection } from '@hub/shared/roles.ts';
import { idOf, startHarness, wait, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h.stop());
beforeEach(async () => h.reset());

describe('roles config', () => {
  it('encodes the Founder / Co-founder rules', () => {
    const founder = { id: '1', role: 'founder' as const };
    const cofounder = { id: '2', role: 'cofounder' as const };
    const bde = { id: '3', role: 'bde' as const };
    expect(canManageAccount(founder, 'founder')).toBe(true);
    expect(canManageAccount(cofounder, 'founder')).toBe(false);
    expect(canManageAccount(cofounder, 'bde', 'founder')).toBe(false);
    expect(canManageAccount(cofounder, 'bde', 'developer')).toBe(true);
    expect(canManageAccount(bde, 'bde')).toBe(false);
    expect(assignableRoles(cofounder)).not.toContain('founder');
    expect(canSeeSection(bde, 'developers')).toBe(false);
    expect(canSeeSection(bde, 'founders')).toBe(false);
    expect(canSeeSection(bde, 'bde')).toBe(true);
  });
});

describe('People API: BDE and Developer are locked out', () => {
  for (const email of ['priya@contracttocode.in', 'rohan@contracttocode.in']) {
    it(`${email} cannot read or change any account`, async () => {
      const a = await h.agent().login(email);
      const founderId = await idOf('aarav@contracttocode.in');
      const peerId = await idOf('vikram@contracttocode.in');
      const calls = [
        a.get('/api/people'),
        a.post('/api/people', { name: 'Sneaky Person', email: 'sneaky@contracttocode.in', role: 'founder' }),
        a.patch(`/api/people/${founderId}`, { role: 'bde' }),
        a.patch(`/api/people/${peerId}`, { name: 'Renamed' }),
        a.post(`/api/people/${founderId}/reset-password`),
        a.post(`/api/people/${founderId}/deactivate`),
        a.post(`/api/people/${peerId}/deactivate`),
      ];
      for (const res of await Promise.all(calls)) {
        expect(res.status).toBe(403);
        expect(JSON.stringify(res.body)).not.toContain('aarav@');
      }
      expect(await User.countDocuments({ email: 'sneaky@contracttocode.in' })).toBe(0);
    });
  }

  it('signed-out requests get 401', async () => {
    expect((await h.agent().get('/api/people')).status).toBe(401);
  });
});

describe('People API: Co-founder limits', () => {
  it('cannot create, change, reset or remove a Founder', async () => {
    const k = await h.agent().login('kavita@contracttocode.in');
    const aarav = await idOf('aarav@contracttocode.in');
    const priya = await idOf('priya@contracttocode.in');
    expect(
      (await k.post('/api/people', { name: 'New Founder', email: 'nf@contracttocode.in', role: 'founder' }))
        .status,
    ).toBe(403);
    expect((await k.patch(`/api/people/${aarav}`, { name: 'Changed' })).status).toBe(403);
    expect((await k.post(`/api/people/${aarav}/reset-password`)).status).toBe(403);
    expect((await k.post(`/api/people/${aarav}/deactivate`)).status).toBe(403);
    expect((await k.patch(`/api/people/${priya}`, { role: 'founder' })).status).toBe(403);
    const list = await k.get('/api/people');
    expect(list.body.assignableRoles).toEqual(['cofounder', 'bde', 'developer']);
    expect(list.body.people.find((p: { id: string }) => p.id === aarav).canManage).toBe(false);
  });

  it('can add and manage BDEs and Developers', async () => {
    const k = await h.agent().login('kavita@contracttocode.in');
    const res = await k.post('/api/people', {
      name: 'Neha Gupta',
      email: 'Neha@ContractToCode.in',
      role: 'developer',
    });
    expect(res.status).toBe(201);
    expect(res.body.person.email).toBe('neha@contracttocode.in');
    expect(res.body.tempPassword).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    const hours = (Date.parse(res.body.expiresAt) - Date.now()) / 3600_000;
    expect(hours).toBeGreaterThan(47.9);
    expect(hours).toBeLessThanOrEqual(48);
    const stored = await User.findOne({ email: 'neha@contracttocode.in' });
    expect(stored!.passwordHash).not.toContain(res.body.tempPassword);
    expect(stored!.mustChangePassword).toBe(true);
  });
});

describe('People API: Founder', () => {
  it('can manage a Co-founder, but not their own account', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    const kavita = await idOf('kavita@contracttocode.in');
    const self = await idOf('aarav@contracttocode.in');
    expect((await a.patch(`/api/people/${kavita}`, { role: 'developer' })).status).toBe(200);
    expect((await a.patch(`/api/people/${self}`, { role: 'bde' })).status).toBe(403);
    expect((await a.post(`/api/people/${self}/deactivate`)).status).toBe(403);
  });

  it('rejects duplicate emails and bad input', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    expect(
      (await a.post('/api/people', { name: 'Priya Two', email: 'priya@contracttocode.in', role: 'bde' }))
        .status,
    ).toBe(409);
    const bad = await a.post('/api/people', { name: '<script>', email: 'not-an-email', role: 'admin' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(['name', 'email', 'role']));
    expect((await a.patch('/api/people/not-an-id', { name: 'X Y' })).status).toBe(400);
  });

  it('a new Founder can take over, and the last Founder can never be removed', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    const res = await a.post('/api/people', {
      name: 'Second Founder',
      email: 'second@contracttocode.in',
      role: 'founder',
    });
    expect(res.status).toBe(201);
    const fl = await h.agent().post('/api/auth/first-login', {
      email: 'second@contracttocode.in',
      tempPassword: res.body.tempPassword,
      password: 'second-founder-pw',
      confirm: 'second-founder-pw',
    });
    expect(fl.status).toBe(200);
    // The new password really was saved: a fresh sign-in works and needs no change.
    const second = await h.agent().login('second@contracttocode.in', 'second-founder-pw');
    expect((await second.get('/api/auth/me')).body.me.mustChangePassword).toBe(false);
    // Two founders: removing one is allowed.
    expect(
      (await second.post(`/api/people/${await idOf('aarav@contracttocode.in')}/deactivate`)).status,
    ).toBe(200);
    // Now Second is the only Founder; nobody can remove or demote them (Co-founder can't touch Founders, self is blocked).
    const k = await h.agent().login('kavita@contracttocode.in');
    const secondId = await idOf('second@contracttocode.in');
    expect((await k.post(`/api/people/${secondId}/deactivate`)).status).toBe(403);
    expect((await second.post(`/api/people/${secondId}/deactivate`)).status).toBe(403);
  });

  it('two Founders removing each other at the same moment still leave one active Founder', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    const res = await a.post('/api/people', {
      name: 'Second Founder',
      email: 'second@contracttocode.in',
      role: 'founder',
    });
    await h.agent().post('/api/auth/first-login', {
      email: 'second@contracttocode.in',
      tempPassword: res.body.tempPassword,
      password: 'second-founder-pw',
      confirm: 'second-founder-pw',
    });
    const second = await h.agent().login('second@contracttocode.in', 'second-founder-pw');
    const [aaravId, secondId] = [
      await idOf('aarav@contracttocode.in'),
      await idOf('second@contracttocode.in'),
    ];
    await Promise.all([
      a.post(`/api/people/${secondId}/deactivate`),
      second.post(`/api/people/${aaravId}/deactivate`),
    ]);
    expect(await User.countDocuments({ role: 'founder', status: 'active' })).toBeGreaterThanOrEqual(1);
  });

  it('records the old role in the audit log', async () => {
    const a = await h.agent().login('aarav@contracttocode.in');
    const id = await idOf('siddharth@contracttocode.in');
    expect((await a.patch(`/api/people/${id}`, { role: 'bde' })).status).toBe(200);
    const entry = await AuditLog.findOne({ action: 'people.updated' }).sort({ _id: -1 });
    expect(entry!.meta).toMatchObject({ fromRole: 'developer', role: 'bde' });
  });
});

describe('Deactivation ends access immediately', () => {
  it('kills sessions, API access and live sockets', async () => {
    const priya = await h.agent().login('priya@contracttocode.in');
    const socket = await h.socket(priya.cookie);
    const revoked = new Promise<boolean>((resolve) => {
      socket.once('session:revoked', () => resolve(true));
      setTimeout(() => resolve(false), 3000);
    });
    const a = await h.agent().login('aarav@contracttocode.in');
    const res = await a.post(`/api/people/${await idOf('priya@contracttocode.in')}/deactivate`);
    expect(res.status).toBe(200);
    expect(res.body.person.status).toBe('deactivated');
    expect(await revoked).toBe(true);
    await wait(100);
    expect(socket.connected).toBe(false);
    expect((await priya.get('/api/auth/me')).status).toBe(401);
    expect(await Session.countDocuments({ userId: await idOf('priya@contracttocode.in') })).toBe(0);
    await expect(h.socket(priya.cookie)).rejects.toThrow();
  });

  it('password reset also signs the person out everywhere', async () => {
    const rohan = await h.agent().login('rohan@contracttocode.in');
    const a = await h.agent().login('aarav@contracttocode.in');
    const res = await a.post(`/api/people/${await idOf('rohan@contracttocode.in')}/reset-password`);
    expect(res.status).toBe(200);
    expect((await rohan.get('/api/auth/me')).status).toBe(401);
    const back = await h
      .agent()
      .post('/api/auth/login', { email: 'rohan@contracttocode.in', password: res.body.tempPassword });
    expect(back.body.me.mustChangePassword).toBe(true);
  });
});

describe('Socket.IO rooms', () => {
  it('BDE sockets never join founder or developer rooms', async () => {
    expect(roomsFor('u1', 'bde', 's1')).toEqual(['user:u1', 'session:s1', 'section:bde', 'everyone']);
    expect(roomsFor('u2', 'founder', 's2')).toContain('founders');
    expect(roomsFor('u3', 'admin', 's3')).toEqual([]);

    const priya = await h.agent().login('priya@contracttocode.in');
    const socket = await h.socket(priya.cookie);
    const got: string[] = [];
    socket.onAny((event) => got.push(event));
    h.realtime.io!.to('founders').emit('secret:founders');
    h.realtime.io!.to('section:developers').emit('secret:developers');
    h.realtime.io!.to('section:bde').emit('bde:hello');
    await wait(300);
    expect(got).toEqual(['bde:hello']);
  });

  it('rejects sockets without a session or from another origin', async () => {
    await expect(h.socket('hub_sid=forged')).rejects.toThrow();
    const priya = await h.agent().login('priya@contracttocode.in');
    await expect(h.socket(priya.cookie, 'https://evil.example')).rejects.toThrow();
  });
});
