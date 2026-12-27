import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/_middleware.js';
import { cleanImage, jobsAt } from '../scripts/jobs.mjs';
import { collect } from '../scripts/online.mjs';
import { snapped } from './snapped.ts';

const APP_KEY = 'a'.repeat(32);
const WORKER_KEY = 'w'.repeat(32);
const root = resolve('tests/public');
const jpeg = await cleanImage(await readFile(join(root, 'icon.png')));

/** Just enough of R2 to hold the rooms. */
function bucket() {
  const kept = new Map();
  const view = (key) => kept.has(key) ? { key, ...kept.get(key), body: kept.get(key).bytes } : null;
  return {
    kept,
    head: async (key) => view(key),
    get: async (key) => view(key),
    delete: async (key) => void kept.delete(key),
    put: async (key, body, options = {}) =>
      void kept.set(key, { bytes: Buffer.from(await new Response(body).arrayBuffer()), uploaded: new Date(), customMetadata: options.customMetadata, httpMetadata: options.httpMetadata }),
    list: async ({ prefix }) => ({ truncated: false, objects: [...kept.keys()].filter((k) => k.startsWith(prefix)).map(view) }),
  };
}
let ROOMS, jobs, worker;
const site = (path, { headers = { Cookie: 'sb_key=' + APP_KEY }, ...options } = {}) =>
  onRequest({
    request: new Request('https://app.test' + path, { headers, duplex: 'half', ...options }),
    env: { APP_KEY, WORKER_KEY, ROOMS, ASSETS: { fetch: async (url) => new Response(await readFile(join(root, url.pathname))) } },
    next: async () => new Response('page'),
  });
const send = async (person = 'sam', inForm = person, headers) => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ person: inForm, room: '', name: 'Garage', count: '1' })) form.set(k, v);
  form.set('photo', new Blob([jpeg], { type: 'image/jpeg' }), 'room.jpg');
  const packed = new Response(form);
  const bytes = await packed.arrayBuffer();
  return site('/jobs?person=' + person + '&name=Garage', {
    method: 'POST',
    body: bytes,
    headers: { Cookie: 'sb_key=' + APP_KEY, 'X-Set-Builder': 'room', 'Content-Type': packed.headers.get('Content-Type'), 'Content-Length': String(bytes.byteLength), ...headers },
  });
};
const pass = () => collect({ site: 'https://app.test', key: WORKER_KEY, jobs, wait: 5 });

beforeEach(async () => {
  ROOMS = bucket();
  worker = async ({ id, folder }) => {
    for (const n of [1, 2, 3]) await writeFile(join(folder, 'preview-' + n + '.jpg'), jpeg);
    return { ...structuredClone(snapped), id };
  };
  jobs = await jobsAt(root, await mkdtemp(join(tmpdir(), 'online-')), (job) => worker(job));
  vi.stubGlobal('fetch', (url, options) => site(new URL(url).pathname, options));
});
afterEach(() => vi.unstubAllGlobals());

it('takes a room from any phone, designs it on the Mac and shows it online', async () => {
  const res = await send();
  expect(res.status).toBe(202);
  const { id } = await res.json();
  expect((await (await site('/jobs/' + id)).json()).message).toMatch(/Mac wakes up/);
  expect((await site('/projects/' + id + '/project.json')).status).toBe(404);
  expect(await pass()).toBe(id);
  expect(await (await site('/jobs/' + id)).json()).toMatchObject({ phase: 'ready', name: 'Garage', person: 'sam' });
  for (const file of ['project.json', 'photo-1.jpg', 'preview-3.jpg']) expect((await site('/projects/' + id + '/' + file)).status, file).toBe(200);
  for (const file of ['input.json', 'status.json', 'analysis.json']) expect((await site('/projects/' + id + '/' + file)).status, file).toBe(404);
  expect([...ROOMS.kept.keys()].some((k) => k.startsWith('in/'))).toBe(false);
  expect(await pass()).toBeUndefined();
});

