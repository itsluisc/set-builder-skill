import react from '@vitejs/plugin-react';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { isPortrait } from './scripts/portraits.ts';

// Relative paths let the phone server put the app behind a private key in the address.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'private-portraits',
      configureServer({ config, middlewares }) {
        middlewares.use((req, res, next) => {
          try {
            const path = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
            const file = path.startsWith('/@fs/') ? path.slice(4) : join(config.root, path);
            if (isPortrait(file) || (config.publicDir && isPortrait(join(config.publicDir, path)))) return res.writeHead(404).end();
          } catch {
            return res.writeHead(400).end();
          }
          next();
        });
      },
    },
  ],
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.jobs/**', '**/.people/**', '**/.phone-key', '**/shots/**'] } },
});
