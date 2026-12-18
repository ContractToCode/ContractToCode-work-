import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Interface to listen on. Default: only this machine (Caddy forwards public HTTPS traffic). */
    HOST: z.string().default('127.0.0.1'),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    /** Exact origin the browser uses, e.g. https://hub.example.com — used for Origin checks and Socket.IO CORS. */
    APP_ORIGIN: z.url().transform((v) => new URL(v).origin), // "https://hub.x.com/" → "https://hub.x.com"
    /** One-time code for creating the first Founder. Ignored once setup is done. */
    SETUP_TOKEN: z.string().min(24, 'SETUP_TOKEN must be at least 24 characters').optional(),
    /** Number of reverse proxies in front of the app (1 behind Caddy). */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    CLIENT_DIST: z.string().optional(),
    /** Calls (LiveKit). All three or none; without them the app simply has no calls. */
    LIVEKIT_URL: z
      .string()
      .regex(/^wss?:\/\/[^\s/]+\/?$/, 'must look like wss://your-project.livekit.cloud')
      .transform((v) => v.replace(/\/$/, ''))
      .optional(),
    LIVEKIT_API_KEY: z.string().min(1).optional(),
    LIVEKIT_API_SECRET: z.string().min(32, 'must be the full API secret').optional(),
  })
  .superRefine((env, ctx) => {
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN);
    // Fail loudly instead of silently running without Secure cookies / HSTS, or with every visitor looking like the proxy.
    if (env.APP_ORIGIN.startsWith('https:') && env.NODE_ENV !== 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['NODE_ENV'],
        message: 'must be "production" when APP_ORIGIN is https',
      });
    }
    // Passwords and session cookies never travel over plain HTTP on a public address.
    if (env.NODE_ENV === 'production' && !local && !env.APP_ORIGIN.startsWith('https:')) {
      ctx.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'must be https:// in production' });
    }
    const livekit = [env.LIVEKIT_URL, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET].filter(Boolean).length;
    if (livekit !== 0 && livekit !== 3) {
      ctx.addIssue({ code: 'custom', path: ['LIVEKIT_URL'], message: 'set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET together' });
    }
    if (env.NODE_ENV === 'production' && !local && env.LIVEKIT_URL && !env.LIVEKIT_URL.startsWith('wss:')) {
      ctx.addIssue({ code: 'custom', path: ['LIVEKIT_URL'], message: 'must be wss:// in production' });
    }
    if (env.NODE_ENV === 'production' && !local && env.TRUST_PROXY < 1) {
      ctx.addIssue({ code: 'custom', path: ['TRUST_PROXY'], message: 'set to 1 when running behind Caddy' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // "NAME=" with nothing after it means "not set".
  const parsed = envSchema.safeParse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${problems}`);
  }
  return parsed.data;
}
