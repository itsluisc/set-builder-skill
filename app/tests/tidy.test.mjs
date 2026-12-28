import { mkdir, mkdtemp, readdir, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { tidy } from '../scripts/online.mjs';

it('clears the old leftovers of the app’s own Codex, and nothing it still needs', async () => {
  const home = await mkdtemp(join(tmpdir(), 'lean-'));
  for (const f of ['generated_images/a/1.png', 'sessions/2026/12/old.jsonl', 'sessions/2026/12/new.jsonl', 'auth.json', 'thread_history_1.sqlite']) {
    await mkdir(join(home, f, '..'), { recursive: true });
    await writeFile(join(home, f), 'x');
  }
  const long = new Date(Date.now() - 2 * 3600_000);
  for (const f of ['generated_images/a/1.png', 'sessions/2026/12/old.jsonl', 'auth.json']) await utimes(join(home, f), long, long);
  await tidy(home);
  const left = (await readdir(home, { recursive: true })).filter((f) => /\.\w+$/.test(f)).sort();
  expect(left).toEqual(['auth.json', 'sessions/2026/12/new.jsonl', 'thread_history_1.sqlite']);
});
