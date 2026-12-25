// Runs inside the test build (mac/selftest.swift): opens every screen with the PFF data on this Mac, runs simulations in the background worker,
// tries what the page keeps on disk, and returns what it saw. Only counts and names of screens come back, no player data.
const wait = ms => new Promise(done => setTimeout(done, ms));
const until = async (test, ms = 20000) => {
  const start = performance.now();
  while (performance.now() - start < ms) {
    try { if (await test()) return Math.round(performance.now() - start); } catch (e) { /* not there yet */ }
    await wait(40);
  }
  return `not within ${ms / 1000} s`;
};
const app = (cmd, more) => window.webkit.messageHandlers.tracker.postMessage({ cmd, ...more });
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const out = { screens: {}, visible: document.visibilityState, agent: navigator.userAgent, size: [innerWidth, innerHeight, devicePixelRatio] };

out.loaded = await until(() => window.__md27);
const D = window.__md27;
const { loadTracker } = await import('/js/tracker.js');
const { store } = await import('/js/store.js');
const { photos } = await import('/js/platform.js');
const { shared } = await import('/js/views/shared.js');
const { address, newestOf } = await import('/js/team-season.js');
const T = await loadTracker();
out.data = { opensOn: location.hash, pill: $('#datapill span').textContent, class: D.class_built, prospects: D.prospects.length, players: T?.index.length, seasons: T?.meta.seasons.length,
  standings: D.teams.standings?.source, folder: window.__TRACKER__.folder };

const pro = D.prospects[0].id, four = T.index.slice(0, 4).map(p => p.id);
const season = (kind, name) => { const t = newestOf(T, kind, name); return `roster/${t ? address(t) : 'none'}`; };
for (const [name, hash] of Object.entries({
  players: 'players', history: `history/${four[0]}`, compare: `compare/${four}`, home: 'home', watch: 'watch', board: 'board', prospect: `player/${pro}`, mock: 'mock',
  mine: 'mine', teams: 'teams', team: 'team/DAL', standings: 'standings', about: 'about', news: 'news', trade: 'trade', college: season('ncaa', 'Ohio State'), pros: season('nfl', 'Cowboys') })) {
  const errors = window.__errors.length;
  location.hash = hash;
  const box = () => $(name === 'prospect' ? '.v-player' : '#view > section');
  const drawn = await until(() => box().innerText.length > 150 && !/Loading/.test(box().innerText) && (name === 'prospect' || document.body.dataset.route === hash.split('/')[0]));
  await wait(1500);         // photos and logos come from the web
  const pictures = $$('img').filter(i => i.complete && i.currentSrc && i.getBoundingClientRect().top < innerHeight);
  out.screens[name] = { drawn, title: box().querySelector('h1, h2')?.innerText, letters: box().innerText.length, oops: !!$('.oops'), wide: document.documentElement.scrollWidth - innerWidth,
    pictures: pictures.length, broken: pictures.filter(i => !i.naturalWidth).map(i => i.currentSrc), errors: window.__errors.slice(errors), shot: await app('shot', { name }) };
}

// The card about a new version, over the page: while it comes in, and when it goes in later
for (const [name, card] of Object.entries({ update: { title: 'Version 9.9 is here', text: 'Player Tracker opens again by itself in a moment.', share: 0.6 },
  'update-later': { title: 'Version 9.9 is ready', text: 'It goes in when you quit Player Tracker.', button: 'Open It Now' } })) {
  await app('card', card);
  await wait(400);
  await app('shot', { name });
}
await app('card');

// The players page: search, and the statistics table
location.hash = 'players';
await until(() => $('[data-k="q"]') && $('.tk-count').innerText);
const count = () => $('.tk-count').innerText;
const all = count(), field = $('[data-k="q"]');
const type = text => { field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); };
type('smith ohio state');
await until(() => count() !== all);
out.search = { all, smith: count() };
type('');
$$('.tk-tabs button').find(b => /stat|leader/i.test(b.innerText))?.click();
out.table = { drawn: await until(() => $('.tk-table tbody tr')), rows: $$('.tk-table tbody tr').length, count: count(), tabs: $$('.tk-tabs button').map(b => b.innerText) };
await app('shot', { name: 'table' });

