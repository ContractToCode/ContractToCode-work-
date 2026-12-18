import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { connectDb } from './db/models.ts';
import { noopRealtime } from './realtime/io.ts';

// The API as a Vercel function (built by scripts/vercel-build.mjs). Functions don't stay running, so there are no
// live connections here: the client asks for news every few seconds instead, and calls are off.

const NAMES = ['MONGODB_URI', 'SETUP_TOKEN'] as const;

async function boot(): Promise<RequestListener> {
  const { MONGODB_URI, SETUP_TOKEN, APP_ORIGIN, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  const env = loadEnv({
    NODE_ENV: 'production',
    TRUST_PROXY: '1', // Vercel sets the visitor's address itself
    MONGODB_URI,
    SETUP_TOKEN,
    APP_ORIGIN: APP_ORIGIN || (VERCEL_PROJECT_PRODUCTION_URL && `https://${VERCEL_PROJECT_PRODUCTION_URL}`),
  });
  await connectDb(env.MONGODB_URI);
  return createApp({ env, realtime: noopRealtime }) as RequestListener;
}

let app: Promise<RequestListener> | undefined;

function notReady(res: ServerResponse, message: string): void {
  res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: { code: 'NOT_READY', message } }));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const missing = NAMES.filter((n) => !process.env[n]);
  if (missing.length) {
    return notReady(res, `Team Hub isn’t set up yet. Add ${missing.join(' and ')} in Vercel, then redeploy.`);
  }
  try {
    app ??= boot();
    (await app)(req, res);
  } catch (err) {
    app = undefined; // try again on the next request
    console.error('Could not start:', (err as Error).name, (err as Error).message.replace(/\/\/[^@\s]*@/g, '//***@'));
    notReady(res, 'Team Hub can’t reach its database. Check MONGODB_URI and the network access list in MongoDB Atlas.');
  }
}
