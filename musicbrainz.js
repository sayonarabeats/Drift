// MusicBrainz API: herkomstland, tags en sleutelvrije reserve voor "verwant via tag".
// Max. 1 verzoek per seconde (rate-limit van MusicBrainz).

import { fetchJson, createLimiter } from '../net.js';
import { artistKey } from '../util.js';

const BASE = 'https://musicbrainz.org/ws/2';
const limit = createLimiter(1100);
const esc = (s) => String(s).replace(/(["\\])/g, '\\$1');

async function get(path, params = {}) {
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries({ ...params, fmt: 'json' })) u.searchParams.set(k, v);
  return limit(() => fetchJson(u.toString(), { timeout: 12000 }));
}

function mapArtist(a) {
  return {
    mbid: a.id,
    name: a.name,
    country: a.country || null,
    area: a.area?.name || null,
    begin: a['life-span']?.begin || null,
    tags: (a.tags || []).slice().sort((x, y) => y.count - x.count).map((t) => t.name.toLowerCase()),
    score: a.score ?? null,
  };
}

export const musicbrainz = {
  async searchArtist(name, { loose = false } = {}) {
    const d = await get('/artist/', { query: `artist:"${esc(name)}"`, limit: 5 });
    const list = d.artists || [];
    const k = artistKey(name);
    const hit =
      list.find((a) => artistKey(a.name) === k && (a.score ?? 100) >= 80) ||
      list.find((a) => (a.score ?? 0) >= 98) ||
      (loose ? list[0] : null);
    return hit ? mapArtist(hit) : null;
  },
  async tagArtists(tag, offset = 0, n = 50) {
    const d = await get('/artist/', { query: `tag:"${esc(tag)}"`, limit: n, offset });
    return (d.artists || []).map(mapArtist);
  },
};
