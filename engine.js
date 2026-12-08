// De "anti-loop" kettingreactie.
//
//   startpunt → verwante artiesten → filters → gewogen willekeurige keuze → nieuw startpunt → …
//
// Het drift-niveau bepaalt vier knoppen:
//   venster  : uit welk deel van de gelijkenislijst gekozen wordt (top-6 … staart van de lijst)
//   bias     : hoe sterk de keuze naar de best passende kandidaten trekt (positief) of juist ervan weg (negatief)
//   anker    : kans dat de volgende stap terugkeert naar de kern (startpunt + eerste stappen) i.p.v. door te lopen
//   sprongen : stille tussenstappen per nummer, plus kans op een "tag-sprong" naar een zijgenre
//
// Niveau 1 is daardoor bijna een genre-radio: steeds vanuit de kern, alleen de meest verwante buren.

import { trackKey, titleKey, randInt, pickOne, weightedIndex } from './util.js';
import { fameTier, passesFame, passesCountry, passesEra, eraRange, excludedByTags } from './filters.js';

export const DRIFT_LEVELS = {
  1: { name: 'Close', desc: 'Stays near your starting point: only the most closely related artists, always returning to the core. Perfect for digging deep into one genre.',
       top: 6, bias: 2.5, anchor: 0.75, core: 4, hops: [1, 1], tagJump: 0, trackDepth: 4, sameArtist: 0.2 },
  2: { name: 'Side paths', desc: 'Closely related, with the occasional side street. The genre stays recognisable.',
       top: 12, bias: 1.4, anchor: 0.4, core: 8, hops: [1, 1], tagJump: 0, trackDepth: 6, sameArtist: 0.08 },
  3: { name: 'Wander', desc: 'Each step may land a little further from home. After 25 tracks you end up somewhere else.',
       frac: [0, 0.5], bias: 0.5, anchor: 0.12, core: 12, hops: [1, 1], tagJump: 0.06, trackDepth: 10, sameArtist: 0 },
  4: { name: 'Get lost', desc: 'Deliberately picks less obvious neighbours and sometimes jumps to a side genre via a tag.',
       frac: [0.15, 0.8], bias: 0, anchor: 0, core: 0, hops: [1, 2], tagJump: 0.15, trackDepth: 20, sameArtist: 0 },
  5: { name: 'Free fall', desc: 'Several hops per track, deep side paths and tag jumps: far outside your comfort zone.',
       frac: [0.35, 1], bias: -0.7, anchor: 0, core: 0, hops: [2, 3], tagJump: 0.3, trackDepth: 40, sameArtist: 0 },
};

const BLOCKED_NAMES = /^(various artists|verschillende artiesten|\[unknown\]|unknown artist|anonymous)$/i;

export function windowed(list, cfg) {
  const n = list.length;
  if (!n) return [];
  let s, e;
  if (cfg.top) {
    s = 0;
    e = Math.min(n, cfg.top);
  } else {
    s = Math.floor(cfg.frac[0] * n);
    e = Math.max(s + 1, Math.ceil(cfg.frac[1] * n));
    if (e - s < 3) s = Math.max(0, e - 3);
  }
  return list.slice(s, e);
}

export function choose(list, cfg) {
  const L = list.length;
  const w = list.map((_, i) => (cfg.bias > 0 ? Math.pow(L - i, cfg.bias) : cfg.bias < 0 ? Math.pow(i + 1, -cfg.bias) : 1));
  return list[weightedIndex(w)];
}

/**
 * Asynchrone generator. Levert gebeurtenissen:
 *   {type:'status', text} · {type:'node', node, role:'seed'|'bridge', reason?} · {type:'track', track} · {type:'done', count, target}
 *
 * opts: { seed:{type,text}, filters, catalog, memory:{on, blockArtists, days, history}, target, signal }
 */
