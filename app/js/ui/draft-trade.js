// Draft room: the trade builder and the incoming-call sheet (bottom sheets). The AI's answers are the engine's own
// (draft.js proposeTrade / counterCall / acceptCall / declineCall); the points and the scale are the market chart, a guide only.

import { h, raw, bottomSheet, toast } from './dom.js';
import { logo, teamArt } from './art.js';
import { pill, src } from './parts.js';
import { num } from './fmt.js';
import { proposeTrade, counterCall, acceptCall, declineCall } from '../draft.js';
import { assetValue, isCurrent, label } from '../ai/market.js';
import { offersOf, onTable, same, sameDeal } from '../ai/offers.js';
import { balance, ledger, scale, nick } from './draft-parts.js';

const openPicks = (S, t) => S.picks.map((x, k) => ({ x, k })).filter(({ x }) => x.owner === t && x.player == null);
const words = (S, list) => list.map(x => label(S, x)).join(', ');
const theyCounter = (team, offer) => `The ${nick(team)} counter: ${offer.reason}`;

// clock(): the time left on your clock, or null when it isn't running. offerTime: the seconds of it each offer takes.
function clockLine(S, me, clock, offerTime) {
  const left = S.picks[S.next]?.owner === me ? clock?.() : null;
  if (!left) return '';
  return h`<p class="note">You are on the clock with <b class="tnum" data-uleft>${left}</b> left. Each offer takes ${offerTime} seconds of it (estimated).
    Teams that want your pick offer less as your time runs out.</p>`;
}

// Trade builder. With a call it is your counter: it starts from what that team has on the table. When a team counters you, its picks are
// filled in the same way, so an offer can go back and forth. onClose(reason) runs after a deal too.
export function openTradeSheet(S, { call = null, clock, offerTime, onClose } = {}) {
  const users = [...S.userTeams];
  if (!users.length) { toast('Pick a team in a new draft to trade.'); return null; }
  const others = S.teamIds.filter(t => !S.userTeams.has(t)).sort((a, b) => teamArt(a).name.localeCompare(teamArt(b).name));
  const onClock = S.picks[S.next]?.owner;
  const st = {
    me: call?.user ?? (S.userTeams.has(onClock) ? onClock : users[0]), partner: call?.team ?? (others.includes(onClock) ? onClock : others[0]),
    give: new Set(), get: new Set(), filled: new Set(), msg: '', offers: [], over: false,
  };
  const offers = () => (st.over ? [] : call ? offersOf(call) : st.offers);         // theirs in these talks, the last one is on the table
  const asset = (key, team) => (key.startsWith('f') ? S.future[team][+key.slice(1)] : +key);
  const key = (x, team) => (isCurrent(x) ? String(x) : `f${S.future[team].findIndex(f => same(f, x))}`);
  const deal = () => ({ give: [...st.give].map(k => asset(k, st.me)).filter(a => a != null), get: [...st.get].map(k => asset(k, st.partner)).filter(a => a != null) });
  const fill = offer => {
    st.give = new Set(offer.give.map(x => key(x, st.me)));
    st.get = new Set(offer.get.map(x => key(x, st.partner)));
    st.filled = new Set([...[...st.give].map(k => `give ${k}`), ...[...st.get].map(k => `get ${k}`)]);
  };
  // Something on both sides, and not just what they offer
  const ready = () => { const d = deal(), t = offers().at(-1); return d.give.length && d.get.length && !(t && sameDeal(t, d)); };
  if (call) fill(onTable(call));

  const side = (team, name, set) => {
    const rows = openPicks(S, team).map(({ x, k }) => ({ key: String(k), text: `Pick ${x.overall}`, sub: `Round ${x.round}${x.original !== team ? `, from ${x.original}` : ''}`, a: k }))
      .concat((S.future[team] ?? []).map((f, n) => ({ key: `f${n}`, text: label(S, f), sub: 'Next year', a: f })))
      .sort((a, b) => st.filled.has(`${name} ${b.key}`) - st.filled.has(`${name} ${a.key}`));      // the picks of their offer come first
    if (!rows.length) return h`<p class="note">No picks left to trade.</p>`;
    return h`<div class="dr-assets" role="group" aria-label="${name === 'give' ? 'Your picks' : 'Their picks'}">${rows.map(r => h`<button type="button" class="dr-asset" data-side="${name}" data-key="${r.key}" aria-pressed="${String(set.has(r.key))}">
      <span><b>${r.text}</b><small>${r.sub}</small></span><em class="tnum">${num(assetValue(S, '_market', r.a))}</em></button>`)}</div>`;
  };

  const table = t => h`<div class="dr-counter" role="status">
    <div class="dr-sheethead">${logo(st.partner, 36)}<span><b>${st.msg ? `The ${nick(st.partner)}: ${st.msg}` : call && !call.counters ? call.note : theyCounter(st.partner, t)}</b>
      <small>You give ${words(S, t.give)}. You get ${words(S, t.get)}. ${balance(S, t.give, t.get)}</small></span></div>
    <div class="dr-row"><button type="button" class="btn small primary" data-act="take">Accept their offer</button><button type="button" class="btn small glass" data-act="drop">No thanks</button></div></div>`;

  const body = () => {
    const { give, get } = deal(), t = offers().at(-1);
    return h`<div class="dr-tsheet dr-build">
      <div class="dr-sheethead">${logo(st.partner, 48)}<span><small>${call ? 'Counter their offer' : 'Trade builder'}</small><h3 class="wide">${call ? teamArt(call.team).name : 'Make an offer'}</h3></span></div>
      ${call ? h`<p class="muted">Their offer is filled in. Press a pick to add it or take it out, then send it back.</p>` : h`<div class="dr-pickers">
        ${users.length > 1 ? h`<label><span class="label">Your team</span><select class="select" data-me>${users.map(t => h`<option value="${t}" ${raw(t === st.me ? 'selected' : '')}>${teamArt(t).name}</option>`)}</select></label>` : ''}
        <label><span class="label">Trade with</span><select class="select" data-partner>${others.map(t => h`<option value="${t}" ${raw(t === st.partner ? 'selected' : '')}>${teamArt(t).name}</option>`)}</select></label>
      </div>`}
      <div class="dr-sides">
        <div><p class="label">${nick(st.me)} give</p>${side(st.me, 'give', st.give)}</div>
        <div><p class="label">${nick(st.partner)} give</p>${side(st.partner, 'get', st.get)}</div>
      </div>
      <div data-sum>${ledger(S, give, get)}${scale(S, give, get)}</div>
      ${clockLine(S, st.me, clock, offerTime)}
      ${t ? table(t) : st.msg ? h`<p class="dr-answer bad" role="status">${st.msg}</p>` : ''}
      <div class="dr-row dr-send">${st.over ? '' : h`<button type="button" class="btn primary" data-act="offer" ${raw(ready() ? '' : 'disabled')}>${t ? 'Send the counter' : 'Send the offer'}</button>`}<button type="button" class="btn glass" data-act="close">Close</button></div>
      <p class="note">Numbers are market chart points ${src('computed', 'fitted to real draft-day trades 2011-2025')}. Each team uses its own version: some pay more to move up, some value 2028 picks less. The answer is the team's own. It stands by what it has offered you in these talks, but a team lowballed three times in a round stops taking your calls.</p>
    </div>`;
  };

  const sheet = bottomSheet({ content: body(), label: call ? `Counter the ${nick(call.team)}` : 'Trade builder', cls: 'dr-sheet dr-wide', onClose });
  const paint = () => {
    const y = sheet.el.scrollTop;
    sheet.set(String(body()));
    sheet.el.scrollTop = y;
    sheet.el.querySelector('.dr-counter, .dr-answer')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const done = msg => { toast(msg); sheet.close('done'); };
  sheet.el.addEventListener('change', e => {
    if (e.target.matches('[data-partner]')) { st.partner = e.target.value; st.get.clear(); }
    else if (e.target.matches('[data-me]')) { st.me = e.target.value; st.give.clear(); }
    else return;
    st.offers = []; st.msg = ''; st.over = false;
    paint();
  });
  sheet.el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('dr-asset')) {
      const set = b.dataset.side === 'give' ? st.give : st.get, k = b.dataset.key;
      if (set.has(k)) set.delete(k); else set.add(k);
      b.setAttribute('aria-pressed', String(set.has(k)));
      const { give, get } = deal(), send = sheet.el.querySelector('[data-act="offer"]');
      sheet.el.querySelector('[data-sum]').innerHTML = String(h`${ledger(S, give, get)}${scale(S, give, get)}`);
      if (send) send.disabled = !ready();
      return;
    }
    const act = b.dataset.act, t = offers().at(-1);
    if (act === 'close') return sheet.close('button');
    if (act === 'drop') {
      if (call) return done(answerCall(S, call, false).msg);
      st.offers = []; st.msg = '';
      return paint();
    }
    if (call && act === 'take') return done(answerCall(S, call, true).msg);
    const { give, get } = act === 'take' ? t : deal();
    const res = call ? counterCall(S, call, give, get) : proposeTrade(S, st.me, give, get, st.offers);
    if (res.ok) return done(res.reason);
    st.msg = res.counter ? '' : res.reason;
    st.over = !!res.over;
    if (res.counter) {
      if (!call) st.offers.push({ ...res.counter, reason: res.reason });
      fill(res.counter);
    }
    paint();
  });
  return sheet;
}

