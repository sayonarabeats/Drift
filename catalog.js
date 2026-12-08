// Catalogus: één gezamenlijke ingang tot alle muziekbronnen.
// De drift-engine praat alleen met deze laag en weet niets van Last.fm/Deezer/iTunes/MusicBrainz.
//
// Bronvolgorde
//   verwante artiesten : Last.fm (met sleutel) → Deezer "related" → MusicBrainz-tags
//   populariteit       : Last.fm luisteraars    → Deezer fans
//   land               : MusicBrainz
//   nummers + preview  : iTunes Search          → Deezer top-tracks
//   nummer-rangorde    : Last.fm top-tracks (met sleutel), anders iTunes-volgorde

import { cached } from './storage.js';
import { createLastfm } from './sources/lastfm.js';
import { deezer } from './sources/deezer.js';
import { itunes } from './sources/itunes.js';
import { musicbrainz } from './sources/musicbrainz.js';
import { artistKey, artistMatches, titleKey, yearOf, pickOne } from './util.js';

const DAY = 864e5;

// Synoniemgroepen voor genre-tags (kleine letters). De ingevoerde tag gaat altijd eerst.
const TAG_ALIASES = [
  ['nederhop', 'dutch hip hop', 'dutch hip-hop', 'dutch rap', 'nederlandse hiphop', 'nederrap'],
  ['hip hop', 'hip-hop', 'hiphop', 'rap'],
  ['drum and bass', 'drum & bass', 'drum n bass', 'dnb'],
  ['r&b', 'rnb', 'contemporary r&b'],
  ['afrobeats', 'afrobeat', 'afropop', 'afro'],
  ['uk garage', 'ukg', '2-step', '2 step'],
  ['lo-fi', 'lofi', 'lo-fi hip hop', 'lofi hip hop'],
  ['k-pop', 'kpop'],
  ['post-punk', 'post punk'],
  ['synthpop', 'synth-pop', 'synth pop'],
];
export function tagVariants(tag) {
  const t = String(tag).toLowerCase().trim();
  const g = TAG_ALIASES.find((grp) => grp.includes(t));
  return g ? [t, ...g.filter((x) => x !== t)].slice(0, 3) : [t];
}

