// Filterdefinities en -predicaten. Puur (geen DOM, geen netwerk) zodat ze los te testen zijn.

// ---------- Bekendheid-rem ----------
export const FAME_OPTIONS = [
  ['all', 'All'],
  ['mid', 'Lesser known'],
  ['underground', 'Hidden gems'],
];

// Grenzen per bron. Last.fm = unieke luisteraars, Deezer = fans.
const TIERS = {
  listeners: { mainstream: 1_000_000, underground: 100_000 },
  fans: { mainstream: 500_000, underground: 25_000 },
};

export function fameTier(p) {
  if (!p) return null;
  const [kind, val] = p.listeners != null ? ['listeners', p.listeners] : p.fans != null ? ['fans', p.fans] : [null, null];
  if (!kind) return null;
  if (val >= TIERS[kind].mainstream) return 'mainstream';
  if (val < TIERS[kind].underground) return 'underground';
  return 'mid';
}

export function passesFame(tier, setting) {
  if (!setting || setting === 'all' || !tier) return true; // onbekend = voordeel van de twijfel
  if (setting === 'mid') return tier !== 'mainstream';
  if (setting === 'underground') return tier === 'underground';
  return true;
}

// ---------- Tijdperk ----------
const NOW = new Date().getFullYear();
export const ERA_PRESETS = [
  ['all', 'Any time', null, null],
  ['1950s', '1950s', 1950, 1959],
  ['1960s', '1960s', 1960, 1969],
  ['1970s', '1970s', 1970, 1979],
  ['1980s', '1980s', 1980, 1989],
  ['1990s', '1990s', 1990, 1999],
  ['2000s', '2000s', 2000, 2009],
  ['2010s', '2010s', 2010, 2019],
  ['2020s', '2020 – now', 2020, NOW],
  ['recent', 'Last 2 years', NOW - 1, NOW],
  ['custom', 'Custom range…', null, null],
];

export function eraRange(era) {
  if (!era || era.preset === 'all') return null;
  if (era.preset === 'custom') {
    const from = +era.from || 1900, to = +era.to || NOW;
    return { from: Math.min(from, to), to: Math.max(from, to) };
  }
  const p = ERA_PRESETS.find((x) => x[0] === era.preset);
  return p && p[2] ? { from: p[2], to: p[3] } : null;
}

export function passesEra(year, range) {
  if (!range) return true;
  if (!year) return false;
  return year >= range.from && year <= range.to;
}