export async function* drift({ seed, filters, catalog, memory, target = 25, signal }) {
  const level = Math.min(5, Math.max(1, +filters.drift || 3));
  const cfg = DRIFT_LEVELS[level];
  const range = eraRange(filters.era);
  const exclude = filters.exclude || [];
  const mem = memory || { on: false };

  const visited = new Set(); // artiesten die al een nummer leverden of zijn afgewezen
  const bridged = new Set(); // tussenstappen (mogen later nog wel een nummer leveren)
  const usedTracks = new Set();
  const perArtist = new Map();
  let produced = 0;

  // Na een mislukte eerste ronde wordt het artiest-geheugen versoepeld: bekende artiesten mogen dan
  // terugkomen, maar nooit met een nummer dat al eerder voorbijkwam.
  let relaxed = false;
  const blockedArtist = (k) => !relaxed && mem.on && mem.blockArtists && mem.history.has('artists', k, mem.days);
  const blockedTrack = (k) => mem.on && mem.history.has('tracks', k, mem.days);

  // ---------- startpunt ----------
  yield { type: 'status', text: 'Finding your starting point…' };
  let start;
  const text = seed.text.trim();
  if (seed.type === 'tag') {
    const tag = text.toLowerCase().replace(/^#/, '');
    const page = level >= 4 ? randInt(1, 2) : 1;
    const getPool = (pg) => (catalog.tagPool ? catalog.tagPool(tag, pg) : catalog.tagArtists(tag, pg));
    let pool = await getPool(page);
    if (!pool.length && page > 1) pool = await getPool(1);
    if (!pool.length) throw new Error(`No artists found for tag "${tag}".`);
    start = { kind: 'tag', tag, name: '#' + tag, key: 'tag:' + tag, pool };
  } else if (seed.type === 'track') {
    const song = await catalog.findSong(text);
    if (!song) throw new Error('Couldn\'t find that track. Try "Artist – Title".');
    start = await catalog.resolveArtist(song.artist);
    if (!start) throw new Error(`Artist "${song.artist}" not found.`);
    usedTracks.add(trackKey(start.name, song.title));
    const override = await catalog.similarTrackNodes(start.name, song.title);
    if (override.length >= 3) start.override = override;
    start.seedTitle = song.title;
  } else {
    start = await catalog.resolveArtist(text);
    if (!start) throw new Error(`Artist "${text}" not found.`);
  }
  visited.add(start.key);
  yield { type: 'node', node: start, role: 'seed' };

  // ---------- helpers ----------
  /** Ruwe buren (gelijkenis of, soms, een tag-sprong). Nog niet gefilterd op bezocht/geheugen. */
  async function neighbours(n) {
    let list;
    if (n.kind === 'artist' && cfg.tagJump && Math.random() < cfg.tagJump) {
      const tags = await catalog.artistTags(n);
      if (tags.length > 1) {
        // hoe hoger de drift, hoe verder naar achteren in de taglijst (zijgenres)
        const from = Math.min(tags.length - 1, level >= 5 ? 2 : 1);
        const tag = tags[randInt(from, Math.min(tags.length - 1, from + 5))];
        list = await catalog.tagArtists(tag, level >= 5 ? randInt(1, 2) : 1);
        list.forEach((c) => (c.viaTag = tag));
      }
    }
    if (!list?.length) list = await catalog.similar(n);
    return list.filter((c) => c.key && c.key !== n.key && !BLOCKED_NAMES.test(c.name));
  }

  /** Filtercheck met wat al gratis bekend is (Deezer-fans, MusicBrainz-land). Onbekend = misschien. */
  function maybePasses(c) {
    if (filters.fame && filters.fame !== 'all') {
      const p = c.listeners != null ? { listeners: c.listeners } : c.fans != null ? { fans: c.fans } : null;
      if (p && !passesFame(fameTier(p), filters.fame)) return false;
    }
    if (filters.country && c.countryKnown && !passesCountry(c.country, filters.country)) return false;
    return true;
  }

  async function rejection(n) {
    if (filters.fame && filters.fame !== 'all') {
      n.tier = fameTier(await catalog.popularity(n));
      if (!passesFame(n.tier, filters.fame)) return n.tier === 'mainstream' ? 'too mainstream' : 'not niche enough';
    }
    if (filters.country) {
      const c = await catalog.country(n);
      if (!passesCountry(c, filters.country)) return c ? `country: ${c}` : 'country unknown';
    }
    return null;
  }

  async function pickTrack(n) {
    const songs = await catalog.tracks(n, { needYear: !!range });
    let pool = songs.filter((s) => {
      s.key = trackKey(n.name, s.title);
      return !usedTracks.has(s.key) && !blockedTrack(s.key) && !excludedByTags(s, exclude) && passesEra(s.year, range);
    });
    if (!pool.length) return null;
    if (n.preferTitles?.length) {
      const m = pool.find((s) => n.preferTitles.includes(s.tkey || titleKey(s.title)));
      if (m && (m.preview || !pool.some((s) => s.preview))) return m;
    }
    const playable = pool.filter((s) => s.preview);
    if (playable.length) pool = playable;
    pool = pool.slice(0, cfg.trackDepth);
    const w = pool.map((_, i) => (level <= 2 ? Math.pow(pool.length - i, 1.3) : 1));
    return pool[weightedIndex(w)];
  }

  function toTrack(song, n) {
    return {
      id: song.key,
      artist: n.name,
      title: song.title,
      album: song.album || '',
      year: song.year || null,
      artwork: song.artwork || null,
      preview: song.preview || null,
      url: song.url || null,
      durationMs: song.durationMs || 0,
      source: song.source,
      via: n.via || null,
      viaTag: n.viaTag || null,
      tier: n.tier || null,
      country: n.country || null,
      artistKey: n.key,
      drift: level,
    };
  }

  // ---------- de ketting ----------
  const chain = [start];
  let current = start;
  let attempts = 0;
  const maxAttempts = target * 12;

  while (produced < target && attempts++ < maxAttempts) {
    if (signal?.aborted) return;
    if (!relaxed && mem.on && mem.blockArtists && attempts > target * 5 && produced < target) {
      relaxed = true;
      yield { type: 'status', text: 'Few new artists left here — allowing familiar artists with unheard tracks…' };
    }

    // 1) terug naar de kern?
    if (cfg.anchor && chain.length > 1 && Math.random() < cfg.anchor) current = pickOne(chain.slice(0, cfg.core));

    // 2) op lage drift soms een tweede nummer van een kernartiest
    if (cfg.sameArtist && current.kind === 'artist' && current !== start && perArtist.get(current.key) === 1 && Math.random() < cfg.sameArtist) {
      const s = await pickTrack(current);
      if (s) {
        usedTracks.add(s.key);
        perArtist.set(current.key, 2);
        produced++;
        yield { type: 'track', track: toTrack(s, current) };
        continue;
      }
    }

    // 3) één of meer sprongen. Tussenstappen mogen door al gebruikte of "geheugen"-artiesten lopen;
    //    alleen de laatste stap moet op een nieuwe artiest landen. Zo loopt de ketting nooit vast
    //    als de directe buren al gehoord zijn (Deezer geeft er maar 20 per artiest).
    const hops = randInt(cfg.hops[0], cfg.hops[1]);
    const stepSeen = new Set([current.key]);
    let from = current, next = null, detours = 0;
    for (let h = 0; h < hops + detours; h++) {
      yield { type: 'status', text: `Exploring neighbours of ${from.name}…` };
      const raw = await neighbours(from);
      if (signal?.aborted) return;
      const last = h === hops + detours - 1;
      const fresh = raw.filter((c) => !visited.has(c.key) && !blockedArtist(c.key) && (last || !bridged.has(c.key)));
      if (fresh.length) {
        let pool = fresh;
        if (last) {
          const good = fresh.filter(maybePasses);
          if (good.length) pool = good;
        }
        const pick = choose(windowed(pool, cfg), cfg);
        pick.via = from.name;
        if (last) { next = pick; break; }
        bridged.add(pick.key);
        stepSeen.add(pick.key);
        yield { type: 'node', node: pick, role: 'bridge', reason: 'stepping stone' };
        from = pick;
        continue;
      }
      // geen nieuwe buren: loop via een bekende buur verder (max. 4 omwegen)
      const walk = raw.filter((c) => !stepSeen.has(c.key));
      if (!walk.length || detours >= 4) break;
      const via = choose(windowed(walk, cfg), cfg);
      stepSeen.add(via.key);
      from = via;
      detours++;
    }
    if (!next) {
      yield { type: 'status', text: 'Dead end — backtracking to an earlier turn…' };
      current = pickOne(chain);
      continue;
    }
    visited.add(next.key);

    // 4) artiest-filters; afgewezen artiesten dienen als brug om verder te lopen
    yield { type: 'status', text: `Checking ${next.name}…` };
    const why = await rejection(next);
    if (signal?.aborted) return;
    chain.push(next);
    current = next;
    if (why) {
      yield { type: 'node', node: next, role: 'bridge', reason: why };
      continue;
    }

    // 5) nummer kiezen
    const s = await pickTrack(next);
    if (signal?.aborted) return;
    if (!s) {
      yield { type: 'node', node: next, role: 'bridge', reason: 'no matching track' };
      continue;
    }
    usedTracks.add(s.key);
    perArtist.set(next.key, 1);
    produced++;
    yield { type: 'track', track: toTrack(s, next) };
  }

  yield { type: 'done', count: produced, target };
}

