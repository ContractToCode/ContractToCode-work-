/**
 * Runs the API against a throwaway in-memory MongoDB. Development and e2e tests only.
 *   node src/dev/memory-server.ts [--port 3000] [--origin http://localhost:5173] [--empty]
 * --empty starts with no users so the first-Founder setup can be tried (setup code: see DEV_SETUP_TOKEN).
 * --e2e runs in test mode (login rate limits off) so the Playwright suite can sign in many times.
 */
import { parseArgs } from 'node:util';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { start } from '../index.ts';
import { loadEnv } from '../config/env.ts';
import { existsSync } from 'node:fs';
import { ROLES, type RoleId } from '@hub/shared/roles.ts';
import { seed, seedLocalPerson } from './seed.ts';
import { seedWork } from './seed-work.ts';
import { seedChat } from './seed-chat.ts';

export const DEV_SETUP_TOKEN = 'dev-setup-code-not-for-production';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '3000' },
    origin: { type: 'string', default: 'http://localhost:5173' },
    empty: { type: 'boolean', default: false },
    e2e: { type: 'boolean', default: false },
  },
});

const mongo = await MongoMemoryServer.create();
const env = loadEnv({
  ...(process.env.CLIENT_DIST ? { CLIENT_DIST: process.env.CLIENT_DIST } : {}), // compare two builds
  NODE_ENV: values.e2e ? 'test' : 'development',
  PORT: values.port,
  MONGODB_URI: mongo.getUri('teamhub'),
  APP_ORIGIN: values.origin,
  SETUP_TOKEN: DEV_SETUP_TOKEN,
  // Set by scripts/dev.mjs and playwright.config.ts when the local LiveKit test server is installed.
  LIVEKIT_URL: process.env.LIVEKIT_URL,
  LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
});
await start(env);
if (!values.empty) {
  // Sample people and work exist only for the automatic tests.
  if (values.e2e) {
    await seed();
    await seedWork();
    await seedChat();
  }
  // Real people's local accounts from the git-ignored .env.dev.local (repo root). Never in e2e runs.
  const ownerFile = new URL('../../../.env.dev.local', import.meta.url);
  if (!values.e2e && existsSync(ownerFile)) {
    process.loadEnvFile(ownerFile);
    const { HUB_OWNER_NAME: name, HUB_OWNER_EMAIL: email, HUB_OWNER_PASSWORD: password } = process.env;
    if (name && email && password) {
      await seedLocalPerson({ name, email, password, role: 'founder' });
      console.log('Added your Founder account from .env.dev.local.');
    }
    for (const [key, value] of Object.entries(process.env)) {
      if (!/^HUB_PERSON_\d+$/.test(key) || !value) continue;
      const [who, mail, role, ...rest] = value.split('|'); // a password may contain "|"
      const secret = rest.join('|');
      if (!who || !mail || !secret || !Object.hasOwn(ROLES, role ?? '')) {
        console.error(`${key} in .env.dev.local should be name|email|role|password`);
        continue;
      }
      await seedLocalPerson({ name: who, email: mail, password: secret, role: role as RoleId });
      console.log(`Added a local ${role} account (${key}).`);
    }
  }
}
process.once('exit', () => void mongo.stop());