// The latest games: the last seven days first, or a button for the newest week when nobody played. And the college schedule from the web
location.hash = 'players/latest';
out.latest = { drawn: await until(() => $('.tk-row') || $('[data-before]')), periods: $$('[data-k="lweek"] option').slice(0, 4).map(o => o.text), count: count(), before: $('[data-before]')?.innerText };
if ($('[data-before]')) { $('[data-before]').click(); await until(() => $('.tk-row')); out.latest.then = count(); }
await app('shot', { name: 'latest' });
out.schedule = { live: !!D.college_games?.live, games: D.college_games?.games.length };

// Fifteen players from everywhere in the list: every season and every game of each
out.histories = { opened: 0, trouble: [] };
for (let i = 0; i < 15; i++) {
  const p = T.index[Math.floor(T.index.length * ((i * 0.618) % 1) ** 2)], errors = window.__errors.length;
  location.hash = `history/${p.id}`;
  const drawn = await until(() => $('#view :is(h1,h2).wide')?.innerText.toLowerCase().includes(p.name.toLowerCase().slice(-6)));
  if (typeof drawn === 'number' && !$('.oops') && window.__errors.length === errors) out.histories.opened++;
  else out.histories.trouble.push([p.id, drawn, window.__errors.slice(errors)]);
}

// A whole mock draft for one team, and the Excel file it exports
location.hash = 'mock';
await until(() => $('[data-act="start"]'));
$('[data-act="clear"]').click();
$('[data-team="DAL"]').click();
$$('.dr-setup .seg button').find(b => b.innerText.trim() === 'Instant')?.click();
$('[data-act="start"]').click();
await until(() => $('[data-act="end"]') && $('[data-act="export"]'));
await app('shot', { name: 'draft' });
const from = performance.now();
$('[data-act="end"]').click();
await until(() => { $('[data-yes]')?.click(); return $('.dr-recap'); }, 120000);
out.draft = { took: Math.round(performance.now() - from) };
const toasts = () => $$('.toast').map(t => t.innerText).join(' | ');
$('.dr-recap [data-act="export"]').click();
out.draft.saved = await until(() => /Saved 257 picks/.test(toasts()), 30000);
out.draft.said = toasts();
await app('shot', { name: 'recap' });
$('.dr-allpicks [data-why]').click();
out.draft.why = await until(() => $('.dr-whysheet .parts li'));
await app('shot', { name: 'why' });
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
await until(() => !$('.dr-whysheet'));

// The draft is in the list of saved ones, and opens with the same grade
const grade = () => $('.dr-yours h2').innerText.replace(/\s+/g, ' ');
const got = grade();
$('.dr-recap [data-act="new"]').click();
out.draft.listed = await until(() => $('.dr-savedlist [data-open]'));
out.draft.list = $('.dr-savedlist')?.innerText.replace(/\s+/g, ' ').slice(0, 120);
$('.dr-savedlist [data-open]')?.click();
out.draft.opens = await until(() => $('.dr-recap') && grade() === got);

