// What is new, newest version first. The first screen says it once in a card (ui/news-card.js), #news keeps the whole list (views/news.js).
// A line is its name, what it does for you, where to find it, and what it needs: 'pff' the owner's PFF files, 'app' the Player Tracker app.
// {player} and the like in an address stand for a good example (EXAMPLE). Every version that goes to the owner gets its own entry at the top.
import { tracker } from './platform.js';
import { address, newestOf } from './team-season.js';

export const NEWS = [{
  id: '2026-12-26',
  groups: [
    ['The app', [
      ['Buttons you can read again', 'On some Macs a see-through button came out plain white, with white words on it. Buttons, bars and panels are now drawn without the blur behind them.', '#home'],
    ]],
  ],
}, {
  id: '2026-12-25d',      // the fourth one of that day
  groups: [
    ['The app', [
      ['New versions install themselves', 'Player Tracker looks for a new version each time it opens. When there is one, it installs it and opens again, all in a few seconds.', '#about', 'app'],
    ]],
  ],
}, {
  id: '2026-12-25c',
  groups: [
    ['Mock draft', [
      ['Round 1 looks like a real one', 'How good a player is counts for more. A team without a quarterback takes him first, and a top guard hardly falls behind tight ends ranked below him.', '#mock'],
      ['Safeties go earlier', 'They count for more in round 1. The best ones can still slide a few places, as in real drafts.', '#mock'],
      ['Fewer picks nobody understands', 'In round 1 a team no longer takes somebody from far down its own list, such as a quarterback a year after it drafted one. Two players at one position are rare too.', '#mock'],
      ['Good players don\'t last as long', 'About two players from the first 100 of the class are still there after pick 200. In real drafts it is one or two.', '#mock'],
    ]],
  ],
}, {
  id: '2026-12-25b',
  groups: [
    ['Mock draft', [
      ['Counter any offer', 'A Counter button on every call: their picks are filled in, you change them and send it back. When they counter, you can counter that too, back and forth.', '#mock'],
      ['A fourth first-round pick is rare now', 'A team with three picks in round 1 hardly trades up for another one, and hardly calls you for yours. No real team has done it since 1980.', '#mock'],
      ['Your drafts say what is finished', 'A draft you had just ended could still stand there as stopped at some pick.', '#mock'],
    ]],
  ],
}, {
  id: '2026-12-25',
  groups: [
    ['Players', [
      ['One season up close', 'On a player\'s page: where he ranks that year and since 2014, every game in a chart, his numbers next to those of drafted players, and the past seasons most like his.', '#history/{player}', 'pff'],
      ['Past drafts and combines', 'Every pick since 2006 with his career and his PFF grades, and every combine since 2000.', '#players/drafts', 'pff'],
      ['Latest games', 'Who played well in the last seven days: the 2027 class, My Board, the players you follow, or everybody.', '#players/latest', 'pff'],
      ['More ways to search by stats', 'Whole careers, single games, this season against last season, percentiles in color, and two stats in a chart.', '#players/stats', 'pff'],
      ['Transfers and first seasons', 'The Experience filter: a player\'s first season to his fourth or later, and who came from another team.', '#players', 'pff'],
      ['Games against strong opponents', 'Below the games on a player\'s page: power conference teams next to all the others.', '#history/{player}', 'pff'],
      ['A page for every team\'s season', 'Its units, its players by position and its games. Click a team\'s name to open it.', '#roster/{school}', 'pff'],
      ['Saved searches and notes', 'Keep a search under a name, and write a note on any player, also outside the 2027 class.', '#players/stats', 'pff'],
      ['Get new PFF data', 'The weekly update is a button on the Players page now.', '#players', 'app'],
    ]],
    ['2027 class', [
      ['Fresh boards', 'The public boards of December, and who rose and who fell since October.', '#board'],
      ['How deep each position is', 'The 2027 class next to the last ten drafts.', '#board/depth'],
      ['Games to watch', 'The bowl and playoff games still to come with the class on both sides, who sits out, and the all-star games.', '#watch'],
      ['Reasons for missed games', 'An injury, a surgery or a suspension, on the prospect\'s page, with the source.', '#player/{hurt}'],
      ['Paste a ranking into My Board', 'Copy a list from anywhere and it becomes your order. My Board and the Big Board also go to Excel.', '#mine'],
    ]],
    ['Mock draft', [
      ['Teams that draft like real ones', 'They know who their quarterback is, count a starter who is hurt, think of their next pick, and trade as often as real teams.', '#mock'],
      ['Why they took him', 'Click "Why" at any pick: the team\'s own list in that spot, and what spoke for him next to anybody else on it.', '#mock'],
      ['Your own calls', 'On a player\'s page: he enters or stays, and where the league has him. On a team\'s page: how much it needs a position. Every draft follows.', '#team/{team}'],
      ['Go back to one of your picks', 'Choose somebody else, and the draft goes on from there.', '#mock'],
      ['Your last 25 drafts', 'They stay on this computer. One you closed goes on where you left it.', '#mock'],
      ['Excel file of a draft', 'Every pick with what the team weighed. Made for talking about a pick that looks wrong.', '#mock'],
      ['Real pick owners', 'Who has which 2027 and 2028 pick after every trade, and NFL.com\'s projected compensatory picks.', '#teams'],
    ]],
    ['Simulations and teams', [
      ['Trade calculator', 'What real teams paid for a swap of picks since 2011, what would make it fair, and the real trades most like it.', '#trade'],
      ['Who is still there', 'Run a few hundred drafts, then open a team: who is often still there at each of its picks.', '#team/{team}'],
      ['Expert mock drafts', 'Put together and set next to our own simulations. Also on the pages of players and teams.', '#sims'],
      ['Faster simulations', 'You can stop them, they stay after you close the app, and they go to Excel.', '#sims'],
    ]],
  ],
}];

// The best prospect with a college history, his school's season, the best prospect whose missed games have a reason, and the team that picks first.
// When there is none, the address loses that part, and an address that needs it becomes the screen before it.
const BEFORE = { '#history': '#players', '#roster': '#players', '#player': '#board', '#team': '#teams' };
export function news(D, T, version = NEWS[0]) {
  const best = [...D.prospects].sort((a, b) => a.board_rank - b.board_rank), known = T && best.find(p => T.links[p.id]);
  const season = known && newestOf(T, 'ncaa', known.school);
  const EXAMPLE = { player: known && T.links[known.id], school: season && address(season), hurt: best.find(p => p.news)?.id, team: D.teams.order[0] };
  const link = to => { const [screen, k] = to.split(/\/\{|\}/); return !k ? to : EXAMPLE[k] ? `${screen}/${EXAMPLE[k]}` : BEFORE[screen]; };
  const here = needs => !needs || (needs === 'pff' ? !!T : !!tracker);
  return version.groups.map(([title, lines]) => ({ title, lines: lines.filter(l => here(l[3])).map(([name, text, to]) => ({ name, text, href: link(to) })) })).filter(g => g.lines.length);
}
