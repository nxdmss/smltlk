import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Package an existing Metro web export as one locally viewable file.
const page = readFileSync('dist/index.html', 'utf8');
const script = page.match(/<script src="(\/_expo\/static\/js\/web\/[^"]+\.js)" defer><\/script>/);
assert.ok(script, 'Run npm run web:export first');
let bundle = readFileSync(join('dist', script[1]), 'utf8');
const formats = { jpg: 'image/jpeg', webp: 'image/webp', ttf: 'font/ttf' };
for (const file of readdirSync('dist/assets', { recursive: true })) {
  const mime = formats[file.split('.').at(-1)];
  if (!mime) continue;
  const url = '/assets/' + file.replaceAll('\\', '/');
  const bytes = readFileSync(join('dist/assets', file));
  assert.ok(bundle.includes(url), 'Missing asset in export: ' + file);
  bundle = bundle.replaceAll(url, 'data:' + mime + ';base64,' + bytes.toString('base64'));
}
assert.ok(!bundle.includes('/assets/menu/'), 'Menu images must be embedded in the offline export');
let html = page.replace(/<link [^>]+>/g, '')
  .replace(script[0], () => '<script>' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>');
if (process.argv.includes('--buy')) {
  // The protected server delivers a self-contained menu only on an authorized GET.
  // Keep the install metadata visible on both sides of the sign-in screen.
  html = html.replace(/<title>[^<]+<\/title>/, '<title>Small Talk Buy</title>')
    .replace(/<meta name="apple-mobile-web-app-title"[^>]+>/, '<meta name="apple-mobile-web-app-title" content="Small Talk Buy">')
    .replace('</head>', `  <link rel="manifest" href="/buy/manifest.webmanifest">
    <link rel="apple-touch-icon" href="/buy/icon-192.png">
    <link rel="icon" href="/buy/icon-192.png">
    <script defer src="/buy/boot.js"></script>
  </head>`);
  assert.ok(bundle.includes('/api/buy-logout'), 'Rebuild the Buy web export first');
  writeFileSync('dist/Small-Talk-Buy.html', html.replace(/ +$/gm, ''));
} else {
  writeFileSync('dist/Small-Talk-Coffee.html', html);
}
