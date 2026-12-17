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
import { seed } from './seed.ts';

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
  NODE_ENV: values.e2e ? 'test' : 'development',
  PORT: values.port,
  MONGODB_URI: mongo.getUri('teamhub'),
  APP_ORIGIN: values.origin,
  SETUP_TOKEN: DEV_SETUP_TOKEN,
});
await start(env);
if (!values.empty) {
  await seed();
  console.log('Seeded sample people (password in server/src/dev/seed.ts).');
}
process.once('exit', () => void mongo.stop());
