// Kleine, afhankelijkheidsvrije hulpfuncties.

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const arr = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Normaliseer tekst voor vergelijken: kleine letters, geen accenten, alleen letters/cijfers. */
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function artistKey(name) {
  return norm(name).replace(/^the /, '');
}

// Haakjes-toevoegingen die géén ander nummer maken (remaster, mono, feat. ...)
const KEEP = /\b(live|acoustic|instrumental|remix|mix|karaoke|demo|unplugged|session|cover)\b/i;
const NOISE = /\b(remaster(ed)?|version|mono|stereo|deluxe|bonus|feat|ft|featuring|with|from|single|radio edit|expanded|anniversary)\b/i;
const isNoise = (s) => NOISE.test(s) && !KEEP.test(s);

/** Titel zonder ruis als "(2011 Remaster)" of "- Mono", voor ontdubbelen. */
export function cleanTitle(t) {
  let s = String(t || '');
  s = s.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner) => (isNoise(inner) ? '' : m));
  s = s.replace(/\s+[-–]\s+(.*)$/, (m, tail) => (isNoise(tail) ? '' : m));
  return s.trim() || String(t || '').trim();
}

export const titleKey = (title) => norm(cleanTitle(title));
export const trackKey = (artist, title) => `${artistKey(artist)}::${titleKey(title)}`;

/** Is `credited` (zoals de winkel hem noemt) dezelfde hoofdartiest als `name`? */
export function artistMatches(credited, name) {
  const N = artistKey(name);
  if (!N) return false;
  if (artistKey(credited) === N) return true;
  const first = String(credited || '').split(/\s*(?:,|&|\+|\/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bx\b|\band\b|\bvs\.?)\s*/i)[0];
  return artistKey(first) === N;
}

export const yearOf = (d) => {
  const y = parseInt(String(d || '').slice(0, 4), 10);
  return Number.isFinite(y) && y > 1800 ? y : null;
};

export const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
export const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

export function weightedIndex(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return Math.floor(Math.random() * weights.length);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtNum(n) {
  if (n == null) return '';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '') + 'M';
  if (n >= 1e3) return Math.round(n / 1e3) + 'k';
  return String(n);
}
