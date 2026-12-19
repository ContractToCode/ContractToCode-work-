// Run by the owner, once: checks the LiveKit (video call) settings and copies them for Vercel.
//   node scripts/live-calls.mjs
// The secret stays hidden and nothing is written to disk.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import readline from 'node:readline';
import { Writable } from 'node:stream';

const { RoomServiceClient } = createRequire(new URL('../server/package.json', import.meta.url))('livekit-server-sdk');
let hidden = false;
const screen = new Writable({ write: (chunk, _enc, done) => (hidden || process.stdout.write(chunk), done()) });
const rl = readline.createInterface({ input: process.stdin, output: screen, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(question, secret = false) {
  for (;;) {
    process.stdout.write(question);
    hidden = secret;
    const { value, done } = await lines.next();
    hidden = false;
    if (secret) process.stdout.write('\n');
    if (done) process.exit(1);
    if (value.trim()) return value.trim().replace(/^["']|["']$/g, '');
  }
}

for (;;) {
  const typed = await ask('1. Project URL (looks like wss://your-project.livekit.cloud): ');
  const url = typed.replace(/^http/, 'ws').replace(/\/+$/, '');
  if (!/^(wss:\/\/[^\s/]+|ws:\/\/127\.0\.0\.1:\d+)$/.test(url)) {
    console.log('That is not a project URL. It starts with wss://\n');
    continue;
  }
  const key = await ask('2. API key: ');
  const secret = await ask('3. API secret (stays hidden): ', true);
  process.stdout.write('Checking with LiveKit… ');
  try {
    await new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret, { requestTimeout: 10 }).listRooms();
  } catch (err) {
    console.log(`\nLiveKit did not accept these (${err.status ?? 'no answer'}). Copy them again and start over.\n`);
    continue;
  }
  console.log('they work.\n');
  const text = `LIVEKIT_URL=${url}\nLIVEKIT_API_KEY=${key}\nLIVEKIT_API_SECRET=${secret}`;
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
