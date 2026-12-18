import { sectionOf, type RoleId } from '@hub/shared/roles.ts';
import { addDays, istDate, istDayEnd } from '@hub/shared/updates.ts';
import { DailyUpdate, UpdateReply, User } from '../db/models.ts';
import { hashPassword } from '../auth/crypto.ts';

/** Development / test-only password for every seeded account. Never used in production. */
export const SEED_PASSWORD = 'hub-dev-password-1';
/** Temporary password given to the seeded "invited" account. */
export const SEED_TEMP_PASSWORD = 'Temp-Pass-4821';

export const SEED_PEOPLE: {
  name: string;
  email: string;
  role: RoleId;
  invited?: boolean;
  deactivated?: boolean;
}[] = [
  { name: 'Aarav Mehta', email: 'aarav@contracttocode.in', role: 'founder' },
  { name: 'Kavita Deshmukh', email: 'kavita@contracttocode.in', role: 'cofounder' },
  { name: 'Priya Nair', email: 'priya@contracttocode.in', role: 'bde' },
  { name: 'Vikram Joshi', email: 'vikram@contracttocode.in', role: 'bde' },
  { name: 'Sneha Reddy', email: 'sneha@contracttocode.in', role: 'bde' },
  { name: 'Kabir Sharma', email: 'kabir@contracttocode.in', role: 'bde', invited: true },
  { name: 'Rohan Kulkarni', email: 'rohan@contracttocode.in', role: 'developer' },
  { name: 'Ananya Iyer', email: 'ananya@contracttocode.in', role: 'developer' },
  { name: 'Siddharth Rao', email: 'siddharth@contracttocode.in', role: 'developer' },
  { name: 'Meera Krishnan', email: 'meera@contracttocode.in', role: 'developer' },
  { name: 'Karthik Nair', email: 'karthik@contracttocode.in', role: 'developer' },
  { name: 'Divya Menon', email: 'divya@contracttocode.in', role: 'developer', deactivated: true },
];

/** Today's sample updates (from the screens). People missing here haven't posted yet today. */
const TODAY: Record<string, { done: string; next: string; blockers?: string; metrics: Record<string, number>; at: string }> = {
  'aarav@contracttocode.in': { done: 'Signed the FinServe phase-2 scope and reviewed Q1 hiring plan.', next: 'Pricing review with Kavita on Monday.', metrics: {}, at: '17:20' },
  'kavita@contracttocode.in': { done: 'Ran payroll and closed November accounts with the CA.', next: 'Prepare pricing options for Monday.', metrics: {}, at: '17:35' },
  'priya@contracttocode.in': { done: 'Closed the 6-month MVP contract with NammaHealth (₹12L). Sent signed SOW to finance and kicked off dev handoff.', next: 'Schedule Monday discovery workshop with NammaHealth CTO.', metrics: { calls: 16, leads: 4, meetings: 3, proposals: 2, closed: 1 }, at: '18:05' },
  'vikram@contracttocode.in': { done: 'Ran 3 product demos for logistics SaaS leads in Pune and shared two tailored proposals.', next: 'Follow up with BlueDart vendor team at 11:00 tomorrow.', metrics: { calls: 18, leads: 5, meetings: 3, proposals: 2, closed: 0 }, at: '17:50' },
  'sneha@contracttocode.in': { done: 'Negotiated renewal terms with Kaveri Logistics; 8 follow-up calls.', next: 'Get a founder decision on the discount.', blockers: 'Kaveri Logistics asked for a 15% discount on the annual retainer (₹18,00,000/yr) if they sign before Friday.', metrics: { calls: 8, leads: 2, meetings: 0, proposals: 0, closed: 0 }, at: '18:05' },
  'rohan@contracttocode.in': { done: 'Shipped multi-tenant RBAC migration to staging and reviewed 4 PRs for the FinServe billing service.', next: 'Load test tenant isolation queries before Friday release.', metrics: { tasks: 4, bugs: 0, reviews: 4, hours: 8 }, at: '18:12' },
  'ananya@contracttocode.in': { done: 'Finished invoice reconciliation job and tests.', next: 'Deploy as soon as the secret arrives.', blockers: 'Waiting on production Razorpay webhook secret from FinServe client IT team before deploying invoice reconciliation.', metrics: { tasks: 2, bugs: 1, reviews: 2, hours: 8 }, at: '17:42' },
  'siddharth@contracttocode.in': { done: 'Built CSV export table and keyboard navigation; resolved 3 Safari layout bugs.', next: 'Pair with Meera on Playwright smoke tests.', metrics: { tasks: 3, bugs: 3, reviews: 1, hours: 7.5 }, at: '18:30' },
  'meera@contracttocode.in': { done: 'Wrote Playwright smoke tests for the onboarding flow.', next: 'Add tests for CSV export.', metrics: { tasks: 2, bugs: 3, reviews: 2, hours: 8 }, at: '18:40' },
};

