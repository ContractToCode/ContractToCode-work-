import type { RoleId } from '@hub/shared/roles.ts';
import { User } from '../db/models.ts';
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

export async function seed(): Promise<void> {
  const [hash, tempHash] = await Promise.all([hashPassword(SEED_PASSWORD), hashPassword(SEED_TEMP_PASSWORD)]);
  const now = Date.now();
  await User.insertMany(
    SEED_PEOPLE.map((p, i) => ({
      name: p.name,
      email: p.email,
      role: p.role,
      passwordHash: p.invited ? tempHash : hash,
      mustChangePassword: Boolean(p.invited),
      tempPasswordExpiresAt: p.invited ? new Date(now + 40 * 3600_000) : null,
      status: p.deactivated ? 'deactivated' : 'active',
      lastSeenAt: p.invited ? null : new Date(now - (i + 1) * 47 * 60_000),
    })),
  );
}
