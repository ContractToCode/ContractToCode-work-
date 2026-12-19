// Run by the owner, once: checks the LiveKit (video call) settings and copies them for Vercel.
//   node scripts/live-calls.mjs            (--check: only check, don't copy)
// Takes LiveKit's lines pasted all at once (LIVEKIT_URL=… and so on, in any order) or the values one by one.
// Nothing typed is shown on screen or written to disk.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import readline from 'node:readline';
import { Writable } from 'node:stream';

const { RoomServiceClient } = createRequire(new URL('../server/package.json', import.meta.url))('livekit-server-sdk');
const silent = new Writable({ write: (_chunk, _enc, done) => done() });
const rl = readline.createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();

const LABELS = {
  LIVEKIT_URL: 'Project URL (wss://…)',
  LIVEKIT_API_KEY: 'API key',
  LIVEKIT_API_SECRET: 'API secret',
};

async function collect() {
  const got = {};
  for (;;) {
    const missing = Object.keys(LABELS).find((name) => !got[name]);
    if (!missing) return got;
    process.stdout.write(`Still needed: ${LABELS[missing]}. Paste it, then press Enter: `);
    const { value, done } = await lines.next();
    process.stdout.write('\n');
    if (done) process.exit(1);
    const named = /^\s*(?:export\s+)?(LIVEKIT_[A-Z_]+)\s*=(.*)$/.exec(value);
    const name = named ? named[1] : missing;
    const text = (named ? named[2] : value).trim().replace(/^["']|["']$/g, '');
    if (!text || !Object.hasOwn(LABELS, name)) continue;
    if (name === 'LIVEKIT_URL') {
      const url = text.replace(/^http/, 'ws').replace(/\/+$/, '');
      if (!/^(wss:\/\/[^\s/]+|ws:\/\/127\.0\.0\.1:\d+)$/.test(url)) {
        console.log('  That is not a project URL. It starts with wss://');
        continue;
      }
      got[name] = url;
    } else got[name] = text;
    console.log(`  Got the ${LABELS[name].replace(/ \(.*/, '')}.`);
  }
}

console.log('In LiveKit: Settings > API keys. Paste the 3 lines it gives you, all at once, then press Enter.');
console.log('What you paste stays hidden.\n');
for (;;) {
  const s = await collect();
  process.stdout.write('\nChecking with LiveKit… ');
  try {
    const url = s.LIVEKIT_URL.replace(/^ws/, 'http');
    await new RoomServiceClient(url, s.LIVEKIT_API_KEY, s.LIVEKIT_API_SECRET, { requestTimeout: 10 }).listRooms();
  } catch (err) {
    console.log(
      err.status === 401
        ? '\nLiveKit says the key and secret don’t belong together, or the key was deleted. Copy all 3 again.\n'
        : `\nLiveKit didn’t answer (${err.status ?? 'no connection'}). Check the project URL and try again.\n`,
    );
    continue;
  }
  console.log('they work.\n');
  if (process.argv.includes('--check')) break;
  const text = Object.keys(LABELS)
    .map((name) => `${name}=${s[name]}`)
    .join('\n');
  if (spawnSync('clip', { input: text }).status !== 0) {
    console.error('Could not copy to the clipboard. Tell Claude.');
    process.exit(1);
  }
  console.log('All 3 settings are copied. In Vercel > Settings > Environment Variables:');
  console.log('  1. Click in the first empty "Key" box and press Ctrl+V.');
  console.log('  2. Click Save.');
  console.log('  3. Tell Claude "done".');
  break;
}
process.exit(0);
