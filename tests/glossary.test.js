import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRACKER, TERMS, find, clean } from '../app/js/ui/glossary.js';
import { TUNING } from '../app/js/draft.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// The tracker's columns as tracker/history.py lists them: 'group.column' -> full name
function columns() {
  const out = new Map();
  let group = null;
  for (const line of read('tracker/history.py').split('GROUPS = {')[1].split('\n}')[0].split('\n')) {
    group = line.match(/^ {4}'(\w+)': dict\(/)?.[1] ?? group;
    const col = line.match(/^ {8}\('(\w+)', '[^']*', '([^']*)', \d, '\w+'\)/);
    if (col) out.set(`${group}.${col[1]}`, col[2]);
  }
  return out;
}

test('glossary: every tracker column is explained, and nothing is left over', () => {
  const cols = columns();
  assert.ok(cols.size > 150, `read ${cols.size} columns`);
  assert.deepEqual([...cols.keys()].filter(k => !TRACKER[k]), []);
  assert.deepEqual(Object.keys(TRACKER).filter(k => !cols.has(k)), []);
});
test('glossary: an explanation says more than the name', () => {
  for (const [k, name] of columns()) assert.ok(TRACKER[k].toLowerCase().replace(/\.$/, '') !== name.toLowerCase() && TRACKER[k].length > 12, k);
  for (const [k, e] of Object.entries(TERMS)) assert.ok(e?.title && e.text.length > 12, k);
});
test('glossary: every trait a prospect can have is explained', () => {
  const traits = Object.values(JSON.parse(read('app/data/meta.json')).traits).flat();
  assert.deepEqual(traits.filter(t => !find(t)), []);
});
test('about page: every setting of the draft AI has a plain name', () => {
  const flat = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${pre}${k}.`) : [pre + k]));
  const names = [...read('app/js/views/about.js').split('const PLAIN = {')[1].split('\n};')[0].matchAll(/^ {2}'?([\w.]+)'?: '/gm)].map(m => m[1]);
  assert.deepEqual(names.sort(), flat(TUNING).sort());
});
test('glossary: labels are found with their dates, heights and ranges attached', () => {
  assert.equal(clean('Record as of Dec 20'), 'record');
  assert.equal(find('Height 6-3').title, 'Height');
  assert.equal(find('Slot range (10-90%)').title, 'Likely range');
  assert.equal(find('Drafted or not: ranking quality (AUC)').title, 'AUC');
  assert.equal(find('pass.btt', 'Big-time throws').title, 'Big-time throws');
  assert.equal(find('constructor'), null);
  assert.equal(find('no such stat'), null);
});
