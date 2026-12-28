import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { problemsIn } from '../src/project.ts';

export const noPicture = 'No picture yet, the plan is ready';
const MB = 1024 * 1024;
export const readJSON = async (file) => JSON.parse(await readFile(file, 'utf8'));
const reject = (message) => {
  throw Object.assign(new Error(message), { status: 400 });
};

// Explicit decoders, not filename detection. Only the resized, freshly encoded bytes go to disk.
export async function cleanImage(bytes, mime) {
  const format =
    bytes.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpeg' : bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png' : null;
  if (!format || (mime && mime !== 'image/' + format)) reject('Use a JPEG or PNG photo.');
  return new Promise((resolve, fail) => {
    const child = execFile(
      'magick',
      [
        '-regard-warnings',
        '-limit',
        'thread',
        '2',
        '-limit',
        'width',
        '10000',
        '-limit',
        'height',
        '10000',
        '-limit',
        'memory',
        '256MiB',
        '-limit',
        'map',
        '0',
        '-limit',
        'disk',
        '0',
        format + ':-[0]',
        '-auto-orient',
        '-resize',
        '2000x2000>',
        '-strip',
        '-quality',
        '88',
        'jpeg:-',
      ],
      { encoding: 'buffer', timeout: 20000, maxBuffer: 10 * MB },
      (error, out) => {
        if (error?.code === 'ENOENT') return fail(new Error('Install ImageMagick on the Mac.'));
        if (error || !out.length) return fail(Object.assign(new Error('Could not read this photo. Try a smaller JPEG or PNG.'), { status: 400 }));
        resolve(out);
      },
    );
    child.stdin.on('error', () => {});
    child.stdin.end(bytes);
  });
}

/** A small copy for the planner and the painters. They answer sooner and the room still reads well. */
export const smallImage = (bytes, trim = false) =>
  new Promise((ok, no) => {
    const child = execFile(
      'magick',
      ['-limit', 'thread', '2', 'jpeg:-', ...(trim ? ['-fuzz', '10%', '-trim', '+repage'] : []), '-resize', '1200x1200>', '-strip', '-quality', '84', 'jpeg:-'],
      { encoding: 'buffer', timeout: 20000, maxBuffer: 10 * MB },
      (error, out) => (error || !out.length ? no(new Error('Could not read this picture.')) : ok(out)),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(bytes);
  });

export const MOST = 12;
const AT_ONCE = 3;

async function upload(req, people, owner) {
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('multipart/form-data;')) reject('Send photos with the room form.');
  if (Number(req.headers['content-length']) > 36 * MB) reject('Send under 36 MB at once.');
  const chunks = [];
  let size = 0;
  for await (const data of req) {
    if ((size += data.length) > 36 * MB) reject('Send under 36 MB at once.');
    chunks.push(data);
  }
  const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': type } })
    .formData()
    .catch(() => reject('Could not read the form.'));
  const text = (key, max = 600) => {
    const v = form.get(key) ?? '';
    if (typeof v !== 'string' || v.length > max) reject('Please shorten the notes.');
    return v.trim().replace(/[\u2013\u2014]/g, '-');
  };
  // The site has already checked its own people, who may be newer than the list on this Mac.
  const person = owner ? { id: owner, rooms: [], ...people.find((p) => p.id === owner) } : people.find((p) => p.id === text('person'));
  if (owner && text('person') !== owner) reject('Check the person and room.');
  const room = text('room');
  const slot = person?.rooms.find((r) => room && r.id === room);
  const name = slot?.name || text('name', 50);
  const count = Number(text('count'));
  if (!person || (room && !slot) || !name || ![1, 2].includes(count)) reject('Check the person, room and number of seats.');
  const photos = form.getAll('photo');
  const gearPhotos = form.getAll('gearPhoto'),
    looks = form.getAll('lookPhoto');
  const files = [...photos, ...gearPhotos, ...looks];
  if (!photos.length || files.length > MOST || looks.length > 2) reject('Send 1 to ' + MOST + ' pictures, including the room.');
  for (const [field, value] of form) {
    if (
      !['person', 'room', 'name', 'count', 'inspiration', 'gear', 'photo', 'gearPhoto', 'lookPhoto'].includes(field) ||
      (typeof value !== 'string' && !files.includes(value))
    )
      reject('Unexpected form field.');
  }
  for (const f of files) if (typeof f === 'string' || !f.type || f.size > 10 * MB) reject('Each photo must be under 10 MB.');
  const images = await Promise.all(files.map(async (f) => cleanImage(Buffer.from(await f.arrayBuffer()), f.type)));
  return {
    images,
    job: {
      person: person.id,
      room,
      name,
      count,
      gear: text('gear'),
      inspiration: text('inspiration'),
      roomPhotos: photos.length,
      total: files.length - looks.length,
      looks: looks.length,
    },
  };
}

