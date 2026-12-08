// Kwaliteitstest: echte app-code (catalog + sources + engine + filters), gesimuleerd netwerk.
// Wereld: Nederlandse hiphop (nieuw + oud), Vlaams, Frans, UK en US rap, met realistische rommel.

// ---------- browser-globals ----------
const ls = new Map();
globalThis.localStorage = {
  getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k),
  key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; },
};
globalThis.window = globalThis;
const stats = { deezer: 0, itunes: 0, mb: 0, itunesFail: 0, deezerFail: 0 };

// ---------- de wereld ----------
const W = {};
function add(names, scene, country, fansBase, tags) {
  names.forEach((n, i) => (W[n] = { name: n, scene, country, fans: Math.round(fansBase * Math.pow(0.82, i)), tags }));
}
add(['Boef', 'Frenna', 'Lil Kleine', 'Ronnie Flex', 'Josylvio', 'Lijpe', 'Sevn Alias', 'Bizzey', 'Jonna Fraser', 'Kevin', 'Mula B', 'JoeyAK', 'Broederliefde', 'Ares', 'Hef', 'Bokoesam', 'Jiggy Djé', 'Kempi', 'Idaly', 'Cho', 'Ismo', 'Chivv', 'Murda', 'Yssi SB', 'Bollebof', 'Mr. Polska', '3robi', 'Zefanio', 'Poke', 'Henkie T'],
  'nl-new', 'NL', 650000, ['nederhop', 'hip hop', 'dutch hip hop']);
add(['Kraantje Pappie', 'Typhoon', 'Fresku', 'Gers Pardoel', 'Lange Frans', 'Opgezwolle', 'Extince', 'Def P', 'Brainpower', 'Jebroer', 'Sef', 'Blaxtar', 'Pete Philly', 'Rico & Sticks', 'Great Minds'],
  'nl-old', 'NL', 300000, ['dutch hip hop', 'hip hop', 'dutch rap']);
add(['Zwangere Guy', 'Stikstof', 'Coely', 'Hamza', 'Damso', 'Frank Ocean BE dummy'].slice(0, 5), 'be', 'BE', 400000, ['belgian hip hop', 'hip hop']);
add(['Ninho', 'SCH', 'Jul', 'PNL', 'Booba'], 'fr', 'FR', 3000000, ['french rap', 'hip hop']);
add(['Central Cee', 'Headie One', 'Dave', 'Stormzy', 'Aitch'], 'uk', 'GB', 5000000, ['uk drill', 'grime', 'hip hop']);
add(['Drake', 'Future', '21 Savage', 'Kendrick Lamar', 'Travis Scott'], 'us', 'US', 30000000, ['hip hop', 'trap']);
W['Yssi SB'].fans = 14000; W['Bollebof'].fans = 9000; W['Stikstof'].fans = 18000; W['Great Minds'].fans = 4000; W['Blaxtar'].fans = 21000;
W['Murda'].country = null; // MusicBrainz kent geen land
// MusicBrainz-tags zijn inconsistent: nieuwe school heeft vaak alleen 'dutch rap' of 'nederhop'
Object.values(W).filter((a) => a.scene === 'nl-new').forEach((a, i) => (a.mbTags = i % 2 ? ['nederhop', 'trap'] : ['dutch rap', 'hip hop']));
Object.values(W).filter((a) => a.scene !== 'nl-new').forEach((a) => (a.mbTags = a.tags));

const DIST = { 'nl-new': { 'nl-new': 0, 'nl-old': 1, be: 1.4, fr: 2.2, uk: 2.3, us: 2.6 }, 'nl-old': { 'nl-old': 0, 'nl-new': 1, be: 1.3, fr: 2.4, uk: 2.5, us: 2.7 },
  be: { be: 0, 'nl-new': 1.4, 'nl-old': 1.3, fr: 1, uk: 2, us: 2.2 }, fr: { fr: 0, be: 1, 'nl-new': 2.2, 'nl-old': 2.4, uk: 1.6, us: 1.6 },
  uk: { uk: 0, us: 1, fr: 1.6, be: 2, 'nl-new': 2.3, 'nl-old': 2.5 }, us: { us: 0, uk: 1, fr: 1.6, be: 2.2, 'nl-new': 2.6, 'nl-old': 2.7 } };
