import { realpathSync } from 'node:fs';

// A deny glob alone misses an innocent-looking symlink to a private photo.
export function isPortrait(path: string) {
  const privateDir = /(^|[/\\])\.people([/\\]|$)/i;
  if (privateDir.test(path)) return true;
  try {
    return privateDir.test(realpathSync.native(path));
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}
