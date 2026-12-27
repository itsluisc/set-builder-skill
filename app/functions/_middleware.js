import { added, addPerson, roomFile, rooms, worker } from '../online/rooms.js';

// The online copy is private: it holds photos of people's homes. Every request needs the key, pictures included.
// The owner's link is /k/<key>. It sets a cookie, drops the key from the address and opens everything.
// A shared page carries ?g=<person>.<token>. It opens that person's rooms and nothing else.
const PRIVATE = {
  'Cache-Control': 'private, no-cache',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
async function same(a, b) {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
async function guestToken(key, person) {
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', secret, new TextEncoder().encode('guest:' + person));
  return person + '.' + hex(new Uint8Array(mac)).slice(0, 32);
}
async function guestOf(key, token) {
  const person = /^([a-z0-9-]{1,40})\.[a-f0-9]{32}$/.exec(token ?? '')?.[1];
  return person && (await same(token, await guestToken(key, person))) ? person : null;
}
const cookieOf = (request, name) => new RegExp('(?:^|;\\s*)' + name + '=([^;]*)').exec(request.headers.get('Cookie') ?? '')?.[1];
const setCookie = (name, value) => `${name}=${value}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`;
const json = (data, status = 200) => Response.json(data, { status, headers: { ...PRIVATE, 'Cache-Control': 'private, no-store' } });

function locked(status = 401) {
  const page =
    '<!doctype html><meta name="viewport" content="width=device-width"><title>Private</title>' +
    '<body style="font:18px system-ui;padding:3rem 1.5rem"><h1>This app is private</h1><p>Ask the owner to share the page with you again.</p>';
  return new Response(page, { status, headers: { ...PRIVATE, 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function onRequest({ request, env, next }) {
  const key = env.APP_KEY;
  if (!key || key.length < 24) return locked(503); // no key set: stay shut
  const url = new URL(request.url);
  if (url.pathname.startsWith('/worker/')) {
    const sent = request.headers.get('Authorization') ?? '';
    if (!env.ROOMS || !env.WORKER_KEY || env.WORKER_KEY.length < 24 || !(await same(sent, 'Bearer ' + env.WORKER_KEY))) return locked();
    return worker(request, url, env.ROOMS);
  }
  const link = /^\/k\/([^/]+)\/?$/.exec(url.pathname);
  if (link) {
    if (!(await same(link[1], key))) return locked();
    return new Response(null, {
      status: 302,
      headers: {
        ...PRIVATE,
        Location: '/' + url.search,
        'Set-Cookie': setCookie('sb_key', key),
      },
    });
  }
  const own = cookieOf(request, 'sb_key');
  const owner = !!own && (await same(own, key));
  const linked = owner ? null : await guestOf(key, url.searchParams.get('g'));
  const guest = owner ? null : (linked ?? (await guestOf(key, cookieOf(request, 'sb_guest'))));
  if (!owner && !guest) return locked();

  const readAsset = async (name) => (await env.ASSETS.fetch(new URL('/' + name, url))).json();
  // The people the app came with, then anyone added from the phone.
  const everyone = async () => {
    const [came, later] = await Promise.all([readAsset('people.json'), added(env.ROOMS)]);
    return [...came, ...later.filter((p) => !came.some((c) => c.id === p.id))];
  };
  if (url.pathname === '/people' && request.method === 'POST')
    return owner ? addPerson(request, env.ROOMS, await everyone()) : json({ error: 'Not found' }, 404);
  if (url.pathname === '/share') {
    const person = url.searchParams.get('person') ?? '';
    if (!(await everyone()).some((p) => p.id === person) || (guest && guest !== person)) return json({ error: 'Not found' }, 404);
    return json({ g: await guestToken(key, person) });
  }
  if (url.pathname === '/jobs' || url.pathname.startsWith('/jobs/')) return rooms(request, url, env.ROOMS, guest);
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: PRIVATE });

  if (url.pathname.startsWith('/projects/job-')) {
    const res = await roomFile(url, env.ROOMS, guest);
    for (const [name, value] of Object.entries(PRIVATE)) res.headers.set(name, value);
    return res;
  }
  if (guest) {
    const people = (await everyone()).filter((p) => p.id === guest);
    const projects = people.flatMap((p) => p.rooms.map((r) => r.project)).filter(Boolean);
    if (url.pathname === '/people.json') return json(people);
    if (url.pathname === '/looks.json') {
      const { best, looks } = await readAsset('looks.json');
      return json({
        best: Object.fromEntries(Object.entries(best).filter(([id]) => projects.includes(id))),
        looks: looks.filter((l) => projects.includes(l.project)),
      });
    }
    // Only what is listed here. Other homes are not.
    const project = /^\/projects\/([^/]+)\//.exec(decodeURIComponent(url.pathname))?.[1];
    const page = ['/', '/index.html', '/icon.png'].includes(url.pathname) || /^\/(assets|fonts)\/[^/]+$/.test(url.pathname);
    if (!page && !projects.includes(project)) return new Response(null, { status: 404, headers: PRIVATE });
  }

  if (url.pathname === '/people.json') return json(await everyone());

  const found = await next();
  const res = new Response(found.body, found);
  if (linked) res.headers.append('Set-Cookie', setCookie('sb_guest', await guestToken(key, linked)));
  for (const [name, value] of Object.entries(PRIVATE)) res.headers.set(name, value);
  // Safari only plays sound from a server that answers byte ranges.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '');
  if (res.status !== 200 || !url.pathname.endsWith('.mp3') || !range || (!range[1] && !range[2])) return res;
  const all = await res.arrayBuffer();
  const size = all.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...PRIVATE, 'Content-Range': `bytes */${size}` } });
  res.headers.set('Accept-Ranges', 'bytes');
  res.headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  res.headers.delete('Content-Length');
  return new Response(all.slice(start, end + 1), { status: 206, headers: res.headers });
}
