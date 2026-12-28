// New rooms, online. The phone leaves its pictures in private storage (R2). The Mac collects them, designs the
// sets and brings the results back. The Mac only makes outgoing calls, so nothing on it is open to the internet.
const ID = /^job-[a-f0-9-]{36}$/;
const OUTPUT = /^(project\.json|look\.jpg|(?:photo|preview|shot)-\d{1,2}\.jpg)$/;
const FINAL = ['ready', 'failed'];
const MB = 1024 * 1024;
const AWAKE = 90_000;
const AT_ONCE = 3; // rooms the Mac designs side by side, as in scripts/jobs.mjs

const say = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });
const no = (error, status = 400) => say({ error }, status);

async function rows(store) {
  const all = [];
  let cursor;
  do {
    const page = await store.list({ prefix: 'status/', include: ['customMetadata'], cursor });
    all.push(...page.objects.map((o) => JSON.parse(o.customMetadata.row)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return all.sort((a, b) => b.created - a.created);
}
const readRow = async (store, id) => {
  const found = ID.test(id) ? await store.head('status/' + id) : null;
  return found ? JSON.parse(found.customMetadata.row) : null;
};
const writeRow = (store, row) => store.put('status/' + row.id, '', { customMetadata: { row: JSON.stringify(row) } });
const lastSeen = async (store) => (await store.head('worker'))?.uploaded?.getTime() ?? 0;

/** People added from the phone, next to the ones the app came with. */
export async function added(store) {
  if (!store) return [];
  const page = await store.list({ prefix: 'people/', include: ['customMetadata'] });
  return page.objects.map((o) => ({ id: o.key.slice(7), name: o.customMetadata.name, rooms: [] }));
}
export async function addPerson(request, store, known) {
  if (!store) return no('Adding people is not switched on.', 503);
  if (request.headers.get('X-Set-Builder') !== 'person') return no('Use the form.');
  const name = String((await request.json().catch(() => ({}))).name ?? '').replace(/[^\p{L}\p{N}' .&-]/gu, '').trim().slice(0, 40);
  const base = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  if (!base) return no('Type a name.');
  const same = known.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) return say({ id: same.id });
  if (known.length >= 200) return no('That is a lot of people. Ask the owner to tidy up.', 429);
  let id = base;
  for (let n = 2; known.some((p) => p.id === id); n++) id = base + '-' + n;
  await store.put('people/' + id, '', { customMetadata: { name } });
  return say({ id }, 201);
}

/** What someone in the app may do. `person` limits a guest to their own rooms. */
export async function rooms(request, url, store, person) {
  if (!store) return no('Adding rooms is not switched on.', 503);
  const mine = (row) => row && (!person || row.person === person);
  if (request.method === 'GET' && url.pathname === '/jobs') return say((await rows(store)).filter(mine));
  if (request.method === 'GET') {
    const row = await readRow(store, url.pathname.slice(6));
    if (!mine(row)) return no('Room not found.', 404);
    if (row.phase === 'queued' && Date.now() - (await lastSeen(store)) > AWAKE)
      row.message = 'Saved. It starts as soon as the owner’s Mac wakes up.';
    return say(row);
  }
  if (request.method === 'DELETE') {
    // Only the owner can take a room away. A shared link cannot.
    const id = url.pathname.slice(6);
    if (person || !(await readRow(store, id))) return no('Only the owner can delete a room, from their own link.', 404);
    await store.put('gone/' + id, ''); // first, so a late upload from the Mac cleans up after itself
    await store.delete('status/' + id);
    await store.delete('in/' + id);
    const files = await store.list({ prefix: 'out/' + id + '/' });
    await Promise.all(files.objects.map((o) => store.delete(o.key)));
    return say({});
  }
  if (request.method !== 'POST' || url.pathname !== '/jobs' || request.headers.get('X-Set-Builder') !== 'room') return no('Use the room form.');
  const type = request.headers.get('Content-Type') ?? '';
  const size = Number(request.headers.get('Content-Length'));
  if (!type.startsWith('multipart/form-data;') || !size || size > 36 * MB) return no('Send up to 12 pictures at once.');
  const who = url.searchParams.get('person') ?? '';
  if (!/^[a-z0-9-]{1,40}$/.test(who) || (person && who !== person)) return no('Room not found.', 404);
  const waiting = (await rows(store)).filter((r) => !FINAL.includes(r.phase));
  if (waiting.length >= 12) return no('Twelve rooms are already in line. Try again in a few minutes.', 429);
  const row = {
    id: 'job-' + crypto.randomUUID(),
    person: who,
    room: (url.searchParams.get('room') ?? '').slice(0, 40),
    name: (url.searchParams.get('name') ?? 'New room').slice(0, 50),
    created: Date.now(),
    tries: 0,
    phase: 'queued',
    message: waiting.length >= AT_ONCE ? 'In line behind ' + (waiting.length - AT_ONCE + 1) : 'Starting',
  };
  await store.put('in/' + row.id, request.body, { httpMetadata: { contentType: type } });
  await writeRow(store, row);
  return say(row, 202);
}

/** A finished room's files, only once it is ready. */
export async function roomFile(url, store, person) {
  const [, , id, file] = url.pathname.split('/');
  const row = store && OUTPUT.test(file) ? await readRow(store, id) : null;
  if (!(row?.phase === 'ready' || row?.plan) || (person && row.person !== person)) return no('Not found', 404);
  const found = await store.get('out/' + id + '/' + file);
  if (!found) return no('Not found', 404);
  return new Response(found.body, { headers: { 'Content-Type': file.endsWith('.json') ? 'application/json' : 'image/jpeg' } });
}

/** What the Mac may do, with its own key. */
export async function worker(request, url, store) {
  const [, , action, id, file] = url.pathname.split('/');
  if (action === 'next' && request.method === 'POST') {
    if (Date.now() - (await lastSeen(store)) > AWAKE / 3) await store.put('worker', '');
    // Oldest first. A room that was interrupted is still unfinished, so it comes round again.
    // Leave out the ones the Mac says it is already making.
    const { busy = [] } = await request.json().catch(() => ({}));
    const row = (await rows(store)).filter((r) => !FINAL.includes(r.phase) && !busy.includes(r.id)).pop();
    if (!row) return say({});
    if (row.tries >= 3) {
      await writeRow(store, { ...row, phase: 'failed', message: 'This one kept stopping. Please send it again.' });
      await store.delete('in/' + row.id);
      return say({});
    }
    await writeRow(store, { ...row, tries: row.tries + 1 });
    return say({ row });
  }
  if (action === 'alive' && request.method === 'POST') {
    await store.put('worker', '');
    return say({});
  }
  if (action === 'keep' && request.method === 'PUT' && ID.test(id ?? '')) {
    // Brings back a finished room from the Mac's own copy. The files follow through /worker/out.
    const { person, name, created } = await request.json();
    if (!/^[a-z0-9-]{1,40}$/.test(person ?? '') || (await readRow(store, id))) return no('That room is already there, or has no person.', 409);
    await store.delete('gone/' + id);
    const kept = { id, person, room: '', name: String(name || 'Room').slice(0, 50), created: Number(created) || Date.now(), tries: 0, phase: 'ready', message: 'Your sets are ready' };
    await writeRow(store, kept);
    return say(kept, 201);
  }
  const row = await readRow(store, id ?? '');
  if (!row) return no('Not found', 404);
  if (action === 'in' && request.method === 'GET') {
    const found = await store.get('in/' + id);
    return found ? new Response(found.body, { headers: { 'Content-Type': found.httpMetadata.contentType } }) : no('Not found', 404);
  }
  // The room can be deleted while this is on its way. Then nothing of it may stay.
  const unless = async (path) => {
    if (!(await store.head('gone/' + id))) return say({});
    await store.delete(path);
    return no('Not found', 404);
  };
  if (action === 'out' && request.method === 'PUT' && OUTPUT.test(file)) {
    await store.put('out/' + id + '/' + file, request.body);
    return unless('out/' + id + '/' + file);
  }
  if (action === 'status' && request.method === 'PUT') {
    const { phase, message, name, plan } = await request.json();
    await store.put('worker', '');
    await writeRow(store, { ...row, phase, message: String(message).slice(0, 160), name: String(name ?? row.name).slice(0, 50), ...(Number(plan) > 0 && { plan: Number(plan) }) });
    if (FINAL.includes(phase)) await store.delete('in/' + id); // the originals are not kept online
    return unless('status/' + id);
  }
  return no('Not found', 404);
}
