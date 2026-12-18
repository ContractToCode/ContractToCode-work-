// npm run dev — API on :3000 with an in-memory MongoDB + sample people, and Vite on :5173.
// If the LiveKit test server is in .tools/livekit, real calls work too (this computer only).
import { spawn } from 'node:child_process';
import { hasLivekit, livekitEnv } from './livekit.mjs';

const calls = hasLivekit() ? livekitEnv(7880) : {};
const run = (cmd, args, cwd) =>
  spawn(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...calls } });
const children = [
  run(
    'node',
    ['--watch', 'src/dev/memory-server.ts', '--port', '3000', '--origin', 'http://localhost:5173'],
    'server',
  ),
  run('npx', ['vite'], 'client'),
];
if (hasLivekit()) {
  children.push(
    run('node', ['scripts/livekit.mjs', '--port', '7880', '--webhook', 'http://127.0.0.1:3000/api/livekit/webhook'], '.'),
  );
} else {
  console.log('Calls are off: no LiveKit test server in .tools/livekit (see scripts/livekit.mjs).');
}
const stop = () => {
  children.forEach((c) => c.kill());
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