let seedRnd = 7; const rnd = () => ((seedRnd = (seedRnd * 16807) % 2147483647) / 2147483647);
const idOf = (n) => Object.keys(W).indexOf(n) + 1000;
const byId = (id) => Object.values(W)[id - 1000];
function related(a) {
  return Object.values(W).filter((b) => b !== a)
    .map((b) => ({ b, s: Math.exp(-DIST[a.scene][b.scene] * 1.4) * (0.7 + 0.3 * rnd()) + Math.log10(b.fans) * 0.01 }))
    .sort((x, y) => y.s - x.s).slice(0, 20).map(({ b }) => b);
}
const WORDS = ['Slaaptekort', 'Habibi', 'Paranoia', 'Geen Gevoel', 'Ik Wil Je', 'Vannacht', 'Monaco', 'Loco', 'Zeg Me', 'Wat Is Dit', 'Bankoe', 'Mansory', 'Kapot', 'Ma Cherie', 'Op Me Pad', 'Stoplicht', 'Dom Dom Dom', 'Alleen', 'Jackpot', 'Rustig Aan', 'Kansloos', 'Hoe Kan Het'];
function songsFor(a) {
  const others = Object.values(W).filter((b) => b.scene === a.scene && b !== a);
  const out = [];
  WORDS.forEach((w, i) => {
    const year = 2012 + ((i * 3 + a.name.length) % 13);
    let credit = a.name;
    if (i % 5 === 1) credit = `${a.name} & ${others[i % others.length].name}`;
    if (i % 5 === 2) credit = `${a.name}, ${others[(i + 3) % others.length].name}`;
    if (i % 7 === 3) credit = `${a.name} feat. ${others[(i + 1) % others.length].name}`;
    let title = `${w}`;
    if (i === 4) title += ' (Live)';
    if (i === 6) title += ' - Remix';
    if (i === 8) title += ' (Instrumental)';
    out.push({ wrapperType: 'track', kind: 'song', trackName: title, artistName: credit, collectionName: i === 10 ? 'Live in AFAS' : `${a.name} Album`,
      releaseDate: `${year}-03-01T00:00:00Z`, previewUrl: i === 12 ? undefined : `https://p/${encodeURIComponent(a.name)}/${i}.m4a`, artworkUrl100: `https://a/${i}/100x100bb.jpg`, trackViewUrl: 'https://music.apple.com/x', trackTimeMillis: 180000 });
    if (i === 0) out.push({ ...out[out.length - 1], trackName: `${w} (Remastered 2024)`, releaseDate: '2024-01-01T00:00:00Z' });
  });
  // vreemde eenden die gefilterd moeten worden
  out.push({ wrapperType: 'track', kind: 'song', trackName: `${WORDS[0]} (Karaoke Version)`, artistName: 'Karaoke Hits NL', collectionName: 'Karaoke', releaseDate: '2020-01-01T00:00:00Z', previewUrl: 'https://p/k.m4a', artworkUrl100: 'x' });
  out.push({ wrapperType: 'track', kind: 'song', trackName: 'Gastrol', artistName: `${others[0].name} feat. ${a.name}`, collectionName: 'X', releaseDate: '2021-01-01T00:00:00Z', previewUrl: 'https://p/g.m4a', artworkUrl100: 'x' });
  return out;
}
const ITUNES_DOWN = new Set(['Lijpe', 'Hef', 'Typhoon']); // simuleer 403/rate-limit

