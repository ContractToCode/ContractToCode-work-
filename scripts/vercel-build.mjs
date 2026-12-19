// Builds everything Vercel needs (its "Build Output API"): the screens as files, the API as one function.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { rolldown } from 'rolldown';
import { callOrigins } from '../server/src/calls/origins.ts';

const root = path.resolve(import.meta.dirname, '..');
const out = path.resolve('.vercel/output'); // in the project's Root Directory, whichever that is
const client = path.join(root, 'client');
const vite = path.join(path.dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin/vite.js');
execFileSync(process.execPath, [vite, 'build'], {
  cwd: client,
  stdio: 'inherit',
  env: { ...process.env, VITE_LIVE_UPDATES: 'poll' },
});

rmSync(out, { recursive: true, force: true });
cpSync(path.join(client, 'dist'), path.join(out, 'static'), { recursive: true });

const fn = path.join(out, 'functions/api.func');
mkdirSync(fn, { recursive: true });
const optional = /^(kerberos|snappy|socks|aws4|gcp-metadata|mongodb-client-encryption|bufferutil|utf-8-validate|@mongodb-js\/zstd|@aws-sdk\/credential-providers)$/;
const bundle = await rolldown({
  input: path.join(root, 'server/src/vercel.ts'),
  platform: 'node',
  external: (id) => id === 'argon2' || optional.test(id),
});
await bundle.write({ file: path.join(fn, 'index.mjs'), format: 'esm', codeSplitting: false });

// Password hashing is native code: it can't be bundled, so its files go along as they are.
for (const name of ['argon2', '@phc/format', 'node-gyp-build']) {
  cpSync(path.join(root, 'node_modules', name), path.join(fn, 'node_modules', name), { recursive: true });
}
writeFileSync(
  path.join(fn, '.vc-config.json'),
  JSON.stringify({
    runtime: 'nodejs24.x',
    handler: 'index.mjs',
    launcherType: 'Nodejs',
    shouldAddHelpers: false,
    regions: ['bom1'], // Mumbai, next to the database
    maxDuration: 30,
  }),
);

// The same protection headers Express sends (server/src/app.ts), for the files Vercel serves itself.
const connect = ["'self'", ...callOrigins(process.env.LIVEKIT_URL?.trim().replace(/\/$/, '') || null)].join(' ');
const headers = {
  'Content-Security-Policy':
    `default-src 'self';script-src 'self';style-src 'self';img-src 'self' data: blob:;font-src 'self';connect-src ${connect};frame-ancestors 'none';form-action 'self';object-src 'none';base-uri 'self';script-src-attr 'none';upgrade-insecure-requests`,
  'Permissions-Policy':
    'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify({
    version: 3,
    routes: [
      { src: '/api(?:/.*)?', dest: '/api' },
      { src: '/.*', headers, continue: true },
      { src: '/assets/.*', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
      { handle: 'filesystem' },
      { src: '/assets/.*', status: 404 },
      { src: '/.*', dest: '/index.html' },
    ],
  }),
);
console.log('Video calls:', process.env.LIVEKIT_URL ? 'on' : 'off (no LIVEKIT_URL)');
console.log('Vercel output ready in', out);
