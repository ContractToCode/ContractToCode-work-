// npm run dev — API on :3000 with an in-memory MongoDB + sample people, and Vite on :5173.
import { spawn } from 'node:child_process';
const run = (cmd, args, cwd) =>
  spawn(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
const api = run(
  'node',
  ['--watch', 'src/dev/memory-server.ts', '--port', '3000', '--origin', 'http://localhost:5173'],
  'server',
);
const web = run('npx', ['vite'], 'client');
const stop = () => {
  api.kill();
  web.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