// Teams call with a trade, and you counter: their picks are filled in, the button to send is in sight, and the team answers. On to the next call
// until one of them has countered and got a counter back (about one in four does). Eleven teams are yours, so somebody calls soon
$('.dr-recap [data-act="new"]').click();
await until(() => $('[data-act="start"]'));
$('[data-act="clear"]').click();
$$('.dr-setup [data-team]').filter((b, i) => i % 3 === 0).forEach(b => b.click());
$$('.dr-setup .seg button').find(b => b.innerText.trim() === 'Instant')?.click();
$('[data-act="start"]').click();
const sheet = s => $(`.bsheet:not(.out) ${s}`), chosen = side => $$(`.bsheet:not(.out) .dr-asset[data-side="${side}"][aria-pressed="true"]`).length;
const goOn = () => ($('.moment:not(.out) [data-go]') ?? $('.dr-btns [data-act="auto"]:not([disabled])'))?.click();
const filled = () => (!chosen('give') || !chosen('get') ? 'not filled in' : !sheet('[data-act="offer"]').disabled ? 'not waiting for a change' : `${chosen('give')} for ${chosen('get')}`);
const send = async (n, name) => {           // one more of their picks: one of the best (0 to 3) or the last one (-1)
  sheet('.dr-counter').dataset.old = 'yes';
  $$('.bsheet:not(.out) .dr-asset[data-side="get"][aria-pressed="false"]').at(n).click();
  const b = sheet('[data-act="offer"]').getBoundingClientRect();
  if (b.top < 0 || b.bottom > innerHeight) out.counter.button = `not in sight: ${Math.round(b.top)} to ${Math.round(b.bottom)} of ${innerHeight}`;
  sheet('[data-act="offer"]').click();
  out.counter.took = await until(() => !sheet('[data-old]'));
  await wait(600);
  out.counter.answers.push(sheet('.dr-counter b, .dr-answer')?.innerText ?? 'a deal');
  await app('shot', { name });
};
out.counter = { calls: 0, answers: [], again: 'not seen' };
while (out.counter.calls < 30 && out.counter.again === 'not seen') {
  out.counter.called = await until(() => $('[data-call-counter]') || goOn(), 60000);
  if (!$('[data-call-counter]')) break;
  const first = !out.counter.calls++;
  if (first) { out.counter.says = $('.dr-offer').innerText.replace(/\s+/g, ' '); await app('shot', { name: 'call' }); }
  $('[data-call-counter]').click();
  out.counter.opens = await until(() => sheet('.dr-build'));
  out.counter.theirs = filled();
  await Promise.all($('.bsheet:not(.out)').getAnimations().map(a => a.finished));      // it slides in
  await wait(300);
  if (first) await app('shot', { name: 'counter' });
  await send(out.counter.calls % 4, 'counter-answer1');
  if (/ counter: /.test(sheet('.dr-counter b')?.innerText)) { out.counter.again = filled(); await send(-1, 'counter-answer2'); }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  out.counter.closes = await until(() => !sheet('.dr-build'));
  $('[data-call-no]')?.click();
}

// Simulations run in workers, one per core. `onPage` says why when they don't
const warn = console.warn;
let onPage = '';
console.warn = (...a) => { onPage += a.map(String).join(' '); warn(...a); };
location.hash = 'sims';
await until(() => $('#smGo'));
$$('.sm-ctl button').find(b => b.innerText.trim() === '200')?.click();
$('#smGo').click();
out.simulations = { cores: navigator.hardwareConcurrency, took: await until(() => !shared.running && $('.sm-out .prow'), 180000), tiles: $('.sm-out').innerText.slice(0, 160),
  players: $$('.sm-out .prow').length, onPage, kept: localStorage.getItem('md27.sims')?.length };
console.warn = warn;
await app('shot', { name: 'sims' });

// What the page keeps: your board (with a copy on disk) and your photos. The test photo goes away again, and your board comes back.
const had = store.exportJSON();
store.add(pro);
await photos.set('selftest', new Blob(['x']));
await wait(1500);
out.kept = { board: JSON.parse(store.exportJSON()).board.length, storage: Object.keys(localStorage), photo: !!(await photos.get('selftest')) };
await photos.remove('selftest');
store.importJSON(had);
await wait(800);

// The page's top bar is the title bar too: clicks on it have to reach the page, and the window buttons need their room
const middle = s => { const r = $(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
out.bar = { height: $('.top').offsetHeight, brand: Math.round($('.brand').getBoundingClientRect().left), hits: {} };
for (const s of ['.brand', '.tab:nth-child(2)', '.tab:last-child', '#q', '#datapill']) out.bar.hits[s] = await app('hit', middle(s));
out.bar.hits.buttons = await app('hit', { x: 26, y: 26 });

// Edit > Find puts you in the search box
document.dispatchEvent(new CustomEvent('md:search'));
out.find = document.activeElement?.id;
out.errors = window.__errors;
return out;
