// A mock draft as an Excel file, to look into a draft that feels off, alone or with someone else: every pick with what the team weighed, every
// trade with what both sides wanted, your calls and offers, the teams' needs and the whole class. Works in the middle of a draft too.
// Pure (tests/draft-export.test.js). The draft has to be recorded (newDraft({record: true}) in draft.js); ui/export.js saves the file.
//
//   draftFile(D, S, opts) -> [sheets] for xlsx.js workbook()     opts: the options the draft started with {seed, allDeclare, trades}
import { classRanks, classGrades, explainPick, needsOf } from './draft.js';
import { label, assetValue } from './ai/market.js';
import { PARTS } from './ai/why.js';
import { POS_ORDER, dateLong } from './ui/fmt.js';
import { find } from './ui/glossary.js';
import { mockOf } from './mocks.js';
import { callsText } from './calls.js';
import { classStamp } from './draft-save.js';

const HOW = { ai: 'AI', user: 'You', 'user-auto': 'AI, for you' };
const pc = x => (x == null ? null : 100 * x);
const partCols = PARTS.map(([, name, text]) => ({ label: name, width: 10, type: 2, means: text }));
const partCells = p => PARTS.map(([k]) => p[k]);
const total = p => PARTS.reduce((a, [k]) => a + p[k], 0);
const TOTAL = { label: 'Score', width: 9, type: 2, means: 'All the parts together. The team takes the player with the highest score. Only the differences between players at the same pick mean something.' };
const PLACE = { label: 'Place in this class', width: 9, type: 0, means: 'His place on the shared board among the players who entered this draft: by the public boards, or where you put him with your own call, then the app\'s own order.' };
const BOARDS = { label: 'Public boards', width: 9, type: 0, means: 'His rank on the public boards together. Empty when no board lists him.' };
const EXPERTS = { label: 'Experts, average pick', width: 9, type: 1, means: 'His average pick in the expert mock drafts that have him in round 1. Empty when none does. Published, the AI does not use it.' };
const MODEL = { label: 'Model rank', width: 9, type: 0, means: 'His rank in the draft model, without the boards.' };
const LIST = { label: 'Place on the team\'s list', width: 10, type: 0, means: 'How high the team on the clock had him before the day\'s draw. 1 is its first choice.' };
const CHANCE = { label: 'Chance, %', width: 9, type: 1, means: 'How often this team would take him in this spot if the pick were made again and again. A low number means the pick was mostly luck.' };

// Your own calls that counted, for the first lines of a file
export function ownCalls(D, changed, since) {
  const text = callsText(D);
  return !text && !changed ? [] : [['Your own calls', `${text || 'None now.'}${changed ? ` They changed after ${since}.` : ''}`]];
}

