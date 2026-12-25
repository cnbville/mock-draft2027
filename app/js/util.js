// Pieces without a screen of their own: chances by pick, the athletic score and the sortable table.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function hitRatesAt(hit, group, pick) {
  const rows = hit.by_group[group] ?? hit.bands;
  const row = rows.find(b => pick >= b.lo && pick <= b.hi) ?? rows[rows.length - 1];
  return row.rates;
}

// Sortable table: cols = [{key, label, num, get(row), html(row)}]
export function table(cols, rows, { onRow, sortKey, sortDir = 1, id = '', rowClass } = {}) {
  let key = sortKey, dir = sortDir;
  const wrap = document.createElement('div');
  wrap.className = 'tablewrap';
  const draw = () => {
    const col = cols.find(c => c.key === key);
    const data = col ? rows.slice().sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x > y ? 1 : x < y ? -1 : 0) * dir;
    }) : rows;
    wrap.innerHTML = `<table id="${id}"><thead><tr>${cols.map(c => `<th data-k="${c.key}" class="${c.num ? 'num' : ''}">${esc(c.label)}${c.key === key ? (dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
      <tbody>${data.map((r, i) => `<tr class="${onRow ? 'click' : ''} ${rowClass ? rowClass(r) : ''}" data-i="${rows.indexOf(r)}">${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.html ? c.html(r) : esc(c.get(r) ?? '–')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    wrap.querySelectorAll('th').forEach(th => th.onclick = () => {
      const k = th.dataset.k;
      dir = k === key ? -dir : 1;
      key = k;
      draw();
    });
    if (onRow) wrap.querySelectorAll('tbody tr').forEach(tr => tr.onclick = e => {
      if (e.target.closest('button,input,select,a')) return;
      onRow(rows[+tr.dataset.i]);
    });
  };
  draw();
  return wrap;
}

// RAS-style athletic score: each test as a percentile at the position, averaged, on a 0-10 scale.
export function athleticScore(combinePct, group, entries) {
  const g = combinePct.groups[group];
  if (!g) return null;
  const parts = [];
  for (const [t, dir] of Object.entries(combinePct.tests)) {
    const v = parseFloat(entries?.[t]);
    if (!g[t] || Number.isNaN(v)) continue;
    const q = g[t];
    let k = 0;
    while (k < q.length && q[k] < v) k++;
    let p = Math.min(1, k / (q.length - 1));      // better than every past prospect is still the 100th percentile
    if (dir < 0) p = 1 - p;
    parts.push({ test: t, pct: p });
  }
  const tests = parts.filter(p => p.test !== 'height' && p.test !== 'weight');
  if (!tests.length) return { score: null, parts };
  return { score: 10 * parts.reduce((s, p) => s + p.pct, 0) / parts.length, parts };
}
