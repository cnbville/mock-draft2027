import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEWS, news } from '../app/js/news.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const D = { prospects: JSON.parse(read('app/data/prospects.json')), teams: JSON.parse(read('app/data/teams.json')) };
const routes = new Set([...read('app/js/main.js').split('const ROUTES = {')[1].split('\n};')[0].matchAll(/^ {2}(\w+): \{ mod/gm)].map(m => m[1]).concat('player'));
const best = [...D.prospects].sort((a, b) => a.board_rank - b.board_rank)[1];       // the best one is not in the tracker here
const T = { links: { [best.id]: 77 }, index: [], meta: { teams: { ncaa: { 5: { name: best.school } }, nfl: {} }, seasons: [] } };
const all = T => NEWS.flatMap(v => news(D, T, v)).flatMap(g => g.lines);

test('what is new: every line leads to a screen that exists, with a good example where it needs one', () => {
  assert.ok(routes.size > 15);
  for (const l of [...all(null), ...all(T)]) {
    const [screen, arg] = l.href.slice(1).split('/');
    assert.ok(routes.has(screen), l.href);
    assert.ok(!/[{}]|undefined|null/.test(l.href), l.href);
    assert.ok(!['history', 'roster', 'team', 'player'].includes(screen) || arg, l.href);
  }
  assert.equal(all(T).find(l => l.name === 'One season up close').href, '#history/77');
  assert.equal(all(T).find(l => /every team/.test(l.name)).href, '#players');       // his team has no season in this data
  assert.ok(D.prospects.find(p => p.id === +all(null).find(l => /missed games/.test(l.name)).href.split('/')[1]).news);
});
test('what is new: what needs PFF files is left out without them', () => {
  const v = NEWS.find(v => v.groups.some(g => g[1].some(l => l[3] === 'pff')));
  assert.ok(news(D, T, v).length > news(D, null, v).length);
  assert.ok(news(D, null, v).every(g => g.lines.length && g.title !== 'Players'));
  assert.ok(all(T).length > all(null).length + 5);
});
test('what is new: newest version first, short names, whole sentences', () => {
  assert.deepEqual(NEWS.map(v => v.id), [...new Set(NEWS.map(v => v.id))].sort().reverse());
  for (const [name, text] of NEWS.flatMap(v => v.groups.flatMap(g => g[1]))) {
    assert.ok(name.length < 45 && !/[.]$/.test(name), name);
    assert.ok(/[.]$/.test(text) && text.length < 175, text);
  }
});
