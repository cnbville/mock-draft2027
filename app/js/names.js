// Names the way people type them: no capitals, accents, dots or apostrophes, so "tj moore" finds T.J. Moore and "treydez" Trey'Dez Green.
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[.'’‘ʻʼ`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const words = s => norm(s).replace(/\b([a-z]) (?=[a-z]\b)/g, '$1').split(' ').filter(Boolean);      // "c j stroud" is "cj stroud"

// A filter for a search field: every word typed must start a word of the text, or the whole must be in it with the spaces left out
// ("trey dez", "o neal").
export function matcher(q) {
  const typed = words(q), all = typed.join('');
  return text => {
    const w = words(text);
    return typed.every(t => w.some(x => x.startsWith(t))) || w.join('').includes(all);
  };
}