it('keeps rooms apart: a guest only sees and adds their own', async () => {
  const { id } = await (await send('sam')).json();
  await pass();
  const { g } = await (await site('/share?person=kim')).json();
  const guest = { Cookie: 'sb_guest=' + g };
  expect(await (await site('/jobs', { headers: guest })).json()).toEqual([]);
  expect((await site('/jobs/' + id, { headers: guest })).status).toBe(404);
  expect((await site('/projects/' + id + '/project.json', { headers: guest })).status).toBe(404);
  expect((await send('sam', 'sam', { ...guest })).status).toBe(404);
  expect((await send('kim', 'kim', { ...guest })).status).toBe(202);
  const sneaky = await (await send('kim', 'sam', { ...guest })).json();
  await pass();
  await pass();
  expect(await (await site('/jobs/' + sneaky.id)).json()).toMatchObject({ phase: 'failed' });
});

it('picks an interrupted room up again, and gives up after three tries', async () => {
  const { id } = await (await send()).json();
  const next = () => site('/worker/next', { method: 'POST', headers: { Authorization: 'Bearer ' + WORKER_KEY } });
  expect((await (await next()).json()).row.id).toBe(id);
  expect(await pass()).toBe(id);
  const second = await (await send()).json();
  for (let i = 0; i < 3; i++) expect((await (await next()).json()).row.id).toBe(second.id);
  expect(await (await next()).json()).toEqual({});
  expect(await (await site('/jobs/' + second.id)).json()).toMatchObject({ phase: 'failed' });
});

it('refuses the worker door without its own key, and passes on why a room failed', async () => {
  for (const Authorization of ['', 'Bearer ' + APP_KEY, 'Bearer ']) expect((await site('/worker/next', { method: 'POST', headers: { Authorization } })).status).toBe(401);
  worker = async () => {
    throw new Error('Try clearer views of each wall.');
  };
  const { id } = await (await send()).json();
  await pass();
  expect(await (await site('/jobs/' + id)).json()).toMatchObject({ phase: 'failed', message: 'Try clearer views of each wall.' });
});

it('finishes a room after the connection drops, without making it twice or deleting anything', async () => {
  let made = 0;
  const make = worker;
  worker = (job) => (made++, make(job));
  const { id } = await (await send()).json();
  const put = ROOMS.put;
  let broken = true;
  ROOMS.put = (key, ...rest) => {
    if (broken && key.startsWith('out/')) throw new Error('offline');
    return put(key, ...rest);
  };
  await expect(pass()).rejects.toThrow();
  broken = false;
  expect(await pass()).toBe(id);
  expect(made).toBe(1);
  expect(await (await site('/jobs/' + id)).json()).toMatchObject({ phase: 'ready' });
});

it('keeps a stopped attempt when it tries again', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'online-'));
  const { id } = await (await send()).json();
  await mkdir(join(dir, id));
  await writeFile(join(dir, id, 'status.json'), JSON.stringify({ id, phase: 'drawing' }));
  await writeFile(join(dir, id, 'drawing-1.png'), 'half done');
  jobs = await jobsAt(root, dir, (job) => worker(job));
  await pass();
  const kept = (await readdir(dir)).find((f) => f.startsWith('stopped-') && f.endsWith(id));
  expect(await readFile(join(dir, kept, 'drawing-1.png'), 'utf8')).toBe('half done');
});

it('says it is awake during a long drawing, so the next room is not told the Mac sleeps', async () => {
  const make = worker;
  worker = async (job) => (await new Promise((ok) => setTimeout(ok, 120)), make(job));
  await send();
  await new Promise((ok) => setTimeout(ok, 5)); // the older room goes first
  for (let i = 0; i < 2; i++) await send();
  const second = await (await send()).json();
  const running = collect({ site: 'https://app.test', key: WORKER_KEY, jobs, wait: 5, greet: 10 });
  await new Promise((ok) => setTimeout(ok, 40));
  ROOMS.kept.get('worker').uploaded = new Date(0);
  await new Promise((ok) => setTimeout(ok, 40));
  expect((await (await site('/jobs/' + second.id)).json()).message).toBe('In line behind 1');
  await running;
});