// An AI team calling you: accept, counter (onCounter) or no thanks. onClose(reason) runs after each of them.
export function openCallSheet(S, call, { onCounter, onClose } = {}) {
  const t = teamArt(call.team), { give, get } = onTable(call);
  const sheet = bottomSheet({
    label: `Trade call from the ${t.name}`, cls: 'dr-sheet', onClose,
    content: String(h`<div class="dr-tsheet">
      <div class="dr-sheethead">${logo(call.team, 52)}<span><small>Trade call ${pill(call.kind === 'buy' ? 'They move up' : 'They move back', 'quiet')}</small><h3 class="wide">${t.name}</h3></span></div>
      <p>${callText(S, call).says}</p>
      ${ledger(S, give, get)}${scale(S, give, get)}
      <p class="note">Calls come from what each team expects at its own pick. Turning one down costs nothing.</p>
      <div class="dr-row"><button type="button" class="btn primary" data-act="yes">Accept</button><button type="button" class="btn glass" data-act="counter">Counter</button><button type="button" class="btn glass" data-act="no">No thanks</button></div>
    </div>`),
  });
  sheet.el.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act !== 'counter') toast(answerCall(S, call, act === 'yes').msg);
    sheet.close(act === 'counter' ? 'counter' : 'answer');
    if (act === 'counter') onCounter?.();
  });
  return sheet;
}

export function answerCall(S, call, yes) {
  if (!yes) { declineCall(S, call); return { accepted: false, msg: `You said no to the ${nick(call.team)}.` }; }
  const accepted = acceptCall(S, call);
  return { accepted, msg: accepted ? `Deal done with the ${nick(call.team)}.` : 'That offer is off the table: a pick in it has moved.' };
}

// What a team that called you has on the table, in words
export const callText = (S, call) => {
  const t = onTable(call);
  return { says: call.counters ? theyCounter(call.team, t) : call.note, give: words(S, t.give), get: words(S, t.get) };
};
