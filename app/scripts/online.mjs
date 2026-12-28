// Collects rooms sent from any phone and designs them here, on the Mac's own Codex and ChatGPT plans.
// It only makes outgoing calls. Run by the LaunchAgent that scripts/install-online.sh sets up.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobsAt } from './jobs.mjs';
import { buildRoom } from './worker.mjs';

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The Codex in the app's own folder keeps every picture and every talk it ever had: 4 GB in one evening. The rooms have theirs, so these go. */
export async function tidy(home, older = 3600_000) {
  const now = Date.now();
  for (const folder of ['generated_images', 'sessions'])
    for (const name of await readdir(join(home, folder), { recursive: true }).catch(() => [])) {
      const at = await stat(join(home, folder, name)).catch(() => null);
      if (at?.isFile() && now - at.mtimeMs > older) await rm(join(home, folder, name), { force: true });
    }
  for (const name of await readdir(home).catch(() => []))
    if (/^thread_history_\d+\.sqlite(-wal|-shm)?$/.test(name) && ((await stat(join(home, name)).catch(() => null))?.size ?? 0) > 2e8) await rm(join(home, name), { force: true });
}

/** One pass: take the next room, if any, and see it through. Returns its id. */
export async function collect({ site, key, jobs, busy = new Set(), claimed = () => {}, wait = 400, greet = 30000 }) {
  const call = async (path, options = {}) => {
    const res = await fetch(site + '/worker/' + path, { ...options, headers: { ...options.headers, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(path.split('/')[0] + ' answered ' + res.status);
    return res;
  };
  const { row } = await (await call('next', { method: 'POST', body: JSON.stringify({ busy: [...busy] }) })).json();
  if (!row) return;
  const { id } = row;
  busy.add(id);
  claimed();
  try {
    await seeThrough(call, jobs, row, wait, greet);
  } finally {
    busy.delete(id);
  }
  return id;
}

async function seeThrough(call, jobs, row, wait, greet) {
  const { id } = row;
  const tell = (phase, message, name, plan) => call('status/' + id, { method: 'PUT', body: JSON.stringify({ phase, message, name, plan }) });
  let local;
  // After a dropped connection the room is still being made, or done, here. Only start again if it stopped.
  if ([undefined, 'failed'].includes(jobs.phaseOf(id))) {
    const sent = await call('in/' + id);
    const body = Buffer.from(await sent.arrayBuffer());
    await jobs.setAside(id);
    const form = {
      method: 'POST',
      headers: { 'content-type': sent.headers.get('content-type'), 'content-length': body.length, 'x-set-builder': 'room' },
      async *[Symbol.asyncIterator]() {
        yield body;
      },
    };
    try {
      // The site checked who may add to this person's rooms. The form has to name the same person.
      await jobs.api(form, 'jobs', id, row.person);
    } catch (e) {
      await tell('failed', e.status ? e.message : 'The Mac could not open these pictures. Please send them again.');
      return;
    }
  }
  // Everything is sent before anyone is told about it, so a page never asks for a picture that is not there.
  let sentPlan = 0;
  const sentFiles = new Set();
  const send = async (plan) => {
    // Read the plan once, and send the pictures of that plan before it. A newer plan gets its own round.
    const at = (name) => jobs.file('projects/' + id + '/' + name);
    const body = await readFile(at('project.json'));
    const project = JSON.parse(body);
    const names = [project.look?.file, ...Object.values(project.photos).map((p) => p.file), ...project.sets.flatMap((s) => [s.preview, s.shot])];
    const put = async (name) => {
      const path = at(name);
      if (path && existsSync(path)) await call('out/' + id + '/' + name, { method: 'PUT', body: await readFile(path) }).then(() => sentFiles.add(name));
    };
    await Promise.all(names.filter((n) => n && !sentFiles.has(n)).map(put));
    await call('out/' + id + '/project.json', { method: 'PUT', body });
    sentPlan = plan;
  };
  let shown = '';
  let greeted = Date.now();
  for (;;) {
    local = await jobs.api({ method: 'GET' }, 'jobs/' + id);
    if (['ready', 'failed'].includes(local.phase)) break;
    const fresh = (local.plan ?? 0) > sentPlan;
    if (fresh) await send(local.plan).catch(() => {}); // tried again on the next round
    if ((local.message !== shown || fresh) && local.phase !== 'queued') {
      shown = local.message;
      await tell(local.phase, local.message, local.name, sentPlan || undefined).catch(() => {}); // a missed update is not worth losing the room
    }
    // A long drawing is not a sleeping Mac. Rooms in line need to know that.
    if (Date.now() - greeted > greet) {
      greeted = Date.now();
      await call('alive', { method: 'POST' }).catch(() => {});
    }
    await pause(wait);
  }
  if (local.phase === 'ready') await send(local.plan);
  await tell(local.phase, local.message, local.name, sentPlan || undefined);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = fileURLToPath(new URL('..', import.meta.url));
  const key = process.env.WORKER_KEY;
  const site = process.env.SITE;
  if (!key || !site) throw new Error('Put WORKER_KEY and SITE in ~/.my-set-builder/keys.env.');
  const jobs = await jobsAt(join(app, 'public'), join(app, '.jobs'), buildRoom);
  console.log(new Date().toISOString(), 'listening for rooms');
  // Keeps the Mac from dozing off while it is plugged in, and always while a room is being made.
  spawn('/usr/bin/caffeinate', ['-s', '-w', String(process.pid)], { stdio: 'ignore' });
  // Asks often for half a day after someone used it, and every five seconds after that.
  const busy = new Set();
  let trouble = '',
    used = Date.now(),
    tidied = 0;
  for (;;) {
    const before = busy.size;
    if (before < 3) {
      const awake = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
      // Go on as soon as this pass has claimed a room, or found none.
      await new Promise((goOn) => {
        collect({ site, key, jobs, busy, claimed: goOn })
          .then((id) => {
            if (id) console.log(new Date().toISOString(), id, 'done');
            trouble = '';
          })
          .catch((e) => {
            if (e.message !== trouble) console.log(new Date().toISOString(), (trouble = e.message));
            return pause(5000);
          })
          .finally(() => {
            awake.kill();
            goOn();
          });
      });
    }
    if (busy.size) used = Date.now();
    // Nothing is writing there now.
    else if (Date.now() - tidied > 1800_000) {
      tidied = Date.now();
      await tidy(join(homedir(), '.my-set-builder', 'lean', '.codex')).catch(() => {});
    }
    await pause(busy.size > before ? 0 : Date.now() - used < 12 * 3600_000 ? 1500 : 5000);
  }
}
