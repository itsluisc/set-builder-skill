// Puts a finished room from this Mac back online, for example after it was deleted by mistake.
// node scripts/keep.mjs <job folder> <person id> "<room name>"   (reads WORKER_KEY and SITE from the environment)
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function keep({ site, key, folder, person, name, id = basename(folder), created, send = fetch }) {
  const call = async (path, body) => {
    const res = await send(site + '/worker/' + path, { method: 'PUT', body, headers: { Authorization: 'Bearer ' + key } });
    if (!res.ok) throw new Error(path + ' ' + res.status);
  };
  const project = JSON.parse(await readFile(join(folder, 'project.json'), 'utf8'));
  await call('keep/' + id, JSON.stringify({ person, name, created }));
  const files = (await readdir(folder)).filter((f) => /^(look|(photo|preview|shot)-\d{1,2})\.jpg$/.test(f));
  for (const file of files) await call('out/' + id + '/' + file, await readFile(join(folder, file)));
  await call('out/' + id + '/project.json', JSON.stringify({ ...project, id }));
  return files.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, person, name] = process.argv.slice(2);
  const { created } = JSON.parse(await readFile(join(folder, 'status.json'), 'utf8'));
  console.log(await keep({ site: process.env.SITE, key: process.env.WORKER_KEY, folder, person, name, created }), 'pictures back online');
}
