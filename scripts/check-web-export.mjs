import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

// Expo copies every file from public. Keep source backups out of the web bundle.
const files = await readdir('dist', { recursive: true });
assert.deepEqual(files.filter(file => file.includes('.before-')), []);

const html = await readFile('dist/index.html', 'utf8');
for (const attribute of ['name="viewport"', 'name="theme-color"', 'name="apple-mobile-web-app-title"', 'rel="manifest"', 'rel="apple-touch-icon"']) {
  assert.equal(html.split(attribute).length - 1, 1, `Expected a single ${attribute} tag`);
}
const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'));
assert.equal(manifest.display, 'standalone');
for (const icon of manifest.icons) {
  await access(join('dist', icon.src.split('?')[0]));
}
await access('dist/apple-touch-icon.png');
