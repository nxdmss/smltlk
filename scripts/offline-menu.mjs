import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Package an existing Metro web export as one locally viewable file.
const page = readFileSync('dist/index.html', 'utf8');
const script = page.match(/<script src="(\/_expo\/static\/js\/web\/[^"]+\.js)" defer><\/script>/);
assert.ok(script, 'Run npm run web:export first');
let bundle = readFileSync(join('dist', script[1]), 'utf8');
const formats = { jpg: 'image/jpeg', ttf: 'font/ttf' };
for (const file of readdirSync('dist/assets', { recursive: true })) {
  const mime = formats[file.split('.').at(-1)];
  if (!mime) continue;
  const url = '/assets/' + file.replaceAll('\\', '/');
  const bytes = readFileSync(join('dist/assets', file));
  assert.ok(bundle.includes(url), 'Missing asset in export: ' + file);
  bundle = bundle.replaceAll(url, 'data:' + mime + ';base64,' + bytes.toString('base64'));
}
const html = page.replace(/<link [^>]+>/g, '')
  .replace(script[0], () => '<script>' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>');
writeFileSync('dist/Small-Talk-Coffee.html', html);
