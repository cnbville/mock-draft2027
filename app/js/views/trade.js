// The trade calculator (#trade, #trade/TEAM, #trade/TEAM,TEAM): what two teams give each other, whether real teams paid that, what would
// make it fair, and the real swaps closest to it. The logic is ../trade-calc.js.
import { h, on, icon } from '../ui/dom.js';
import { num, ordinal } from '../ui/fmt.js';
import { src } from '../ui/parts.js';
import { logo, teamArt } from '../ui/art.js';
import { store } from '../store.js';
import { pricer, assets, partner, weigh, evenUp, alike, sum, CHARTS } from '../trade-calc.js';

const SIDES = ['a', 'b'], other = s => (s === 'a' ? 'b' : 'a'), nick = t => teamArt(t).nick;
const state = { a: { team: null, keys: new Set() }, b: { team: null, keys: new Set() } };      // kept while the app is open
let real = null;
const loadReal = () => (real ??= fetch('data/past-trades.json').then(r => (r.ok ? r.json() : null)).catch(() => null));

const and = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const nameOf = (D, x) => (x.later ? `a ${D.teams.draft_year + 1} round ${x.round} pick` : `pick ${x.no}`);

export function view(el, D, arg) {
  let live = true, trades = null;
  const P = pricer(D), order = D.teams.order, by = [...order].sort((x, y) => teamArt(x).name.localeCompare(teamArt(y).name));
  const all = { a: [], b: [] }, picked = s => all[s].filter(x => state[s].keys.has(x.key)), rest = s => all[s].filter(x => !state[s].keys.has(x.key));
  const seat = (s, team, start = true) => {
    state[s] = { team, keys: new Set() };
    all[s] = assets(D, P, team);
    if (start && all[s][0]) state[s].keys.add(all[s][0].key);
  };
  const asked = String(arg ?? '').toUpperCase().split(',').filter(t => D.teams.teams[t]), mine = (store.setting('mockTeams') ?? []).find(t => D.teams.teams[t]);
  if (asked.length || !state.a.team) {
    const a = asked[0] ?? mine ?? order[Math.floor(order.length * 0.7)];
    seat('a', a);
    seat('b', asked[1] && asked[1] !== a ? asked[1] : partner(D, a));
  } else for (const s of SIDES) { const keys = state[s].keys; seat(s, state[s].team, false); state[s].keys = keys; }

  const side = s => h`<section class="surface panel tc-side" aria-label="What the ${nick(state[s].team)} give">
    <label class="tc-team">${logo(state[s].team, 44)}<span><span class="label">Team</span><select class="select" data-team="${s}">${by.map(t => h`<option value="${t}" ${t === state[s].team ? 'selected' : ''} ${t === state[other(s)].team ? 'disabled' : ''}>${teamArt(t).name}</option>`)}</select></span></label>
    <p class="label">They give</p>
    <div class="tc-picks">${all[s].map(x => h`<button type="button" data-side="${s}" data-key="${x.key}" aria-pressed="${String(state[s].keys.has(x.key))}"><b>${x.later ? `${D.teams.draft_year + 1} ${ordinal(x.round)}` : `Pick ${x.no}`}</b>
      <small>${[!x.later && `Round ${x.round}`, x.from && `from ${x.from}`, x.comp && 'comp. pick'].filter(Boolean).join(', ') || 'Next year'}</small></button>`)}</div></section>`;

  function result() {
    const a = picked('a'), b = picked('b'), w = weigh(D, a, b);
    if (!w) return h`<p class="muted">Choose at least one pick on each side.</p>`;
    const up = state[w.up].team, down = state[other(w.up)].team, gives = w.up === 'a' ? a : b, gets = w.up === 'a' ? b : a, no = l => l.filter(x => !x.later).map(x => x.no);
    const moves = no(gives).length && no(gets).length && Math.min(...no(gets)) < Math.min(...no(gives)), high = Math.max(...CHARTS.flatMap(([k]) => [sum(a, k) / Math.max(sum(a, k), sum(b, k)), 0.01]));
    const says = { fair: 'Fair for both teams', cheap: `The ${nick(up)} pay too little`, dear: `The ${nick(up)} pay a lot` }[w.kind];
    const ways = evenUp(D, a, b, { a: rest('a'), b: rest('b') });
    return h`<div class="tc-verdict ${w.kind}"><h2>${says}</h2>
        <p>${moves ? `They move up from ${Math.min(...no(gives))} to ${Math.min(...no(gets))}. ` : ''}For each point they get, they give <span class="stat" data-tip="trade.ratio">${num(w.ratio, 2)}</span>. Eight of ten real teams gave ${num(w.low, 2)} to ${num(w.high, 2)}. ${src('computed', 'Draft weekend trades since 2011')}</p></div>
      ${ways.length ? h`<div class="tc-even"><p class="label">It would be fair if</p>${ways.map(x => h`<button type="button" class="btn small" data-add="${x.side} ${x.add.map(y => y.key).join(' ')}">${icon('plus')}the ${nick(state[x.side].team)} add ${and(x.add.map(y => nameOf(D, y)))}</button>`)}</div>`
        : w.kind !== 'fair' ? h`<p class="note">Four more picks would not make it fair either.</p>` : ''}
      <table class="tc-charts"><caption class="sr">Points on three charts</caption><thead><tr><th scope="col">Chart</th><th scope="col">${nick(state.a.team)} give</th><th scope="col">${nick(state.b.team)} give</th></tr></thead>
        <tbody>${CHARTS.map(([k, label, kind]) => { const x = sum(a, k), y = sum(b, k), top = Math.max(x, y, 1); return h`<tr><th scope="row"><span data-tip="trade.${k}">${label}</span>${src(kind)}</th>${[x, y].map(v => h`<td><b>${num(v)}</b><i aria-hidden="true"><u style="width:${(100 * v / top).toFixed(1)}%"></u></i></td>`)}</tr>`; })}</tbody></table>
      <p class="note">What real teams paid is the chart to go by: it is fitted to ${D.trade_market.market_chart.fit_trades} real swaps, and it missed their price by ${num(100 * D.trade_market.market_chart.mean_abs_log_err)}% on average. The two others are the chart front offices used in the 1990s, and what the players picked there became. A pick of next year counts for about half of the same pick now.</p>
      ${like(gives, gets)}`;
  }

  const listed = ([picks, next, players]) => and([...picks.map(n => String(n)), ...next.map(([y, r]) => `a ${y} ${ordinal(r)}`), ...players]);
  function like(gives, gets) {
    const rows = trades ? alike(D, trades, gives, gets) : [];
    return !rows.length ? '' : h`<div class="tc-real"><h3>Real trades like it</h3><ul>${rows.map(x => h`<li><span class="tc-who">${logo(x.mover, 30)}<span><b>${x.year}: ${nick(x.mover)}, ${x.from} to ${x.to}</b><small>with the ${nick(x.other)}</small></span></span>
      <span class="tc-what">Gave ${listed(x.gives)} for ${listed(x.gets)}</span><span class="tc-paid">${x.ratio == null ? h`<small>A player was in it</small>` : h`<b>${num(x.ratio, 2)}</b><small>for each point</small>`}</span></li>`)}</ul>
      <p class="note tc-src">${src('published', 'The trades: Pro Football Reference, through nflverse')}${src('computed', 'What they gave for each point')}</p></div>`;
  }

  el.innerHTML = String(h`<div class="page below-top">
    <div class="screen-head"><p class="label">Teams</p><h1 class="screen-title">Trade calculator</h1>
      <p class="lede">Choose two teams and what each one gives. The picks are the real ones of the 2027 draft in the projected order.</p></div>
    <div class="tc-sides"></div><section class="surface panel tc-result" aria-live="polite"></section></div>`);
  const sides = el.querySelector('.tc-sides'), out = el.querySelector('.tc-result');
  const show = () => { out.innerHTML = String(result()); };
  const draw = () => { sides.innerHTML = String(h`${SIDES.map(side)}`); show(); };
  draw();
  loadReal().then(x => { if (live && x) { trades = x.trades; show(); } });

  const press = (s, key, to) => { if (to) state[s].keys.add(key); else state[s].keys.delete(key); sides.querySelector(`[data-side="${s}"][data-key="${key}"]`)?.setAttribute('aria-pressed', String(to)); };
  const offs = [on(el, 'change', '[data-team]', (e, x) => { const s = x.dataset.team; seat(s, x.value); draw(); sides.querySelector(`[data-team="${s}"]`)?.focus({ preventScroll: true }); }),
    on(el, 'click', '[data-key]', (e, b) => { const { side: s, key } = b.dataset; press(s, key, !state[s].keys.has(key)); show(); }),
    on(el, 'click', '[data-add]', (e, b) => { const [s, ...keys] = b.dataset.add.split(' '); for (const k of keys) press(s, k, true); show(); })];
  return () => { live = false; offs.forEach(f => f()); };
}
