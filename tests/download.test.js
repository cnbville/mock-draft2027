import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const at = f => new URL(`../${f}`, import.meta.url);

test('the download is whole: every Player Tracker takes what stands here (mac/update.swift)', { skip: !existsSync(at('download/version.json')) }, () => {
  const { version, sha256, ...more } = JSON.parse(readFileSync(at('download/version.json'), 'utf8')), name = `Player-Tracker-${version}.dmg`;
  assert.match(version, /^\d+(\.\d+)+$/);
  assert.deepEqual(more, {});
  assert.deepEqual(readdirSync(at('download')).sort(), [name, 'version.json']);
  assert.equal(createHash('sha256').update(readFileSync(at(`download/${name}`))).digest('hex'), sha256);
  for (const f of ['README.md', 'docs/player-tracker-app.md']) assert.deepEqual([...readFileSync(at(f), 'utf8').matchAll(/download\/(Player-Tracker-[\d.]+dmg)/g)].map(m => m[1]), [name], f);
  // It is not newer than the code here
  const here = readFileSync(at('mac/Info.plist'), 'utf8').match(/CFBundleShortVersionString<\/key><string>([\d.]+)</)[1];
  assert.ok(version.localeCompare(here, 'en', { numeric: true }) <= 0, `${version} is out, the code says ${here}`);
});
