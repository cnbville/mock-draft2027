import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The Mac apps show the page in the web engine of the Mac they run on. On macOS 15.2 (Safari 18.2) a blur behind a button
// (backdrop-filter) was painted solid white, with white text on it (WebKit bug 282581). GitHub's Macs have a newer engine
// and never show it, so no screenshot there can prove it gone. So the app has no blur behind anything.
test('no blur behind anything: an older Mac paints it white', () => {
  const root = new URL('../app', import.meta.url).pathname;
  const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (e.name === 'data' ? [] : files(`${dir}/${e.name}`)) : /\.(css|js|html)$/.test(e.name) ? [`${dir}/${e.name}`] : []);
  const found = files(root).filter(f => /backdrop-?filter|backdropFilter/i.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(found, []);
});