// ---------- Uitsluit-tags ----------
export const EXCLUDE_TAGS = {
  live: {
    label: 'Live versions',
    title: /[([-–]\s*live\b|\blive (at|from|in|on|session|version|recording|edit)\b|\(live\)|\[live\]/i,
    album: /\blive (at|in|from|on)\b|\(live\)|\blive!?$|^live\b/i,
  },
  remix: { label: 'Remixes', title: /\bremix(ed)?\b|\brmx\b|\b(club|extended|dub|radio|vip) mix\b|\bre-?edit\b|\brework\b/i, album: /\bremix(es)?\b/i },
  acoustic: { label: 'Acoustic versions', title: /\bacoustic\b|\bunplugged\b|\bstripped\b/i, album: /\bacoustic\b|\bunplugged\b/i },
  karaoke: {
    label: 'Karaoke & covers',
    title: /\bkaraoke\b|originally performed|in the style of|backing track|made famous/i,
    album: /\bkaraoke\b/i,
    artist: /\bkaraoke\b|tribute|cover band/i,
  },
  instrumental: { label: 'Instrumentals', title: /\binstrumental\b/i, album: /\binstrumentals?\b/i },
  demo: { label: 'Demos', title: /\bdemo\b/i, album: /\bdemos\b/i },
};

export function excludedByTags(song, tags = []) {
  return tags.some((t) => {
    const r = EXCLUDE_TAGS[t];
    if (!r) return false;
    return (r.title && r.title.test(song.title || '')) || (r.album && r.album.test(song.album || '')) || (r.artist && r.artist.test(song.artist || ''));
  });
}

// ---------- Land / regio (MusicBrainz ISO 3166-1-codes) ----------
export const REGIONS = {
  benelux: ['Benelux', ['NL', 'BE', 'LU']],
  uki: ['UK & Ireland', ['GB', 'IE']],
  nordic: ['Nordics', ['SE', 'NO', 'DK', 'FI', 'IS', 'FO', 'GL']],
  dach: ['German-speaking', ['DE', 'AT', 'CH']],
  south: ['Southern Europe', ['ES', 'PT', 'IT', 'GR', 'MT', 'CY']],
  east: ['Eastern Europe', ['PL', 'CZ', 'SK', 'HU', 'RO', 'BG', 'UA', 'RU', 'BY', 'RS', 'HR', 'SI', 'BA', 'MK', 'AL', 'EE', 'LV', 'LT', 'MD', 'GE', 'AM']],
  northam: ['North America', ['US', 'CA']],
  latam: ['Latin America & Caribbean', ['MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'VE', 'UY', 'PY', 'BO', 'EC', 'CU', 'PR', 'JM', 'DO', 'HT', 'TT', 'GT', 'CR', 'PA', 'SV', 'HN', 'NI']],
  africa: ['Sub-Saharan Africa', ['NG', 'GH', 'ML', 'SN', 'CI', 'CM', 'CD', 'CG', 'KE', 'TZ', 'UG', 'ET', 'ZA', 'ZW', 'ZM', 'MZ', 'AO', 'BJ', 'BF', 'NE', 'GN', 'SL', 'LR', 'CV', 'MG', 'RW', 'SD', 'GM', 'TG', 'MW', 'NA', 'BW']],
  mena: ['North Africa & Middle East', ['MA', 'DZ', 'TN', 'LY', 'EG', 'TR', 'IR', 'IQ', 'SY', 'LB', 'IL', 'PS', 'JO', 'SA', 'AE', 'KW', 'QA', 'YE', 'OM']],
  eastasia: ['East Asia', ['JP', 'KR', 'CN', 'TW', 'HK', 'MN']],
  seasia: ['Southeast Asia', ['TH', 'VN', 'ID', 'MY', 'PH', 'SG', 'KH', 'LA', 'MM']],
  southasia: ['South Asia', ['IN', 'PK', 'BD', 'LK', 'NP']],
  oceania: ['Oceania', ['AU', 'NZ']],
};

export const COUNTRIES = [
  ['NL', 'Netherlands'], ['BE', 'Belgium'], ['GB', 'United Kingdom'], ['IE', 'Ireland'], ['US', 'United States'], ['CA', 'Canada'],
  ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['PT', 'Portugal'], ['IT', 'Italy'], ['GR', 'Greece'],
  ['SE', 'Sweden'], ['NO', 'Norway'], ['DK', 'Denmark'], ['FI', 'Finland'], ['IS', 'Iceland'], ['PL', 'Poland'],
  ['UA', 'Ukraine'], ['RU', 'Russia'], ['TR', 'Turkey'], ['JP', 'Japan'], ['KR', 'South Korea'], ['CN', 'China'], ['TW', 'Taiwan'],
  ['TH', 'Thailand'], ['ID', 'Indonesia'], ['IN', 'India'], ['AU', 'Australia'], ['NZ', 'New Zealand'], ['BR', 'Brazil'],
  ['AR', 'Argentina'], ['MX', 'Mexico'], ['CO', 'Colombia'], ['CU', 'Cuba'], ['JM', 'Jamaica'], ['NG', 'Nigeria'], ['GH', 'Ghana'],
  ['ML', 'Mali'], ['SN', 'Senegal'], ['ET', 'Ethiopia'], ['ZA', 'South Africa'], ['MA', 'Morocco'], ['EG', 'Egypt'], ['IR', 'Iran'], ['IL', 'Israel'],
];

/** value: '' (alle), 'r:benelux', 'c:NL' */
export function countryCodes(value) {
  if (!value) return null;
  const [type, id] = value.split(':');
  if (type === 'r') return REGIONS[id]?.[1] || null;
  if (type === 'c') return [id];
  return null;
}

export function countryLabel(value) {
  if (!value) return '';
  const [type, id] = value.split(':');
  if (type === 'r') return REGIONS[id]?.[0] || id;
  return COUNTRIES.find((c) => c[0] === id)?.[1] || id;
}

export function passesCountry(code, value) {
  const codes = countryCodes(value);
  if (!codes) return true;
  return !!code && codes.includes(code);
}