function respond(url) {
  const u = new URL(url);
  const q = Object.fromEntries(u.searchParams);
  if (u.host === 'api.deezer.com') {
    stats.deezer++;
    const p = u.pathname;
    if (p === '/search/artist') {
      const hit = Object.values(W).filter((a) => a.name.toLowerCase().includes(q.q.toLowerCase()));
      return { data: hit.map((a) => ({ id: idOf(a.name), name: a.name, nb_fan: a.fans })) };
    }
    let m;
    if ((m = p.match(/^\/artist\/(\d+)\/related$/))) return { data: related(byId(+m[1])).map((b) => ({ id: idOf(b.name), name: b.name, nb_fan: b.fans })) };
    if ((m = p.match(/^\/artist\/(\d+)\/top$/))) {
      const a = byId(+m[1]);
      return { data: songsFor(a).filter((s) => s.artistName.startsWith(a.name)).map((s, i) => ({ title: s.trackName, artist: { name: s.artistName }, album: { id: 5000 + i, title: s.collectionName, cover_big: 'https://dz/c.jpg' }, preview: s.previewUrl || '', link: 'https://deezer.com/t', duration: 180 })) };
    }
    if ((m = p.match(/^\/album\/(\d+)$/))) return { release_date: `${2010 + (+m[1] % 14)}-01-01` };
    return { data: [] };
  }
  if (u.host === 'itunes.apple.com') {
    stats.itunes++;
    const a = W[q.term];
    if (a && ITUNES_DOWN.has(a.name)) { stats.itunesFail++; return null; }
    return { resultCount: 1, results: a ? songsFor(a) : [] };
  }
  throw new Error('onverwachte host ' + u.host);
}

// JSONP-simulatie: <script src> → callback of onerror
globalThis.document = {
  head: { appendChild(script) {
    setTimeout(() => {
      let data;
      try { data = respond(script.src); } catch (e) { data = null; }
      const cb = new URL(script.src).searchParams.get('callback');
      if (data == null) script.onerror && script.onerror(new Error('403'));
      else window[cb] && window[cb](data);
    }, 5);
  } },
  createElement: () => ({ remove() {} }),
};
// fetch: MusicBrainz + iTunes-reserve
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.host === 'musicbrainz.org') {
    stats.mb++;
    const query = u.searchParams.get('query');
    let list = [];
    let m;
    if ((m = query.match(/^artist:"(.+)"$/))) list = Object.values(W).filter((a) => a.name.toLowerCase() === m[1].replace(/\\(.)/g, '$1').toLowerCase());
    else if ((m = query.match(/^tag:"(.+)"$/))) list = Object.values(W).filter((a) => a.mbTags.includes(m[1]));
    const body = { artists: list.map((a) => ({ id: 'mb-' + a.name, name: a.name, score: 100, country: a.country || undefined, tags: a.mbTags.map((t, i) => ({ name: t, count: 5 - i })) })) };
    return { ok: true, status: 200, json: async () => body };
  }
  if (u.host === 'itunes.apple.com') { stats.itunesFail++; return { ok: false, status: 403, json: async () => ({}) }; }
  throw new Error('fetch naar ' + u.host);
};

// ---------- app-code ----------
const { createCatalog } = await import('../js/catalog.js');
const { drift } = await import('../js/engine.js');
const { history } = await import('../js/storage.js');
const { titleKey, artistKey } = await import('../js/util.js');
const { excludedByTags } = await import('../js/filters.js');

const catalog = createCatalog({ storefront: 'NL' });
const sceneOf = (t) => W[t.artist]?.scene || '??';
const BAD = /\b(live|remix|instrumental|karaoke)\b/i;
let failures = 0;
const check = (ok, msg) => { if (!ok) failures++; console.log(`   ${ok ? '✓' : '✗'} ${msg}`); };

