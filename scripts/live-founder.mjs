// Run by the owner, once: creates the first Founder on the live site with the login from .env.dev.local
// (the one used on this computer), so the live site shows the normal sign-in page.
//   node scripts/live-founder.mjs
import readline from 'node:readline';
import { Writable } from 'node:stream';

const site = process.argv[2] ?? 'https://contract-to-code-work.vercel.app';
process.loadEnvFile(new URL('../.env.dev.local', import.meta.url));
const { HUB_OWNER_NAME: name, HUB_OWNER_EMAIL: email, HUB_OWNER_PASSWORD: saved } = process.env;

let hidden = false;
const screen = new Writable({ write: (chunk, _enc, done) => (hidden || process.stdout.write(chunk), done()) });
const rl = readline.createInterface({ input: process.stdin, output: screen, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function askHidden(question) {
  process.stdout.write(question);
  hidden = true;
  const { value, done } = await lines.next();
  hidden = false;
  process.stdout.write('\n');
  if (done) process.exit(1);
  return value.trim();
}

const status = await fetch(`${site}/api/auth/setup-status`).then((r) => r.json());
if (status.needsSetup === false) {
  console.log(`A Founder already exists. Sign in at ${site}`);
  process.exit(0);
}
let password = saved ?? '';
while (password.length < 10) {
  password = await askHidden('Choose a password for the live site, at least 10 characters (hidden): ');
}
for (;;) {
  const token = await askHidden('Paste the setup code (SETUP_TOKEN in Vercel; hidden), then press Enter: ');
  const res = await fetch(`${site}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: new URL(site).origin },
    body: JSON.stringify({ setupToken: token, name, email, password, confirm: password }),
  });
  if (res.ok) {
    console.log(`\nDone. Open ${site}, refresh, and sign in with ${email}`);
    break;
  }
  const { error } = await res.json();
  console.log(`${error?.message ?? 'That did not work.'}\n`);
}
process.exit(0);
