import net from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startHarness, type Harness } from './harness.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h.stop());

it('a half-sent request to the live-updates address can’t stop the server', async () => {
  const { port } = new URL(h.baseUrl);
  const answer = await new Promise<string>((resolve, reject) => {
    const s = net.connect(Number(port), '127.0.0.1');
    let got = '';
    s.on('error', reject);
    s.on('data', (d) => (got += d));
    s.on('close', () => resolve(got));
    s.write('POST /socket.io/?EIO=4&transport=polling HTTP/1.1\r\nHost: x\r\nContent-Length: 1\r\nConnection: close\r\n\r\n');
    // The body arrives only after the server has answered.
    setTimeout(() => s.end('x'), 300);
  });
  expect(answer).toMatch(/^HTTP\/1\.1 400/);
  expect(answer.match(/HTTP\/1\.1/g)).toHaveLength(1); // one answer, not two
  await new Promise((r) => setTimeout(r, 100));
  expect((await fetch(`${h.baseUrl}/api/health`)).status).toBe(200);
});