// A few rooms at a time, so one person does not wait for another. An interrupted generation must never appear as a finished room.
export async function jobsAt(root, dir, worker) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const people = await readJSON(join(root, 'people.json'));
  const jobs = new Map();
  const line = [];
  let running = 0;
  const next = () => {
    while (running < AT_ONCE && line.length) {
      running++;
      void line.shift()().finally(() => {
        running--;
        next();
      });
    }
  };
  let uploading = false;
  async function save(id, phase, message) {
    const row = { ...jobs.get(id), phase, message };
    const file = join(dir, id, 'status.json');
    await writeFile(file + '.tmp', JSON.stringify(row));
    await rename(file + '.tmp', file);
    jobs.set(id, { ...jobs.get(id), phase, message }); // a new plan may have come in while this was saved
  }
  for (const id of await readdir(dir)) {
    if (!/^job-[a-f0-9-]{36}$/.test(id)) continue;
    const row = await readJSON(join(dir, id, 'status.json')).catch(() => null);
    if (!row) continue;
    jobs.set(id, row);
    if (!['ready', 'failed'].includes(row.phase)) await save(id, 'failed', 'The Mac stopped. Please send again.');
  }
  return {
    phaseOf: (id) => jobs.get(id)?.phase,
    /** Make way for another try. The stopped attempt is kept beside it, never deleted. */
    async setAside(id) {
      if (!jobs.has(id)) return;
      await rename(join(dir, id), join(dir, 'stopped-' + Date.now() + '-' + id));
      jobs.delete(id);
    },
    file(path) {
      const m = /^projects\/(job-[a-f0-9-]{36})\/(project\.json|look\.jpg|(?:photo|preview|shot)-\d{1,2}\.jpg)$/.exec(path);
      return m && (jobs.get(m[1])?.phase === 'ready' || jobs.get(m[1])?.plan) ? join(dir, m[1], m[2]) : null;
    },
    async api(req, path, id = 'job-' + randomUUID(), owner = undefined) {
      if (req.method === 'GET') {
        const row = jobs.get(path.slice(5));
        if (path === 'jobs') return [...jobs.values()].sort((a, b) => b.created - a.created);
        if (!row) reject('Room not found.');
        return row;
      }
      if (req.method === 'DELETE') {
        const gone = path.slice(5);
        if (!['ready', 'failed'].includes(jobs.get(gone)?.phase)) reject('This room is still being made.');
        await this.setAside(gone);
        return {};
      }
      if (req.method !== 'POST' || path !== 'jobs' || req.headers['x-set-builder'] !== 'room') reject('Use the room form.');
      if (!owner && (uploading || [...jobs.values()].filter((j) => j.phase === 'queued').length >= 4)) reject('The Mac is busy. Try again soon.');
      uploading = true;
      try {
        const { images, job } = await upload(req, people, owner);
        const folder = join(dir, id);
        await mkdir(folder, { mode: 0o700 });
        await writeFile(join(folder, 'input.json'), JSON.stringify(job));
        for (const [i, bytes] of images.entries())
          await writeFile(join(folder, i < job.total ? 'photo-' + (i + 1) + '.jpg' : 'look-' + (i - job.total + 1) + '.jpg'), bytes);
        jobs.set(id, { id, person: job.person, room: job.room, name: job.name, created: Date.now() });
        const report = (phase, message) => save(id, phase, message);
        await report('queued', 'Waiting for the Mac');
        // The plan can be opened as soon as it is here. "plan" counts how often it has changed since.
        // One at a time and always the latest state, so an older plan never lands on a newer one.
        let writing = Promise.resolve();
        const publish = (project) => (writing = writing.catch(() => {}).then(() => write(project)));
        const write = async (project) => {
          if (project?.id !== id || project.sets?.length !== 3 || problemsIn(project).length) throw new Error('The worker did not finish three valid plans.');
          const file = join(folder, 'project.json');
          const part = file + '.' + randomUUID();
          await writeFile(part, JSON.stringify(project));
          await rename(part, file);
          jobs.set(id, { ...jobs.get(id), plan: (jobs.get(id).plan ?? 0) + 1 });
        };
        line.push(async () => {
            try {
              if (!worker) throw new Error('The room worker is missing.');
              await report('looking', 'Looking at your photos');
              const project = await worker({ folder, id, job, report, publish });
              for (const [i, set] of (project?.sets ?? []).entries()) {
                delete set.pending;
                const file = 'preview-' + (i + 1) + '.jpg';
                if (set.preview !== file || !(await stat(join(folder, file)).catch(() => null))?.size) {
                  delete set.preview;
                  set.previewNote = noPicture;
                }
              }
              await publish(project);
              await report('ready', 'Your sets are ready');
            } catch (e) {
              console.error(new Date().toISOString(), id, 'failed:', e.message);
              await report('failed', e.message?.slice(0, 160) || 'The worker stopped. Please try again.').catch(() => {
                jobs.set(id, { ...jobs.get(id), phase: 'failed', message: 'Could not save this room.' });
              });
            }
        });
        next();
        return jobs.get(id);
      } finally {
        uploading = false;
      }
    },
  };
}
