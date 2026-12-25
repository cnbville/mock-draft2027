// What the experts' mock drafts say (app/js/mocks.js), and the file itself. node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mockOf, mocksOf, saidOf, gapsOf, spanOf } from '../app/js/mocks.js';

const people = [1, 2, 3, 4].map(id => ({ id, board_rank: id }));
const D = { prospects: people, byId: new Map(people.map(p => [p.id, p])), mocks: {
  sources: ['2026-12-23', '2026-12-16', '2026-12-14'].map(date => ({ date })),
  players: { 1: { picks: [1, 1, 4], teams: { MIA: 2, NYJ: 1 } }, 2: { picks: [12, 14], teams: { NYJ: 2 } }, 3: { picks: [30], teams: { SF: 1 } }, 99: { picks: [9], teams: { NYJ: 1 } } } } };

test('one player over all lists', () => {
  assert.deepEqual(mockOf(D, people[0]), { n: 3, of: 3, avg: 2, mid: 1, best: 1, worst: 4, teams: [['MIA', 2], ['NYJ', 1]] });
  assert.equal(mockOf(D, people[1]).mid, 14);                          // 12, 14 and not in round 1
  assert.equal(mockOf(D, people[2]).mid, null);                        // two of three leave him out
  assert.deepEqual([mockOf(D, people[3]).n, mockOf(D, people[3]).avg], [0, null]);
  assert.equal(mockOf({ prospects: people }, people[0]), null);        // no file
});

test('whom the lists give a team, without players who left the class', () => {
  assert.deepEqual(mocksOf(D, 'NYJ').map(x => [x.p.id, x.n]), [[2, 2], [1, 1]]);
  assert.deepEqual(mocksOf(D, 'GB'), []);
});

test('a sentence for the pick of a mock draft', () => {
  assert.equal(saidOf(D, people[0], 'MIA', 'Dolphins'), 'All 3 expert mock drafts have him in round 1, between picks 1 and 4, 2 of them with the Dolphins.');
  assert.equal(saidOf(D, people[1], 'NYJ', 'Jets'), '2 of 3 expert mock drafts have him in round 1, between picks 12 and 14, all of them with the Jets.');
  assert.equal(saidOf(D, people[2], 'SF', '49ers'), '1 of 3 expert mock drafts has him in round 1, at pick 30, with the 49ers.');
  assert.equal(saidOf(D, people[2], 'GB', 'Packers'), '1 of 3 expert mock drafts has him in round 1, at pick 30.');
  assert.equal(saidOf(D, people[3], 'GB', 'Packers'), 'None of the 3 expert mock drafts has him in round 1.');
  assert.equal(saidOf({ ...D, mocks: undefined }, people[3], 'GB', 'Packers'), '');
});

test('where the experts and our drafts differ', () => {
  const sims = { summary: [{ i: 0, p50: 2 }, { i: 1, p50: 26 }, { i: 2, p50: 35 }, { i: 3, p50: 15 }] };
  const { experts, ours } = gapsOf(D, sims);
  assert.deepEqual([experts.map(x => x.p.id), ours.map(x => x.p.id)], [[2], [4]]);      // 1 against 2 is nothing, and 35 against later isn't either
  assert.deepEqual(gapsOf({ ...D, mocks: undefined }, sims), { experts: [], ours: [] });
});

test('the dates in words', () => {
  assert.equal(spanOf(D), 'December 14 to 23');
  assert.equal(spanOf({ mocks: { sources: [{ date: '2026-12-29' }, { date: '2027-01-04' }] } }), 'December 29 to January 4');
  assert.equal(spanOf({ mocks: { sources: [{ date: '2027-01-04' }] } }), 'January 4');
  assert.equal(spanOf({}), '');
});

test('the file: links, picks and players of the class', () => {
  const load = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url))), M = load('mocks'), ids = new Set(load('prospects').map(p => String(p.id))), teams = load('teams').teams;
  assert.ok(M.sources.length >= 5 && M.sources.every(s => s.source && s.author && /^2\d{3}-\d\d-\d\d$/.test(s.date) && s.link.startsWith('https://')));
  for (const [id, x] of Object.entries(M.players)) {
    assert.ok(ids.has(id), id);
    assert.ok(x.picks.length <= M.sources.length && x.picks.every((k, i, a) => k >= 1 && k <= 32 && (!i || k >= a[i - 1])), id);
    assert.equal(Object.values(x.teams).reduce((a, b) => a + b, 0), x.picks.length);
    assert.ok(Object.keys(x.teams).every(t => t in teams), id);
  }
});