async function run(name, seed, filters, mem = { on: false }) {
  const t0 = Date.now();
  const tracks = [], bridges = [];
  let err = null;
  try {
    for await (const ev of drift({ seed, catalog, memory: { history, days: 30, blockArtists: true, ...mem },
      filters: { drift: 2, fame: 'all', era: { preset: 'all' }, country: '', exclude: ['live', 'remix', 'instrumental', 'karaoke'], ...filters }, target: 25 })) {
      if (ev.type === 'track') tracks.push(ev.track);
      if (ev.type === 'node' && ev.role === 'bridge') bridges.push(`${ev.node.name} (${ev.reason})`);
    }
  } catch (e) { err = e.message; }
  const scenes = tracks.reduce((m, t) => ((m[sceneOf(t)] = (m[sceneOf(t)] || 0) + 1), m), {});
  console.log(`\n▶ ${name}  —  ${tracks.length} nummers in ${((Date.now() - t0) / 1000).toFixed(0)} s${err ? '  FOUT: ' + err : ''}`);
  console.log('   scènes:', JSON.stringify(scenes), bridges.length ? `| bruggen: ${bridges.length}` : '');
  console.log('   ' + tracks.slice(0, 8).map((t) => `${t.artist} – ${t.title} (${t.year ?? '?'})`).join(' · '));
  // generieke kwaliteitschecks
  const keys = tracks.map((t) => artistKey(t.artist) + '|' + titleKey(t.title));
  check(!err, 'geen fout');
  check(new Set(keys).size === keys.length, 'geen dubbele nummers');
  check(tracks.every((t) => !BAD.test(t.title) && !excludedByTags({ title: t.title, album: t.album, artist: t.artist }, ['live', 'remix', 'instrumental', 'karaoke'])), 'geen live/remix/instrumental/karaoke');
  check(tracks.every((t) => W[t.artist]), 'elk nummer hoort bij een echte artiest uit de keten (geen karaoke-/tribute-act)');
  check(tracks.filter((t) => t.preview).length >= tracks.length * 0.9, `previews: ${tracks.filter((t) => t.preview).length}/${tracks.length}`);
  check(tracks.every((t) => t.artwork), 'elke track heeft een hoes');
  check(!seed.text || tracks.every((t) => t.artist !== seed.text), 'startartiest zelf zit er niet in');
  return { tracks, scenes, err };
}
const pct = (s, k, n) => Math.round((100 * (Array.isArray(k) ? k.reduce((a, x) => a + (s[x] || 0), 0) : s[k] || 0)) / Math.max(1, n));

// 1) Boef, drift 1 → moet in de Nederlandse straat-/trapscene blijven
let r = await run('Boef · drift 1 (Dichtbij)', { type: 'artist', text: 'Boef' }, { drift: 1 });
check(r.tracks.length === 25, '25 nummers');
check(pct(r.scenes, 'nl-new', r.tracks.length) >= 90, `≥90% nieuwe NL-hiphop (${pct(r.scenes, 'nl-new', r.tracks.length)}%)`);

// 2) drift 3 en 5 → moeten wegwandelen
r = await run('Boef · drift 3 (Wandelen)', { type: 'artist', text: 'Boef' }, { drift: 3 });
const d3 = pct(r.scenes, ['nl-new', 'nl-old'], r.tracks.length);
check(r.tracks.length === 25, '25 nummers');
r = await run('Boef · drift 5 (Vrije val)', { type: 'artist', text: 'Boef' }, { drift: 5 });
const d5 = pct(r.scenes, ['nl-new', 'nl-old'], r.tracks.length);
check(r.tracks.length === 25, '25 nummers');
check(d5 < d3 || d5 < 60, `drift 5 gaat verder weg dan drift 3 (NL: ${d3}% → ${d5}%)`);