const PAST_DONE: Record<RoleId, string[]> = {
  founder: ['Client calls and weekly planning.', 'Reviewed proposals and hiring pipeline.'],
  cofounder: ['Finance review and vendor payments.', 'Interviewed two developer candidates.'],
  bde: ['Follow-up calls and two discovery meetings.', 'Sent proposals to new inbound leads.'],
  developer: ['Feature work and code reviews.', 'Bug fixes and test coverage.'],
};

/** IST date + "HH:MM" → Date. */
const atIst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);

/** Deterministic "random" so the sample grid looks the same every run. */
const skip = (i: number, d: number) => (i * 7 + d * 3) % 11 === 0;

export async function seed(): Promise<void> {
  const [hash, tempHash] = await Promise.all([hashPassword(SEED_PASSWORD), hashPassword(SEED_TEMP_PASSWORD)]);
  const now = Date.now();
  const today = istDate(now);
  const notLater = (d: Date) => new Date(Math.min(d.getTime(), now - 5 * 60_000));
  const joined = new Date(istDayEnd(addDays(today, -60)).getTime() - 3600_000);
  const users = await User.insertMany(
    SEED_PEOPLE.map((p, i) => ({
      name: p.name,
      email: p.email,
      role: p.role,
      passwordHash: p.invited ? tempHash : hash,
      mustChangePassword: Boolean(p.invited),
      tempPasswordExpiresAt: p.invited ? new Date(now + 40 * 3600_000) : null,
      status: p.deactivated ? 'deactivated' : 'active',
      lastSeenAt: p.invited ? null : new Date(now - (i + 1) * 47 * 60_000),
      // The invited person was added yesterday; everyone else has been here two months.
      createdAt: p.invited ? atIst(addDays(today, -1), '10:00') : joined,
    })),
  );

  const updates = [];
  for (const [i, u] of users.entries()) {
    const person = SEED_PEOPLE[i]!;
    if (person.invited || person.deactivated) continue;
    const section = sectionOf(person.role);
    for (let d = 13; d >= 1; d--) {
      if (skip(i, d)) continue;
      const date = addDays(today, -d);
      const blocker = (i + d) % 13 === 0 ? 'Waiting on client feedback before continuing.' : '';
      updates.push({ userId: u._id, section, date, done: PAST_DONE[person.role][d % 2]!, next: 'Continue tomorrow.', blockers: blocker, metrics: {}, status: 'posted', postedAt: atIst(date, '18:00') });
    }
    const t = TODAY[person.email];
    if (t) {
      updates.push({ userId: u._id, section, date: today, done: t.done, next: t.next, blockers: t.blockers ?? '', metrics: t.metrics, status: 'posted', postedAt: notLater(atIst(today, t.at)) });
    }
  }
  const inserted = await DailyUpdate.insertMany(updates);

  // One founder reply already in a thread, so the reply UI has something to show.
  const ananya = users.find((u) => u.email === 'ananya@contracttocode.in')!;
  const aarav = users.find((u) => u.email === 'aarav@contracttocode.in')!;
  const blocked = inserted.find((u) => String(u.userId) === ananya.id && u.date === today);
  if (blocked) {
    await UpdateReply.create({ updateId: blocked._id, updateOwnerId: ananya._id, authorId: aarav._id, text: 'Pinged their CTO. Expect the secret by 11:00 tomorrow.', createdAt: notLater(atIst(today, '18:20')) });
  }
}

/**
 * Real people's accounts on the local dev server: the owner (HUB_OWNER_NAME, HUB_OWNER_EMAIL, HUB_OWNER_PASSWORD)
 * and anyone the owner adds (HUB_PERSON_1=name|email|role|password, HUB_PERSON_2=…). Details come from the
 * git-ignored file `.env.dev.local`, never from code. Dev server only, not e2e.
 */
export async function seedLocalPerson(owner: { name: string; email: string; password: string; role: RoleId }): Promise<void> {
  const email = owner.email.trim().toLowerCase();
  if (await User.exists({ email })) return;
  await User.create({
    name: owner.name,
    email,
    role: owner.role,
    passwordHash: await hashPassword(owner.password),
    mustChangePassword: false,
    status: 'active',
  });
}