it('opens the plan before the pictures are done, and lets the Mac take other rooms meanwhile', async () => {
  let draw;
  const drawn = new Promise((ok) => (draw = ok));
  worker = async ({ id, folder, publish }) => {
    const p = { ...structuredClone(snapped), id };
    const early = structuredClone(p);
    for (const s of early.sets) (s.pending = true), delete s.preview;
    await publish(early);
    await drawn;
    for (const n of [1, 2, 3]) await writeFile(join(folder, 'preview-' + n + '.jpg'), jpeg);
    return p;
  };
  const { id } = await (await send()).json();
  await new Promise((ok) => setTimeout(ok, 5));
  const other = await (await send()).json();
  const busy = new Set();
  const running = collect({ site: 'https://app.test', key: WORKER_KEY, jobs, busy, wait: 5 });
  let row;
  for (let i = 0; i < 100 && !row?.plan; i++) {
    await new Promise((ok) => setTimeout(ok, 10));
    row = await (await site('/jobs/' + id)).json();
  }
  expect(row.phase).not.toBe('ready');
  const file = (name) => site('/projects/' + id + '/' + name);
  expect((await (await file('project.json')).json()).sets[0].pending).toBe(true);
  expect((await file('photo-1.jpg')).status).toBe(200);
  expect((await file('preview-1.jpg')).status).toBe(404);
  expect([...busy]).toEqual([id]);
  const next = await (await site('/worker/next', { method: 'POST', body: JSON.stringify({ busy: [id] }), headers: { Authorization: 'Bearer ' + WORKER_KEY } })).json();
  expect(next.row.id).toBe(other.id);
  draw();
  await running;
  expect((await (await file('project.json')).json()).sets[0].preview).toBe('preview-1.jpg');
  expect((await file('preview-1.jpg')).status).toBe(200);
});

it('adds someone new from the phone, with rooms and a link of their own', async () => {
  const add = (name, headers = { Cookie: 'sb_key=' + APP_KEY }) => site('/people', { method: 'POST', body: JSON.stringify({ name }), headers: { 'X-Set-Builder': 'person', ...headers } });
  expect(await (await add('Robin <b>')).json()).toEqual({ id: 'robin-b' });
  expect(await (await add('Róbin O’Neil')).json()).toEqual({ id: 'robin-oneil' });
  expect(await (await add('robin b')).json()).toEqual({ id: 'robin-b' }); // not twice
  expect((await add('!!')).status).toBe(400);
  const { g } = await (await site('/share?person=robin-b')).json();
  const guest = { Cookie: 'sb_guest=' + g };
  expect((await add('Mallory', guest)).status).toBe(404);
  expect(await (await site('/people.json', { headers: guest })).json()).toEqual([{ id: 'robin-b', name: 'Robin b', rooms: [] }]);
  const { id } = await (await send('robin-b', 'robin-b', guest)).json();
  await pass(); // this Mac has never heard of Robin
  expect(await (await site('/jobs/' + id, { headers: guest })).json()).toMatchObject({ phase: 'ready', person: 'robin-b' });
});

it('lets only the owner delete a room, pictures included', async () => {
  const { id } = await (await send('kim')).json();
  await pass();
  const { g } = await (await site('/share?person=kim')).json();
  expect((await site('/jobs/' + id, { method: 'DELETE', headers: { Cookie: 'sb_guest=' + g } })).status).toBe(404);
  expect((await site('/projects/' + id + '/photo-1.jpg')).status).toBe(200);
  expect((await site('/jobs/' + id, { method: 'DELETE' })).status).toBe(200);
  expect((await site('/projects/' + id + '/photo-1.jpg')).status).toBe(404);
  expect([...ROOMS.kept.keys()].filter((k) => k.includes(id))).toEqual(['gone/' + id]); // only the number, so nothing comes back
});

