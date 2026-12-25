import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

// The screens need a browser to run, so the other tests never load them. This catches a file that doesn't even parse.
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []));
test('every file of the app parses', () => {
  const root = new URL('../app/js', import.meta.url).pathname;
  for (const f of files(root)) {
    const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(f, 'utf8') });
    assert.equal(r.status, 0, `${f}\n${r.stderr}`);
  }
});