export function draftFile(D, S, opts = {}) {
  const P = i => D.prospects[i], team = t => D.teams.teams[t]?.name ?? t, rank = classRanks(S);
  const made = S.picks.map((p, k) => ({ p, k })).filter(x => x.p.player != null);
  const who = i => [P(i).name, P(i).group, P(i).school];
  const WHO = [{ label: 'Player', width: 24 }, { label: 'Position', width: 9 }, { label: 'School', width: 20 }];
  const AT = [{ label: 'Pick', width: 7, type: 0 }, { label: 'Round', width: 7, type: 0 }, { label: 'Team', width: 24 }];
  const at = k => [S.picks[k].overall, S.picks[k].round, team(S.picks[k].owner)];
  const points = [1, 10, 32, 100].map(n => `${n > 1 ? '' : 'pick '}${n} is ${Math.round(S.charts.base(n)).toLocaleString('en-US')}`).join(', ');

  const picks = { name: 'Picks', freeze: 4, cols: [...AT, ...WHO, { label: 'Your note', width: 34, means: 'Empty. Write down here what feels off.' },
    { label: 'Pick came from', width: 20 }, { label: 'Picked by', width: 13, means: '"AI, for you" is a pick the AI made for your team.' }, PLACE,
    { label: 'Later than his place', width: 9, type: 0, means: 'The pick minus his place in this class. Below 0 he went earlier than that, a reach.' }, BOARDS, EXPERTS, MODEL, LIST, CHANCE,
    { label: 'Why', width: 40, means: 'What stood out, in words, as on the screen.' }, ...partCols, TOTAL],
  rows: made.map(({ p, k }) => {
    const x = S.record?.[k]?.list.find(o => o.i === p.player);
    return [...at(k), ...who(p.player), null, p.original !== p.owner ? team(p.original) : null, p.target === p.player ? 'AI, moved up for him' : HOW[p.how] ?? p.how, rank.get(p.player), p.overall - rank.get(p.player),
      P(p.player).consensus_rank, mockOf(D, P(p.player))?.avg, P(p.player).model_rank, x?.place, pc(x?.chance), explainPick(S, k).join(', '), ...(x ? [...partCells(x.parts), total(x.parts)] : [])];
  }) };

  const weighed = { name: 'What they weighed', freeze: 5, cols: [...AT, LIST, WHO[0], WHO[1], { label: 'Taken', width: 8 }, PLACE, CHANCE, ...partCols, TOTAL],
    rows: made.flatMap(({ p, k }) => (S.record?.[k]?.list ?? []).map(x => [...at(k), x.place, P(x.i).name, P(x.i).group, x.i === p.player ? 'Yes' : null, rank.get(x.i), pc(x.chance), ...partCells(x.parts), total(x.parts)])) };

  const trades = { name: 'Trades', freeze: 1, cols: [{ label: 'At pick', width: 8, type: 0 }, { label: 'Moves up', width: 24 }, { label: 'Gets', width: 30 }, { label: 'Moves back', width: 24 }, { label: 'Gets back', width: 34 },
    { label: 'For whom', width: 24, means: 'The player the team moved up for.' }, { label: 'Spots', width: 8, type: 0, means: 'How far it moved up.' },
    { label: 'Price', width: 8, type: 2, means: 'What the team moving up paid, against what it got, on the chart of real draft-day trades. 1 is even. Real trades: 0.91 to 1.14 in 8 of 10.' },
    { label: 'Most it would pay', width: 10, type: 0, means: `On top of its own pick, in points of its own chart (${points}).` }, { label: 'Least the other took', width: 10, type: 0, means: 'On top of the pick it got back, in points of its own chart.' },
    { label: 'Chance he was gone, %', width: 11, type: 0, means: 'How sure the team moving up was that he would not last until its own pick.' }, { label: 'Note', width: 34 }, { label: 'Your trade', width: 9 }],
  rows: S.tradeLog.map(t => [S.picks[t.at]?.overall, team(t.buyer), t.got.join(', '), team(t.seller), t.gave.join(', '), t.target != null ? P(t.target).name : null, t.slotsMoved, t.price, t.most, t.least, pc(t.risk), t.note === 'your trade' ? null : t.note, t.user ? 'Yes' : null]) };

  const worth = list => list.reduce((a, x) => a + assetValue(S, '_market', x), 0), words = list => list.map(x => label(S, x)).join(', ');
  const talks = [...S.callLog.map(c => [c.at, team(c.team), 'They called', words(c.userGives), words(c.userGets), worth(c.userGives), worth(c.userGets), { accepted: c.counters ? 'You took their counter' : 'You took it', countered: 'They took your counter', declined: 'Turned down', expired: 'No longer possible', over: 'They hung up' }[c.answer], c.note]),
    ...S.offerLog.map(o => [o.at, o.team ? team(o.team) : null, o.counter ? 'You countered' : 'You called', o.gives.join(', '), o.gets.join(', '), ...o.points, { accept: 'They took it', counter: 'They countered', reject: 'They said no' }[o.answer], o.reason])]
    .sort((a, b) => a[0] - b[0]).map(([k, ...rest]) => [S.picks[k]?.overall, ...rest]);
  const calls = { name: 'Your calls and offers', cols: [{ label: 'At pick', width: 8, type: 0 }, { label: 'Team', width: 24 }, { label: 'Who called', width: 13 }, { label: 'You give', width: 32 }, { label: 'You get', width: 32 },
    { label: 'Worth, you give', width: 10, type: 0, means: `Points on the chart of real draft-day trades (${points}).` }, { label: 'Worth, you get', width: 10, type: 0 }, { label: 'Answer', width: 20 }, { label: 'What they said', width: 60 }], rows: talks };

  const grades = classGrades(S), groups = POS_ORDER.filter(g => g !== 'LS');
  const teams = { name: 'Teams', cols: [{ label: 'Team', width: 24 }, { label: 'Record', width: 8 }, { label: 'Picked by', width: 10 }, { label: 'Picks', width: 7, type: 0 }, { label: 'Class grade', width: 8, means: find('class grade').text }, { label: 'Trade balance', width: 9, type: 0, means: 'What the team got in its trades minus what it gave, in points on the chart of real draft-day trades.' }, { label: 'Positions taken', width: 34 },
    ...groups.map((g, i) => ({ label: `Need ${g}`, width: 8, type: 2, ...(i ? {} : { name: 'Need', means: 'How many times as likely as an average team the roster makes it to take the position in rounds 1 and 2, before the draft. 1 is average, 2 twice as likely. The AI\'s own number, with your calls in it.' }) }))],
  rows: D.teams.order.map(t => {
    const mine = grades[t].picks.map(p => P(p.player).group), needs = needsOf(D, t);
    return [team(t), D.teams.teams[t].record, (S.userTeamsAtStart ?? []).includes(t) ? 'You' : 'AI', mine.length, grades[t].grade, grades[t].trades, POS_ORDER.filter(g => mine.includes(g)).map(g => `${mine.filter(x => x === g).length} ${g}`).join(', '), ...groups.map(g => needs.find(n => n.g === g).x)];
  }) };

  const pickOf = new Map(made.map(({ p }) => [p.player, p]));
  const players = { name: 'Class', cols: [...WHO, { label: 'College season', width: 9, type: 0, means: 'His class year: 3 is a junior, 4 a senior.' }, PLACE, BOARDS, EXPERTS, MODEL, { label: 'Expected pick', width: 9, type: 0, means: 'From the public boards and the draft model together, as on his page.' },
    { label: 'Chance to be drafted, %', width: 10, type: 0, means: 'As on his page.' }, { label: 'Entered this draft', width: 9 }, { label: 'Drafted at', width: 9, type: 0 }, { label: 'By', width: 24 }],
  rows: S.ordered.map(i => { const p = P(i), k = pickOf.get(i); return [...who(i), p.class_year, rank.get(i), p.consensus_rank, mockOf(D, p)?.avg, p.model_rank, p.mid_pick, pc(p.p_taken), S.declared[i] ? 'Yes' : 'No', k?.overall, k ? team(k.owner) : null]; }) };

  const out = [picks, weighed, trades, ...(talks.length ? [calls] : []), teams, players], seen = new Set(), explained = [];
  for (const c of out.flatMap(s => s.cols)) if (c.means && !seen.has(c.name ?? c.label)) { seen.add(c.name ?? c.label); explained.push([c.name ?? c.label, c.means]); }
  const mine = (S.userTeamsAtStart ?? []).map(team).join(', ');
  const about = { name: 'About', filter: false, freeze: 0, cols: [{ label: 'About this file', width: 30, type: 'bold' }, { label: '', width: 110, type: 'wrap' }], rows: [
    ['Draft', `Seed ${opts.seed ?? S.seed}. ${made.length} of ${S.picks.length} picks made, ${S.tradeLog.length} trades.`],
    ['Your teams', mine || 'None. The AI picked for everyone.'],
    ['Options', `${opts.allDeclare ? 'Every undecided player declared' : 'Undecided players declared by chance'}. AI trades were ${S.trades ? 'on' : 'off'}.`],
    ...ownCalls(D, !!S.stamp && S.stamp !== classStamp(D), 'this draft started'),
    ['Class', D.class_built ? `Made from your PFF files on ${dateLong(D.class_built)}. PFF licensed its data to you, so keep this file private.` : 'Made from the free play-by-play.'],
    ['Boards and team data', `Built ${dateLong(D.meta.built)}. ${(D.meta.boards ?? []).map(b => `${b.label}, ${b.date}`).join('. ')}.`],
    ['Draft AI', `Weights: ${D.ai_model?.source ?? 'the built-in ones'}.`],
    ['What the AI does', 'At each pick the team on the clock gives every player it looks at a score and takes the highest one. The score is a sum of parts, listed below. Three of the parts are drawn at random, so drafts differ.'],
    [], { head: ['Column', 'What it means'] }, ...explained] };
  return [...out, about];
}
