import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { createApp } from './app.ts';
import { livekitBackend } from './calls/livekit.ts';
import { createCalls } from './calls/service.ts';
import { loadEnv, type Env } from './config/env.ts';
import { connectDb } from './db/models.ts';
import { pollingRealtime } from './realtime/io.ts';

// The API as a Vercel function (built by scripts/vercel-build.mjs). Functions don't stay running, so there are no
// live connections here: the client asks for news every few seconds instead. Calls are checked whenever someone asks
// which calls are on, when LiveKit reports something (webhook), and when someone loses access.

const NAMES = ['MONGODB_URI', 'SETUP_TOKEN'] as const;

/** What Vercel's own waitUntil does: the function stays awake until this work is done. */
function keepAlive(work: Promise<unknown>): void {
  type Context = { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined };
  const context = (globalThis as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] as Context | undefined;
  context?.get?.()?.waitUntil?.(work);
}

/** A typing mistake in the call settings switches calls off, not the whole app. */
function withCalls(settings: NodeJS.ProcessEnv): Env {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  try {
    return loadEnv({ ...settings, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET });
  } catch (err) {
    const env = loadEnv(settings); // still wrong without them: not about calls
    console.error('Calls are off:', (err as Error).message);
    return env;
  }
}

async function boot(): Promise<RequestListener> {
  const { MONGODB_URI, SETUP_TOKEN, APP_ORIGIN, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  const env = withCalls({
    NODE_ENV: 'production',
    TRUST_PROXY: '1', // Vercel sets the visitor's address itself
    MONGODB_URI,
    SETUP_TOKEN,
    APP_ORIGIN: APP_ORIGIN || (VERCEL_PROJECT_PRODUCTION_URL && `https://${VERCEL_PROJECT_PRODUCTION_URL}`),
  });
  await connectDb(env.MONGODB_URI);
  const realtime = pollingRealtime(keepAlive);
  const calls = createCalls(livekitBackend(env), realtime, { poll: false, checkOnRead: true, keepAlive });
  return createApp({ env, realtime, calls }) as RequestListener;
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
