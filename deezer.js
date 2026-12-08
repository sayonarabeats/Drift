// Deezer publieke API via JSONP (geen sleutel, geen CORS nodig).
// Levert sleutelvrije "verwante artiesten", fan-aantallen (populariteit) en reserve-previews.

import { jsonp, createLimiter } from '../net.js';
import { artistKey } from '../util.js';

const BASE = 'https://api.deezer.com';
const limit = createLimiter(130); // Deezer: 50 verzoeken / 5 s

async function call(path, params = {}) {
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set('output', 'jsonp');
  const d = await limit(() => jsonp(u.toString(), { callbackParam: 'callback', timeout: 9000 }));
  if (d && d.error) throw new Error('Deezer: ' + (d.error.message || d.error.type || 'error'));
  return d || {};
}

function mapTrack(t) {
  return {
    title: t.title,
    artist: t.artist?.name || '',
    album: t.album?.title || '',
    albumId: t.album?.id || null,
    year: null,
    preview: t.preview || null,
    artwork: t.album?.cover_big || t.album?.cover_medium || null,
    url: t.link || null,
    durationMs: (t.duration || 0) * 1000,
    source: 'deezer',
  };
}

export const deezer = {
  /** loose=true: val terug op de eerste hit als er geen exacte naam-match is (voor het startpunt). */
  async searchArtist(name, { loose = false } = {}) {
    const d = await call('/search/artist', { q: name, limit: 10 });
    const list = d.data || [];
    const k = artistKey(name);
    const hit = list.find((a) => artistKey(a.name) === k) || (loose ? list[0] : null);
    return hit ? { id: hit.id, name: hit.name, fans: hit.nb_fan ?? null } : null;
  },
  async related(id) {
    const d = await call(`/artist/${id}/related`, { limit: 50 });
    return (d.data || []).map((a) => ({ id: a.id, name: a.name, fans: a.nb_fan ?? null }));
  },
  async topTracks(id) {
    const d = await call(`/artist/${id}/top`, { limit: 50 });
    return (d.data || []).map(mapTrack);
  },
  async albumDate(id) {
    const d = await call(`/album/${id}`);
    return d.release_date || null;
  },
  async searchTrack(q) {
    const d = await call('/search', { q, limit: 5 });
    return (d.data || []).map(mapTrack);
  },
};