it('brings a deleted room back from the copy on the Mac, once, and only with the Mac key', async () => {
  const { keep } = await import('../scripts/keep.mjs');
  const { id } = await (await send('kim')).json();
  await pass();
  await site('/jobs/' + id, { method: 'DELETE' });
  const folder = await mkdtemp(join(tmpdir(), 'keep-'));
  await writeFile(join(folder, 'project.json'), JSON.stringify({ ...snapped, id: 'other' }));
  for (const f of ['photo-1.jpg', 'preview-1.jpg', 'input.json', 'drawing-1.png.jpg']) await writeFile(join(folder, f), jpeg);
  const back = (key) => keep({ site: '', key, folder, id, person: 'tests', name: 'Kept', created: 5, send: site });
  await expect(back('wrong')).rejects.toThrow();
  expect(await back(WORKER_KEY)).toBe(2);
  expect(await (await site('/jobs/' + id)).json()).toMatchObject({ phase: 'ready', person: 'tests', name: 'Kept', created: 5 });
  expect((await (await site('/projects/' + id + '/project.json')).json()).id).toBe(id);
  expect((await site('/projects/' + id + '/preview-1.jpg')).status).toBe(200);
  await expect(back(WORKER_KEY)).rejects.toThrow('409');
});

it('leaves nothing behind when a room is deleted while the Mac is still sending', async () => {
  const { id } = await (await send('kim')).json();
  const mac = { Authorization: 'Bearer ' + WORKER_KEY };
  const put = ROOMS.put;
  let once = true;
  // The delete lands after the room was looked up and before its picture is written.
  ROOMS.put = async (key, ...rest) => {
    if (once && key.startsWith('out/')) {
      once = false;
      await site('/jobs/' + id, { method: 'DELETE' });
    }
    return put.call(ROOMS, key, ...rest);
  };
  expect((await site('/worker/out/' + id + '/photo-1.jpg', { method: 'PUT', body: jpeg, headers: mac })).status).toBe(404);
  expect((await site('/worker/status/' + id, { method: 'PUT', body: JSON.stringify({ phase: 'ready', message: 'x' }), headers: mac })).status).toBe(404);
  ROOMS.put = put;
  expect([...ROOMS.kept.keys()].filter((k) => k.includes(id))).toEqual(['gone/' + id]);
});

it('says when it has claimed a room, and not when there is none', async () => {
  const claimed = [];
  const go = () => collect({ site: 'https://app.test', key: WORKER_KEY, jobs, wait: 5, claimed: () => claimed.push(1) });
  await go();
  expect(claimed).toEqual([]);
  await send();
  await go();
  expect(claimed).toEqual([1]);
});

it('never sends a plan before the pictures it names', async () => {
  worker = async ({ id, folder, publish }) => {
    const p = { ...structuredClone(snapped), id };
    for (const s of p.sets) (s.pending = true), delete s.preview;
    await publish(p);
    for (const n of [1, 2, 3]) {
      await writeFile(join(folder, 'preview-' + n + '.jpg'), jpeg);
      Object.assign(p.sets[n - 1], { preview: 'preview-' + n + '.jpg', pending: false });
      await publish(p);
      await new Promise((ok) => setTimeout(ok, 8));
    }
    return p;
  };
  const { id } = await (await send()).json();
  const put = ROOMS.put;
  const early = [];
  ROOMS.put = async (key, body, ...rest) => {
    if (!key.endsWith('/project.json')) return put.call(ROOMS, key, body, ...rest);
    const text = await new Response(body).text();
    for (const s of JSON.parse(text).sets) if (s.preview && !ROOMS.kept.has('out/' + id + '/' + s.preview)) early.push(s.preview);
    return put.call(ROOMS, key, text, ...rest);
  };
  await collect({ site: 'https://app.test', key: WORKER_KEY, jobs, wait: 2 });
  ROOMS.put = put;
  expect(early).toEqual([]);
});
