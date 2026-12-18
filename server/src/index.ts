import http from 'node:http';
import mongoose from 'mongoose';
import { loadEnv } from './config/env.ts';
import { connectDb } from './db/models.ts';
import { createApp, serveApp } from './app.ts';
import { createCalls } from './calls/service.ts';
import { livekitBackend } from './calls/livekit.ts';
import { createRealtime } from './realtime/io.ts';
import { cookieConfig } from './auth/sessions.ts';

export async function start(env = loadEnv()): Promise<http.Server> {
  await connectDb(env.MONGODB_URI);
  const server = http.createServer();
  const realtime = createRealtime(server, env.APP_ORIGIN, cookieConfig(env.NODE_ENV === 'production'));
  const calls = createCalls(livekitBackend(env), realtime, { poll: true });
  const app = createApp({ env, realtime, calls });
  serveApp(server, app);
  await new Promise<void>((resolve) => server.listen(env.PORT, env.HOST, resolve));
  console.log(`Team Hub listening on ${env.HOST}:${env.PORT} (${env.NODE_ENV})`);

  const shutdown = async () => {
    calls.stop();
    server.close(); // stop taking new connections; systemd restarts us
    await realtime.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return server;
}

if (import.meta.main) {
  start().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