// 3) genre-tag nederhop zonder Last.fm (MusicBrainz-tags zijn inconsistent)
r = await run('#nederhop · drift 1', { type: 'tag', text: 'nederhop' }, { drift: 1 });
check(r.tracks.length === 25, '25 nummers');
check(pct(r.scenes, ['nl-new', 'nl-old'], r.tracks.length) >= 90, `≥90% NL-hiphop (${pct(r.scenes, ['nl-new', 'nl-old'], r.tracks.length)}%)`);
const synonymsUsed = new Set(r.tracks.map((t) => W[t.artist]?.mbTags.join())).size > 1;
check(synonymsUsed, 'synoniemen (nederhop + dutch rap) samengevoegd');

// 4) oude school als start
r = await run('Opgezwolle · drift 2', { type: 'artist', text: 'Opgezwolle' }, { drift: 2 });
check(pct(r.scenes, ['nl-old', 'nl-new'], r.tracks.length) >= 85, `blijft Nederlands (${pct(r.scenes, ['nl-old', 'nl-new'], r.tracks.length)}%)`);

// 5) underground-filter
r = await run('Boef · drift 3 · alleen underground', { type: 'artist', text: 'Boef' }, { drift: 3, fame: 'underground' });
check(r.tracks.every((t) => W[t.artist].fans < 25000), 'alle artiesten < 25k fans');

// 6) land NL + drift 4: mag ver dwalen maar alleen NL-artiesten opleveren
r = await run('Boef · drift 4 · land Nederland', { type: 'artist', text: 'Boef' }, { drift: 4, country: 'c:NL' });
check(r.tracks.every((t) => W[t.artist].country === 'NL'), 'alleen artiesten uit NL (Murda zonder land wordt overgeslagen)');

// 7) tijdperk + remaster
r = await run('Frenna · 2015–2018', { type: 'artist', text: 'Frenna' }, { drift: 2, era: { preset: 'custom', from: 2015, to: 2018 } });
check(r.tracks.every((t) => t.year >= 2015 && t.year <= 2018), 'alle jaartallen 2015–2018');
check(r.tracks.every((t) => !/remaster/i.test(t.title)), 'remaster-duplicaat niet gekozen');

// 8) geheugen: twee runs achter elkaar
history.clear();
const a = await run('Boef · drift 1 · run A (geheugen aan)', { type: 'artist', text: 'Boef' }, { drift: 1 }, { on: true });
history.add({ artists: a.tracks.map((t) => t.artistKey), tracks: a.tracks.map((t) => t.id) });
const b = await run('Boef · drift 1 · run B (geheugen aan)', { type: 'artist', text: 'Boef' }, { drift: 1 }, { on: true });
const overlap = b.tracks.filter((t) => a.tracks.some((x) => x.id === t.id || x.artistKey === t.artistKey)).length;
const trackOverlap = b.tracks.filter((t) => a.tracks.some((x) => x.id === t.id)).length;
check(b.tracks.length === 25, `run B levert toch 25 nummers (${b.tracks.length})`);
check(trackOverlap === 0, `run B herhaalt geen enkel nummer uit run A (${trackOverlap})`);
console.log(`   (artiesten opnieuw toegestaan na versoepeling: ${overlap})`);
check(pct(b.scenes, ['nl-new', 'nl-old'], b.tracks.length) >= 80, `run B blijft NL ondanks geblokkeerde top-artiesten (${pct(b.scenes, ['nl-new', 'nl-old'], b.tracks.length)}%)`);

// 9) nummer als startpunt
r = await run('Nummer "Boef - Habibi" · drift 1', { type: 'track', text: 'Boef - Habibi' }, { drift: 1 });
check(r.tracks.length === 25, '25 nummers');

console.log(`\nbron-aanroepen: Deezer ${stats.deezer}, iTunes ${stats.itunes} (waarvan ${stats.itunesFail} geweigerd → Deezer-reserve), MusicBrainz ${stats.mb}`);
console.log(failures ? `\n✗ ${failures} check(s) gefaald` : '\n✓ alle checks geslaagd');
process.exit(failures ? 1 : 0);
