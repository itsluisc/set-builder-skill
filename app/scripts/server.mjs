import { createReadStream, statSync } from 'node:fs';
import { jobsAt } from './jobs.mjs';
import { isPortrait } from './portraits.ts';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
};

/** Serves the built app under /key/ only. Safari needs byte ranges to play sound, so those are supported. */
export async function serve({ root, key, port, host, jobsDir, worker }) {
  const jobs = jobsDir ? await jobsAt(root, jobsDir, worker) : null;
  const server = createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return res.writeHead(400).end('Bad address'); // a garbled address must not stop the server
    }
    if (path === `/${key}`) return res.writeHead(302, { Location: `/${key}/` }).end();
    const inside = path.startsWith(`/${key}/`) ? normalize(path.slice(key.length + 2) || 'index.html') : null;
    if (!inside || inside.startsWith('..') || inside.includes('\0')) return res.writeHead(404).end();
    if (jobs && (inside === 'jobs' || inside.startsWith('jobs/'))) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json');
      try {
        const result = await jobs.api(req, inside);
        return res.writeHead(req.method === 'POST' ? 202 : 200).end(JSON.stringify(result));
      } catch (e) {
        const error = e.status ? e.message : 'Could not save photos. Check disk space and ImageMagick on the Mac.';
        return res.writeHead(e.status ?? 500).end(JSON.stringify({ error }));
      }
    }
    if (inside === 'people' && req.method === 'POST')
      return res.writeHead(501, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'New people can only be added in the online app.' }));
    if (!['HEAD', 'GET'].includes(req.method)) return res.writeHead(405).end();
    const file = inside.startsWith('projects/job-') ? jobs?.file(inside) : join(root, inside);
    if (!file || isPortrait(file)) return res.writeHead(404).end('Not found');
    const info = statSync(file, { throwIfNoEntry: false });
    if (!info?.isFile()) return res.writeHead(404).end('Not found');
    const size = info.size;
    const head = {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
    };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (!range || (!range[1] && !range[2])) {
      res.writeHead(200, { ...head, 'Content-Length': size });
      return req.method === 'HEAD' ? res.end() : createReadStream(file).pipe(res);
    }
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return req.method === 'HEAD' ? res.end() : createReadStream(file, { start, end }).pipe(res);
  });
  return new Promise((ok, no) => server.once('error', no).listen(port, host, () => ok(server)));
}
