/**
 * Local LiveKit server for development and e2e tests only (real calls without any account).
 * Not in Git: put livekit-server(.exe) from github.com/livekit/livekit/releases in .tools/livekit/.
 * Listens on this computer only. Production uses LiveKit Cloud.
 *   node scripts/livekit.mjs --port 7880 --webhook http://127.0.0.1:3000/api/livekit/webhook
 * Key and secret come from LIVEKIT_API_KEY / LIVEKIT_API_SECRET (made up fresh for each run by the caller).
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { parseArgs } from 'node:util';

const exe = fileURLToPath(
  new URL(`../.tools/livekit/livekit-server${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url),
);
export const hasLivekit = () => existsSync(exe);

/** Throwaway settings the API and the LiveKit server share for one run. */
export const livekitEnv = (port) => ({
  LIVEKIT_URL: `ws://127.0.0.1:${port}`,
  LIVEKIT_API_KEY: `dev${randomBytes(6).toString('hex')}`,
  LIVEKIT_API_SECRET: randomBytes(32).toString('hex'),
});

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string' }, webhook: { type: 'string' } } });
  const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  const port = Number(values.port);
  if (!hasLivekit() || !key || !secret || !port || !values.webhook) {
    console.error('livekit.mjs needs the server in .tools/livekit, LIVEKIT_API_KEY/SECRET, --port and --webhook');
    process.exit(1);
  }
  const loopback = Object.entries(networkInterfaces()).find(([, a]) => a?.some((x) => x.address === '127.0.0.1'))?.[0];
  const config = {
    port,
    bind_addresses: ['127.0.0.1'],
    rtc: {
      tcp_port: 0, // off: it can't be limited to this computer
      udp_port: port + 2,
      use_external_ip: false,
      node_ip: '127.0.0.1',
      enable_loopback_candidate: true,
      ...(loopback ? { interfaces: { includes: [loopback] } } : {}),
    },
    keys: { [key]: secret },
    webhook: { api_key: key, urls: [values.webhook] },
    logging: { level: 'warn' },
  };
  // JSON is valid YAML; passed in the environment so the secret isn't on the command line.
  const child = spawn(exe, [], { stdio: 'inherit', env: { ...process.env, LIVEKIT_CONFIG: JSON.stringify(config) } });
  child.on('exit', (code) => process.exit(code ?? 1));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill());
}