export function createCatalog({ lastfmKey = '', storefront = 'NL' } = {}) {
  const lf = lastfmKey ? createLastfm(lastfmKey.trim()) : null;

  // Stroomonderbreker: na 3 fouten op rij een bron 60 s overslaan i.p.v. steeds op time-outs te wachten.
  const breakers = {};
  async function guard(src, fn) {
    const b = (breakers[src] ||= { fails: 0, until: 0 });
    if (b.until > Date.now()) throw new Error(`${src} temporarily skipped`);
    try {
      const v = await fn();
      b.fails = 0;
      return v;
    } catch (e) {
      if (++b.fails >= 3) {
        b.until = Date.now() + 60_000;
        b.fails = 0;
      }
      throw e;
    }
  }
  const warn = (src, e) => console.warn(`[drift] ${src}:`, e?.message || e);

  const node = (name, extra = {}) => ({ kind: 'artist', name, key: artistKey(name), ...extra });

  const lfInfo = (name) => cached('lf.info.' + artistKey(name), 7 * DAY, () => guard('lastfm', () => lf.artistInfo(name)));
  const dzArtist = (name, loose = false) =>
    cached(`dz.a.${loose ? 'l.' : ''}${artistKey(name)}`, 30 * DAY, () => guard('deezer', () => deezer.searchArtist(name, { loose })));
  const mbArtist = (name, loose = false) =>
    cached(`mb.a.${loose ? 'l.' : ''}${artistKey(name)}`, 60 * DAY, () => guard('musicbrainz', () => musicbrainz.searchArtist(name, { loose })));

  // ---------------- Startpunt ----------------
  async function resolveArtist(name) {
    if (lf) {
      try {
        const i = await lfInfo(name);
        if (i?.name) return node(i.name, { listeners: i.listeners, mbid: i.mbid, tags: i.tags });
      } catch (e) { warn('lastfm', e); }
    }
    try {
      const a = await dzArtist(name, true);
      if (a) return node(a.name, { dzId: a.id, fans: a.fans });
    } catch (e) { warn('deezer', e); }
    try {
      const m = await mbArtist(name, true);
      if (m) return node(m.name, { mbid: m.mbid, country: m.country, countryKnown: true, tags: m.tags });
    } catch (e) { warn('musicbrainz', e); }
    return null;
  }

  /** "Artist - Title" or free text → { artist, title } */
  async function findSong(text) {
    const parts = text.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
    try {
      const r = await guard('itunes', () => itunes.searchSongs(text, storefront, 5));
      if (r[0]) return { artist: r[0].artist, title: r[0].title };
    } catch (e) { warn('itunes', e); }
    try {
      const r = await guard('deezer', () => deezer.searchTrack(text));
      if (r[0]) return { artist: r[0].artist, title: r[0].title };
    } catch (e) { warn('deezer', e); }
    return null;
  }

  /** Alleen met Last.fm: verwante nummers → artiest-knopen met voorkeurstitels. */
  async function similarTrackNodes(artist, title) {
    if (!lf) return [];
    try {
      const list = await cached(`lf.st.${artistKey(artist)}.${titleKey(title)}`, 7 * DAY, () => guard('lastfm', () => lf.similarTracks(artist, title, 60)));
      const byArtist = new Map();
      for (const t of list) {
        const k = artistKey(t.artist);
        if (!k) continue;
        if (!byArtist.has(k)) byArtist.set(k, node(t.artist, { score: t.match, preferTitles: [] }));
        byArtist.get(k).preferTitles.push(titleKey(t.title));
      }
      return [...byArtist.values()].map((n, i) => ({ ...n, rank: i }));
    } catch (e) {
      warn('lastfm', e);
      return [];
    }
  }

  // ---------------- Tags ----------------
  async function artistTags(n) {
    if (n.tags?.length) return n.tags;
    if (lf) {
      try {
        n.tags = await cached('lf.tags.' + n.key, 14 * DAY, () => guard('lastfm', () => lf.topTags(n.name)));
        if (n.tags.length) return n.tags;
      } catch (e) { warn('lastfm', e); }
    }
    try {
      const m = await mbArtist(n.name);
      n.tags = m?.tags || [];
      if (m) { n.country = m.country; n.countryKnown = true; }
    } catch (e) { warn('musicbrainz', e); n.tags = []; }
    return n.tags;
  }

  async function tagArtists(tag, page = 1) {
    if (lf) {
      try {
        const list = await cached(`lf.tag.${tag}.${page}`, 7 * DAY, () => guard('lastfm', () => lf.tagArtists(tag, page, 50)));
        if (list.length) return list.map((a, i) => node(a.name, { mbid: a.mbid, rank: i, score: 1 - i / list.length }));
      } catch (e) { warn('lastfm', e); }
    }
    try {
      const list = await cached(`mb.tag.${tag}.${page}`, 7 * DAY, () => guard('musicbrainz', () => musicbrainz.tagArtists(tag, (page - 1) * 50, 50)));
      return list.map((a, i) =>
        node(a.name, { mbid: a.mbid, country: a.country, countryKnown: true, tags: a.tags, rank: i, score: 1 - i / Math.max(1, list.length) })
      );
    } catch (e) {
      warn('musicbrainz', e);
      return [];
    }
  }

  /**
   * Startpool voor een genre-tag. Tags zijn rommelig (nederhop vs. dutch hip hop vs. dutch rap),
   * zeker in MusicBrainz. Daarom: tot 3 synoniemen ophalen en ritsend samenvoegen.
   */
  async function tagPool(tag, page = 1) {
    const variants = tagVariants(tag);
    const lists = [];
    for (const v of variants) {
      const list = await tagArtists(v, page);
      if (list.length) lists.push(list);
      if (lf && lists.flat().length >= 40) break; // Last.fm heeft meestal genoeg aan één tag
    }
    const seen = new Set();
    const pool = [];
    for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) {
      for (const l of lists) {
        const a = l[i];
        if (a && !seen.has(a.key)) { seen.add(a.key); pool.push(a); }
      }
    }
    return pool.map((a, i) => ({ ...a, rank: i, score: 1 - i / Math.max(1, pool.length) }));
  }

  // ---------------- Verwante artiesten ----------------
  async function similar(n) {
    if (n.kind === 'tag') return n.pool || [];
    if (n.override?.length) return n.override;

    if (lf) {
      try {
        const list = await cached('lf.sim.' + n.key, 7 * DAY, () => guard('lastfm', () => lf.similarArtists(n.name, 100)));
        if (list.length) return list.map((a, i) => node(a.name, { mbid: a.mbid, score: a.match, rank: i }));
      } catch (e) { warn('lastfm', e); }
    }

    try {
      if (!n.dzId) {
        const a = await dzArtist(n.name);
        if (a) { n.dzId = a.id; if (n.fans == null) n.fans = a.fans; }
      }
      if (n.dzId) {
        const rel = await cached('dz.rel.' + n.dzId, 7 * DAY, () => guard('deezer', () => deezer.related(n.dzId)));
        if (rel.length) return rel.map((a, i) => node(a.name, { dzId: a.id, fans: a.fans, rank: i, score: 1 - i / rel.length }));
      }
    } catch (e) { warn('deezer', e); }

    // Laatste redmiddel: artiesten met dezelfde MusicBrainz-tag.
    const tags = await artistTags(n);
    if (!tags.length) return [];
    return tagArtists(pickOne(tags.slice(0, 3)), 1);
  }

  // ---------------- Populariteit & land ----------------
  async function popularity(n) {
    if (n.listeners != null) return { listeners: n.listeners };
    if (lf) {
      try {
        const i = await lfInfo(n.name);
        n.listeners = i.listeners;
        if (!n.tags?.length) n.tags = i.tags;
        return { listeners: i.listeners };
      } catch (e) { warn('lastfm', e); }
    }
    if (n.fans != null) return { fans: n.fans };
    try {
      const a = await dzArtist(n.name);
      if (a) { n.dzId ||= a.id; n.fans = a.fans; return { fans: a.fans }; }
    } catch (e) { warn('deezer', e); }
    return null;
  }

  async function country(n) {
    if (n.countryKnown) return n.country || null;
    try {
      const m = await mbArtist(n.name);
      n.country = m?.country || null;
      if (m?.tags?.length && !n.tags?.length) n.tags = m.tags;
    } catch (e) {
      warn('musicbrainz', e);
      n.country = null;
    }
    n.countryKnown = true;
    return n.country;
  }

  // ---------------- Nummers ----------------
  /** Voeg versies van hetzelfde nummer samen; jaartal = vroegste release (tegen remaster-jaartallen). */
  function mergeByTitle(list) {
    const map = new Map();
    list.forEach((s, order) => {
      const k = titleKey(s.title);
      if (!k) return;
      const prev = map.get(k);
      if (!prev) return map.set(k, { ...s, tkey: k, order });
      if (s.year && (!prev.year || s.year < prev.year)) prev.year = s.year;
      if (!prev.preview && s.preview) Object.assign(prev, { preview: s.preview, artwork: prev.artwork || s.artwork, url: prev.url || s.url });
    });
    return [...map.values()];
  }

  async function tracks(n, { needYear = false } = {}) {
    let list = [];
    try {
      const raw = await cached(`it.${storefront}.${n.key}`, 2 * DAY, () => guard('itunes', () => itunes.artistSongs(n.name, storefront)), { persist: false });
      list = mergeByTitle(raw.filter((s) => artistMatches(s.artist, n.name)));
    } catch (e) { warn('itunes', e); }

    if (!list.length) {
      try {
        const id = n.dzId || (await dzArtist(n.name))?.id;
        if (id) {
          n.dzId = id;
          const top = await cached('dz.top.' + id, DAY, () => guard('deezer', () => deezer.topTracks(id)), { persist: false });
          list = mergeByTitle(top.filter((t) => artistMatches(t.artist, n.name)));
          if (needYear) {
            await Promise.all(
              list.slice(0, 12).map(async (t) => {
                if (!t.albumId) return;
                try {
                  t.year = yearOf(await cached('dz.al.' + t.albumId, 90 * DAY, () => guard('deezer', () => deezer.albumDate(t.albumId))));
                } catch { /* jaartal onbekend */ }
              })
            );
          }
        }
      } catch (e) { warn('deezer', e); }
    }

    // Rangorde naar echte populariteit als Last.fm beschikbaar is.
    if (lf && list.length > 1) {
      try {
        const top = await cached('lf.top.' + n.key, 7 * DAY, () => guard('lastfm', () => lf.topTracks(n.name, 50)));
        const rank = new Map(top.map((t, i) => [titleKey(t), i]));
        list.sort((a, b) => (rank.get(a.tkey) ?? 500 + a.order) - (rank.get(b.tkey) ?? 500 + b.order));
      } catch (e) { warn('lastfm', e); }
    }
    return list;
  }

  return {
    mode: lf ? 'lastfm' : 'open',
    hasLastfm: !!lf,
    resolveArtist,
    findSong,
    similarTrackNodes,
    similar,
    artistTags,
    tagArtists,
    tagPool,
    popularity,
    country,
    tracks,
    validateLastfm: () => (lf ? lf.validate() : Promise.reject(new Error('No key'))),
  };
}
