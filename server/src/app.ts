import type { RequestListener, Server } from 'node:http';
import express, { type Express } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import type { Env } from './config/env.ts';
import { HttpError, apiNotFound, errorHandler } from './http/errors.ts';
import { loadSession, sameOrigin } from './auth/middleware.ts';
import { cookieConfig } from './auth/sessions.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { peopleRoutes } from './modules/people/routes.ts';
import { updatesRoutes } from './modules/updates/routes.ts';
import { notificationRoutes } from './modules/notifications/routes.ts';
import { dashboardRoutes, sectionRoutes } from './modules/dashboard/routes.ts';
import { leadsRoutes } from './modules/leads/routes.ts';
import { tasksRoutes } from './modules/tasks/routes.ts';
import { calendarRoutes } from './modules/calendar/routes.ts';
import { chatRoutes } from './modules/chat/routes.ts';
import { callRoutes, livekitWebhook } from './modules/calls/routes.ts';
import { createCalls, type Calls } from './calls/service.ts';
import type { Realtime } from './realtime/io.ts';

export interface AppOptions {
  env: Env;
  realtime: Realtime;
  /** Left out: no calls. */
  calls?: Calls;
}

/** Where the browser may open a call connection. LiveKit Cloud also uses regional addresses of the same domain. */
function callOrigins(url: string | null): string[] {
  if (!url) return [];
  const cloud = new URL(url).hostname.endsWith('.livekit.cloud')
    ? ['wss://*.livekit.cloud', 'https://*.livekit.cloud']
    : [];
  return [url, url.replace(/^ws/, 'http'), ...cloud];
}

/** Live updates have their own address and their own handler; everything else is the web app. Never both. */
export function serveApp(server: Server, app: RequestListener): void {
  server.on('request', (req, res) => {
    if (!req.url?.startsWith('/socket.io/')) app(req, res);
  });
}

export function createApp({
  env,
  realtime,
  calls = createCalls(null, realtime, { poll: false }),
}: AppOptions): Express {
  const app = express();
  const production = env.NODE_ENV === 'production';
  const cookie = cookieConfig(production);

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'"],
          'connect-src': ["'self'", env.APP_ORIGIN.replace(/^http/, 'ws'), ...callOrigins(calls.url)],
          'frame-ancestors': ["'none'"],
          'form-action': ["'self'"],
          'object-src': ["'none'"],
          'upgrade-insecure-requests': production ? [] : null,
        },
      },
      strictTransportSecurity: production ? { maxAge: 31_536_000, includeSubDomains: true } : false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Only our own pages may ask for the camera, microphone or screen.
  app.use((_req, res, next) => {
    res.set(
      'Permissions-Policy',
      'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()',
    );
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '100kb' }));
  api.use(cookieParser());
  api.use(sameOrigin(env.APP_ORIGIN));
  const perMinute = (limit: number, keyGenerator?: (req: express.Request) => string) =>
    rateLimit({
      windowMs: 60_000,
      limit: env.NODE_ENV === 'test' ? 100_000 : limit,
      ...(keyGenerator ? { keyGenerator } : {}),
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(new HttpError(429, 'RATE_LIMIT', 'Slow down a little and try again.')),
    });
  // The whole office can share one address, so this first limit is only a flood guard…
  api.use(perMinute(6000));
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(loadSession(cookie));
  // …and the everyday limit is per person (per address until signed in). One busy person can't block the others.
  api.use(
    perMinute(600, (req) => (req.auth ? `user:${req.auth.user.id as string}` : ipKeyGenerator(req.ip ?? ''))),
  );
  api.use(
    '/auth',
    authRoutes({ cookie, realtime, setupToken: env.SETUP_TOKEN, rateLimit: env.NODE_ENV !== 'test' }),
  );
  api.use('/people', peopleRoutes(realtime));
  api.use('/updates', updatesRoutes(realtime));
  api.use('/notifications', notificationRoutes());
  api.use('/dashboard', dashboardRoutes(realtime));
  api.use('/sections', sectionRoutes(realtime));
  api.use('/leads', leadsRoutes(realtime));
  api.use('/tasks', tasksRoutes(realtime));
  api.use('/events', calendarRoutes(realtime));
  api.use('/chat', chatRoutes(realtime));
  api.use('/calls', callRoutes(calls));
  api.get('/health', (_req, res) => void res.json({ ok: true }));
  api.use(apiNotFound);
  api.use(errorHandler);
  app.post('/api/livekit/webhook', perMinute(3000), ...livekitWebhook(calls));
  app.use('/api', api);

  // Built React app (production and e2e). In development Vite serves the client.
  const dist = env.CLIENT_DIST ?? path.resolve(import.meta.dirname, '../../client/dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(
      '/assets',
      express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }),
    );
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    const indexHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
    app.get(/^(?!\/api\/|\/socket\.io\/).*/, (_req, res) => {
      res.set('Cache-Control', 'no-cache').type('html').send(indexHtml);
    });
  }
  app.use(errorHandler);
  return app;
}
