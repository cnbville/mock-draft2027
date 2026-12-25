import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, restore, same, nameFor } from '../app/js/searches.js';
import { store } from '../app/js/store.js';

const col = k => [k, k, k, 0];
const groups = { rec: { label: 'Receiving', cols: ['grade', 'tgt', 'yds', 'slot_pct'].map(col), game: ['grade', 'tgt', 'yds'] }, st: { label: 'Special teams', cols: ['grade'].map(col), game: [] } };
const at = (...years) => ({ meta: { groups, seasons: years.flatMap(season => [{ lg: 'fbs', season }, { lg: 'nfl', season: season - 1 }]) } });
const T = at(2026, 2025), later = at(2027, 2026, 2025);
const stats = o => ({ q: 'left over', group: 'rec', slist: 'class', lgs: 'fbs', years: '2026', snth: '3', spos: 'WR', sschool: '', sconf: '', sdrafted: '', week: '4', unit: 'diff', conds: [{ key: 'tgt', op: 'min', value: '40', per: false, when: 'both' }, { key: 'yds', op: 'max', value: '' }], sort: 'grade', dir: -1, other: { conds: [] },
  view: '', cx: '', cy: '', cmark: 'class', ...o });

test('saved search: the filters come back as they were, and nothing else is kept', () => {
  const kept = snapshot(T, 'stats', stats());
  assert.deepEqual([kept.q, kept.other, kept.week, kept.conds], [undefined, undefined, '', [{ key: 'tgt', op: 'min', value: '40', when: 'both' }]], 'an empty stat filter and the week of single games are no part of it');
  const back = restore(T, 'stats', JSON.parse(JSON.stringify(kept)));
  assert.deepEqual([back.group, back.slist, back.years, back.unit, back.sort, back.dir, back.snth, back.spos], ['rec', 'class', '2026', 'diff', 'grade', -1, '3', 'WR']);
  const names = { q: 'smith', list: 'mine', pos: 'WR', level: 'college', season: '2025', nth: '', school: 'ohio state', conf: '', drafted: 'r1', order: 'grade', group: 'rec' };
  assert.deepEqual(restore(T, 'names', snapshot(T, 'names', names)), (({ group, ...rest }) => rest)(names));
});

test('saved search: the newest season stays the newest, an older one stays that year', () => {
  assert.equal(restore(later, 'stats', snapshot(T, 'stats', stats())).years, '2027');
  assert.equal(restore(later, 'stats', snapshot(T, 'stats', stats({ years: '2025' }))).years, '2025');
  assert.equal(restore(later, 'stats', snapshot(T, 'stats', stats({ years: 'all' }))).years, 'all');
  assert.equal(restore(later, 'stats', snapshot(T, 'stats', stats({ lgs: 'nfl', years: '2025' }))).years, '2026', 'the newest NFL season has its own year');
  assert.equal(restore(later, 'names', snapshot(T, 'names', { q: '', season: '2026' })).season, '2027');
  assert.equal(restore(later, 'names', snapshot(T, 'names', { q: '', season: '' })).season, '');
});

test('saved search: what the files or this version do not know is left out', () => {
  const kept = snapshot(T, 'stats', stats());
  assert.equal(restore(T, 'stats', { ...kept, group: 'gone' }), null);
  assert.equal(restore(T, 'stats', { ...kept, lgs: 'xfl' }), null);
  assert.equal(restore(T, 'stats', { ...kept, unit: 'game', sort: 'slot_pct' }), null, 'single games have no such column');
  for (const conds of ['x', {}]) assert.deepEqual(restore(T, 'stats', { ...kept, conds }).conds, []);
  assert.deepEqual(restore(T, 'stats', { ...kept, conds: [{ key: 'gone', op: 'min', value: 1 }, { key: 'yds', op: 'eq', value: 1 }, null, { key: 'yds', op: 'max', value: '9' }] }).conds, [{ key: 'yds', op: 'max', value: '9' }]);
  assert.equal(restore(T, 'names', { q: 7, order: null, more: 1 }).order, 'board');
});

test('saved search: marked while its filters are on screen', () => {
  const kept = snapshot(T, 'stats', stats());
  assert.ok(same(T, 'stats', stats({ week: '9', conds: [{ key: 'tgt', op: 'min', value: '40', per: false, when: 'both' }] }), kept));
  for (const change of [{ dir: 1 }, { years: '2025' }, { spos: 'TE' }, { conds: [] }, { unit: 'all' }]) assert.ok(!same(T, 'stats', stats(change), kept), JSON.stringify(change));
  assert.ok(!same(T, 'stats', stats({ group: 'gone' }), { ...kept, group: 'gone' }));
});

test('saved search: a chart comes back as one, and its filters are the same as in the table', () => {
  const kept = snapshot(T, 'stats', stats({ view: 'chart', cx: 'tgt', cy: 'slot_pct', cmark: 'mine' }));
  assert.deepEqual((({ view, cx, cy, cmark }) => [view, cx, cy, cmark])(restore(T, 'stats', kept)), ['chart', 'tgt', 'slot_pct', 'mine']);
  assert.ok(same(T, 'stats', stats(), kept));
  assert.ok(!same(T, 'stats', stats(), kept, true) && same(T, 'stats', stats({ view: 'chart', cx: 'tgt', cy: 'slot_pct', cmark: 'mine' }), kept, true), 'a second search with the same filters, as a chart');
  assert.ok(!same(T, 'stats', stats({ spos: 'TE' }), kept));
  assert.equal(restore(T, 'stats', { ...kept, unit: 'game' }).cy, '', 'single games have no such stat');
  const { view, cx, cy, cmark, ...older } = kept;
  assert.deepEqual((r => [r.view, r.cx, r.cmark])(restore(T, 'stats', older)), ['', '', 'class']);
});

test('saved search: a name out of the filters', () => {
  assert.equal(nameFor([['Stats', 'Receiving'], ['Numbers', 'per game'], ['Season', '2026'], ['Position', 'WR'], ['Stat filters', 'Targets at least 40'], ['Sorted by', 'x']]), 'Receiving, 2026, WR, Targets at least 40');
  assert.equal(nameFor([['Order', 'x']]), 'My search');
  assert.ok(nameFor([['Stats', 'Receiving'], ['Stat filters', Array(9).fill('Targets at least 40').join('; ')]]).length <= 60);
});

test('saved searches are part of the exported board, and a damaged one is left out', () => {
  store.reset();
  const one = { tab: 'stats', name: 'Breakouts', with: snapshot(T, 'stats', stats()) };
  store.setSearches([one]);
  const file = JSON.parse(store.exportJSON());
  store.reset();
  assert.deepEqual(store.get().searches, []);
  store.importJSON(JSON.stringify({ ...file, searches: [...file.searches, { name: 'No filters' }, 5, null] }));
  assert.deepEqual(store.get().searches, [one]);
  store.reset();
});
