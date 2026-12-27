import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript helper
import { serve } from '../scripts/server.mjs';

let server: Server;
const top = mkdtempSync(join(tmpdir(), 'set-builder-'));
const root = join(top, 'web');
const get = (path: string, headers = {}) =>
  new Promise<{ status: number; body: string; range?: string }>((ok, no) =>
    request({ port: (server.address() as AddressInfo).port, path, headers }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d)).on('end', () => ok({ status: res.statusCode!, body, range: res.headers['content-range'] }));
    })
      .on('error', no)
      .end(),
  );

beforeAll(async () => {
  mkdirSync(root);
  mkdirSync(join(root, '.people'));
  writeFileSync(join(root, '.people', 'test-2.jpg'), 'private portrait');
  symlinkSync(join(root, '.people', 'test-2.jpg'), join(root, 'alias.jpg'));
  writeFileSync(join(top, 'secret'), 'secret');
  writeFileSync(join(root, 'index.html'), 'hello');
  server = await serve({ root, key: 'k', port: 0, host: '127.0.0.1' });
});
afterAll(() => void server.close());

it('serves the app only under its key', async () => {
  expect(await get('/k/')).toMatchObject({ status: 200, body: 'hello' });
  for (const path of ['/', '/index.html', '/wrong/', '/k/../secret', '/k/%2e%2e/secret', '/k/%2e%2e%2fsecret']) expect((await get(path)).status, path).toBe(404);
});
it('never serves portraits even inside the keyed web root', async () => {
  for (const path of ['.people/test-2.jpg', '%2Epeople%2Ftest-2.jpg', 'alias.jpg', '.people/test-2.jpg?raw']) {
    expect((await get('/k/' + path)).status, path).toBe(404);
  }
});
it('blocks portraits over Vite HTTP, including file and raw imports', async () => {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root, configFile: resolve('vite.config.ts'), logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, hmr: false }, optimizeDeps: { noDiscovery: true },
  });
  try {
    await vite.listen();
    const url = 'http://127.0.0.1:' + (vite.httpServer!.address() as AddressInfo).port;
    expect((await fetch(url + '/')).status).toBe(200);
    for (const path of ['/.people/test-2.jpg', '/%2epeople/test-2.jpg', '/.people/test-2.jpg?raw', '/@fs/' + root + '/.people/test-2.jpg', '/alias.jpg']) {
      const res = await fetch(url + path);
      expect(await res.text(), path).not.toContain('private portrait');
      expect(res.ok, path).toBe(false);
    }
  } finally {
    await vite.close();
  }
});
it('sends parts of a file, which Safari needs for sound', async () => {
  expect(await get('/k/index.html', { Range: 'bytes=1-2' })).toMatchObject({ status: 206, body: 'el', range: 'bytes 1-2/5' });
  expect(await get('/k/index.html', { Range: 'bytes=-2' })).toMatchObject({ status: 206, body: 'lo' });
  expect((await get('/k/index.html', { Range: 'bytes=9-' })).status).toBe(416);
});
it('survives a garbled address', async () => {
  expect((await get('/%E0%A4%A')).status).toBe(400);
  expect((await get('/k/')).status).toBe(200);
});
