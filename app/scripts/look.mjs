// Finds what a wanted look really looks like. "A cooking show" becomes a few frames from public videos.
// No key and no download: YouTube keeps three stills of every video. Only the words of the look are sent, nothing about the room.
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { smallImage } from './jobs.mjs';

const ask = (args) =>
  new Promise((ok) =>
    execFile('yt-dlp', ['--no-warnings', '--flat-playlist', '--skip-download', '--print', '%(id)s\t%(title)s', ...args], { timeout: 9000 }, (_error, out) =>
      ok(
        String(out)
          .split('\n')
          .map((l) => l.split('\t'))
          .filter(([id]) => /^[\w-]{11}$/.test(id)),
      ),
    ),
  );
const videoIn = (text) => /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/.exec(text)?.[1];

/** A look that starts with these words comes from a library of your own, not from a search. */
export const OURS = /^From our library\b/;

export async function findLook(text, folder) {
  try {
    const id = videoIn(text);
    // Any other link cannot be searched for. The plan still reads the words around it.
    const plain = text.replace(/https?:\/\/\S+/g, ' ').replace(/[^\p{L}\p{N}' &-]/gu, ' ').replace(/^[\s-]+/, '').trim().slice(0, 80);
    // A long text is a description, or a look from your own library. Neither belongs in a public search.
    if (!id && (!plain || text.length > 90 || OURS.test(text))) return [];
    const videos = id ? [[id, 'The video you sent']] : await ask(['ytsearch6:' + plain]);
    const wanted = id ? ['hq1', 'hq2', 'hq3'].map((n) => [id, n, videos[0][1]]) : videos.slice(0, 6).map(([v, title]) => [v, 'hq2', title]);
    const frames = await Promise.all(
      wanted.map(async ([v, name, title], i) => {
        try {
          const res = await fetch('https://i.ytimg.com/vi/' + v + '/' + name + '.jpg', { signal: AbortSignal.timeout(5000) });
          if (!res.ok) return;
          const path = join(folder, 'frame-' + (i + 1) + '.jpg');
          await writeFile(path, await smallImage(Buffer.from(await res.arrayBuffer()), true));
          return { path, title: String(title ?? ''), url: 'https://youtu.be/' + v };
        } catch {
          /* One missing still is fine. */
        }
      }),
    );
    return frames.filter(Boolean);
  } catch {
    return []; // The room matters more than the look.
  }
}
