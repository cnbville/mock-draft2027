// Writes Excel files (.xlsx). Excel, Numbers and Google Sheets all open them, and numbers stay numbers in every language: a .csv
// can't promise that (a computer set to German reads 12.5 as a date). No library: the file is a zip with a few XML files in it.
//
//   workbook([{name, cols, rows, freeze, filter}]) -> Uint8Array
//     cols    [{label, width, type}]   type: 'text', 'date' ('2026-12-24'), 'wrap', 'bold', or a number of decimals
//     rows    [[value, ...]]           null stays an empty cell, {v, type} has a type of its own; {head: [...]} is a second heading row
//     freeze  how many columns stay in view while scrolling (default 1); filter: false leaves out Excel's filter arrows
export const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- the zip ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
async function squeeze(bytes) {
  try {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  } catch (e) { return null; } // an older browser: the file goes in as it is
}
// Fields of a zip record: [value, bytes] pairs, little-endian
const record = (...fields) => {
  const out = new Uint8Array(fields.reduce((a, f) => a + f[1], 0));
  let at = 0;
  for (const [v, n] of fields) for (let i = 0; i < n; i++) out[at++] = Math.floor(v / 256 ** i) & 255;
  return out;
};
export async function zip(files, now = new Date()) {
  const text = new TextEncoder(), body = [], list = [];
  const day = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  let at = 0;
  for (const [path, content] of files) {
    const name = text.encode(path), raw = text.encode(content), small = await squeeze(raw), data = small ?? raw;
    const same = [[0x0800, 2], [small ? 8 : 0, 2], [time, 2], [day, 2], [crc32(raw), 4], [data.length, 4], [raw.length, 4], [name.length, 2], [0, 2]];
    const head = record([0x04034b50, 4], [20, 2], ...same);
    list.push(record([0x02014b50, 4], [20, 2], [20, 2], ...same, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), name);
    body.push(head, name, data);
    at += head.length + name.length + data.length;
  }
  const size = list.reduce((a, x) => a + x.length, 0);
  const all = [...body, ...list, record([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])];
  const out = new Uint8Array(at + size + 22);
  let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

// ---------- the workbook ----------
const STYLES = `<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="0.000"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9ECF1"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFB4BAC5"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" indent="1"/></xf>
${['left" indent="1', 'right'].map(at => `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${at}" vertical="center" wrapText="1"/></xf>`).join('')}
${[1, 164, 2, 165, 14].map(n => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1" indent="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1" indent="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
// Places in cellXfs above. Text and its headings sit left with a little room, numbers and theirs right.
const STYLE = { text: 0, head: 1, headNumber: 2, 0: 3, 1: 4, 2: 5, 3: 6, date: 7, wrap: 8, bold: 9 };

export const letters = n => (n < 26 ? '' : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + n % 26); // 0 -> A, 26 -> AA
const serial = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? (Date.UTC(+m[1], m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 864e5 : null; };

export async function workbook(sheets) {
  const strings = new Map(), index = s => { if (!strings.has(s)) strings.set(s, strings.size); return strings.get(s); };
  let used = 0;
  const cell = (v, type, ref) => {
    if (v && typeof v === 'object') return cell(v.v, v.type, ref);
    if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '';
    const n = type === 'date' ? serial(v) : typeof v === 'number' ? v : null;
    if (n != null) return `<c r="${ref}" s="${STYLE[type] ?? 0}"><v>${n}</v></c>`;
    used++;
    return `<c r="${ref}" s="${['head', 'headNumber', 'wrap', 'bold'].includes(type) ? STYLE[type] : 0}" t="s"><v>${index(String(v))}</v></c>`;
  };
  const names = [];
  const pages = sheets.map(({ name, cols, rows, freeze = 1, filter = true }) => {
    // Excel allows 31 characters, none of []:*?/\ and no name twice
    let title = name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Sheet';
    for (let k = 2; names.some(x => x.toLowerCase() === title.toLowerCase()); k++) title = `${title.slice(0, 27)} (${k})`;
    names.push(title);
    const line = (cells, r, head) => {
      const tall = head && Math.max(...cells.map((c, i) => Math.ceil(String(c ?? '').length / Math.max(6, (cols[i]?.width ?? 11) - 2))));
      return `<row r="${r}"${head ? ` ht="${Math.min(5, Math.max(1, tall)) * 15 + 6}" customHeight="1"` : ''}>${cells.map((c, i) => { const type = cols[i]?.type ?? 'text'; return cell(c, !head ? type : typeof type === 'number' || type === 'date' ? 'headNumber' : 'head', letters(i) + r); }).join('')}</row>`;
    };
    const top = cols.some(c => c.label), body = rows.map((r, i) => (r.head ? line(r.head, i + 1 + top, true) : line(r, i + 1 + top, false)));
    const view = `<pane${freeze ? ` xSplit="${freeze}"` : ''} ySplit="1" topLeftCell="${letters(freeze)}2" activePane="${freeze ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>`;
    return `${XML}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"${names.length === 1 ? ' tabSelected="1"' : ''}>${top ? view : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>
<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? 11}" customWidth="1"/>`).join('')}</cols>
<sheetData>${top ? line(cols.map(c => c.label), 1, true) : ''}${body.join('')}</sheetData>${filter && top && rows.length ? `<autoFilter ref="A1:${letters(cols.length - 1)}${rows.length + 1}"/>` : ''}</worksheet>`;
  });
  return zip([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${pages.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook ${NS} xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${pages.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
<Relationship Id="rId${pages.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${pages.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ['xl/styles.xml', XML + STYLES],
    ['xl/sharedStrings.xml', `${XML}<sst ${NS} count="${used}" uniqueCount="${strings.size}">${[...strings.keys()].map(s => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`],
    ...pages.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x]),
  ]);
}
