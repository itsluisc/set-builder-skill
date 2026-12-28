// Opens Build Mode on your iPhone. The phone must be on the same Wi-Fi as this Mac, or on your Tailscale.
// Nothing goes on the public internet. Stop it with Control C.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import qr from 'qrcode-terminal';
import { buildRoom } from './worker.mjs';
import { serve } from './server.mjs';

// Better to hear it now than after someone sent their room.
const missing = [
  ['codex', 'npm install -g @openai/codex, then: codex login'],
  ['subpowers', 'https://github.com/itsluisc/subpowers'],
  ['magick', 'brew install imagemagick'],
  ['yt-dlp', 'brew install yt-dlp'],
].filter(([name]) => spawnSync('/usr/bin/which', [name]).status);
if (missing.length) {
  console.error('\nInstall this first:\n' + missing.map(([name, how]) => `  ${name}: ${how}`).join('\n') + '\n');
  process.exit(1);
}

const app = fileURLToPath(new URL('..', import.meta.url));
const keyFile = `${app}.phone-key`;
// The key stays the same between runs, so saved progress and Home Screen icons keep working.
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(5).toString('hex'), { mode: 0o600 });
const key = readFileSync(keyFile, 'utf8').trim();
const port = Number(process.env.PORT ?? 4180);

try {
  await serve({ root: `${app}dist`, jobsDir: `${app}.jobs`, worker: buildRoom, key, port, host: '0.0.0.0' });
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Already running on port ${port}. Close the other window, or run: PORT=4181 npm run phone` : e.message);
  process.exit(1);
}

const all = Object.values(networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal).map((n) => n.address);
const isTailscale = (a) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a);
const wifi = all.find((a) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a));
const tail = all.find(isTailscale);
const link = (a) => `http://${a}:${port}/${key}/`;
const main = wifi ?? tail;
if (!main) {
  console.error('This Mac is not on Wi-Fi, so the phone cannot reach it.');
  process.exit(1);
}
console.log('\nPoint your iPhone camera at this:\n');
qr.generate(link(main), { small: true });
console.log(`\nSame Wi-Fi:  ${wifi ? link(wifi) : 'not connected'}`);
if (tail) console.log(`Tailscale:   ${link(tail)}`);
console.log('\nLeave this window open while you build. Control C stops it.\n');
