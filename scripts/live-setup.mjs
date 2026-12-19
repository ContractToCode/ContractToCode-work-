// Run by the owner, once: prepares the live site's settings without showing a secret to anyone.
//   node scripts/live-setup.mjs <database user> <cluster address>
// Asks for the database password (hidden), checks it against the real database, and copies all settings for Vercel.
// Nothing is written to disk.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import readline from 'node:readline';
import { Writable } from 'node:stream';

const [user, host, scheme = 'mongodb+srv', site = 'https://contract-to-code-work.vercel.app'] = process.argv.slice(2);
if (!user || !host) {
  console.error('Usage: node scripts/live-setup.mjs <database user> <cluster address>');
  process.exit(1);
}
const { MongoClient } = createRequire(new URL('../server/package.json', import.meta.url))('mongodb');

let hidden = false;
const screen = new Writable({ write: (chunk, _enc, done) => (hidden || process.stdout.write(chunk), done()) });
const rl = readline.createInterface({ input: process.stdin, output: screen, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(question, secret = false) {
  process.stdout.write(question);
  hidden = secret;
  const { value, done } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  if (done) process.exit(1);
  return value.trim();
}
const copy = (text) => spawnSync('clip', { input: text }).status === 0;

let uri;
for (;;) {
  const typed = await ask('Paste your NEW database password (it stays hidden), then press Enter: ', true);
  const password = typed.replace(/^<|>$/g, '');
  if (!password) continue;
  uri = `${scheme}://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/teamhub?retryWrites=true&w=majority&authSource=admin`;
  process.stdout.write('Checking it with your database… ');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 12_000 });
  try {
    await client.db().command({ ping: 1 });
    console.log('it works.\n');
    break;
  } catch (err) {
    if (err.code === 18 || err.code === 8000 || /auth/i.test(err.message)) {
      console.log('\nThat password is not right. Copy it again from Atlas and try once more.\n');
    } else {
      console.log('\nThe database did not answer. In Atlas: Network Access > Add IP Address > Allow Access from Anywhere >');
      console.log('Confirm. Wait until it says Active, then try again.\n');
    }
  } finally {
    await client.close().catch(() => {});
  }
}

const code = randomBytes(16).toString('hex');
const settings = `MONGODB_URI=${uri}\nSETUP_TOKEN=${code}\nAPP_ORIGIN=${site}`;
if (!copy(settings)) {
  console.error('Could not copy to the clipboard. Tell Claude.');
  process.exit(1);
}
console.log('All 3 settings are copied. Now, in Vercel > Settings > Environment Variables:');
console.log('  1. Click in the first empty "Key" box and press Ctrl+V. All 3 fill in by themselves.');
console.log('  2. Click Save.');
console.log('  3. Tell Claude "done", and leave this window open.\n');
console.log('Waiting for the live site…');
for (;;) {
  const status = await fetch(`${site}/api/auth/setup-status`).then((r) => r.json(), () => ({}));
  if (status.needsSetup === false) {
    console.log('The live site is ready and already has a Founder. Sign in there.');
    break;
  }
  if (status.needsSetup) {
    copy(code);
    console.log(`\nThe live site is ready: ${site}`);
    console.log('Your setup code is copied. Paste it into "Setup code" and create your Founder login.');
    break;
  }
  await new Promise((r) => setTimeout(r, 5000));
}
rl.close();
process.exit(0);
