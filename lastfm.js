// Last.fm API (optioneel, met eigen gratis sleutel). Ondersteunt CORS.
// Docs: https://www.last.fm/api

import { fetchJson, createLimiter } from '../net.js';
import { arr } from '../util.js';

const BASE = 'https://ws.audioscrobbler.com/2.0/';

export function createLastfm(apiKey) {
  const limit = createLimiter(220); // ruim onder de 5 req/s

  async function call(method, params = {}) {
    const u = new URL(BASE);
    u.search = new URLSearchParams({ method, api_key: apiKey, format: 'json', autocorrect: '1', ...params });
    const d = await limit(() => fetchJson(u, { timeout: 10000 }));
    if (d && d.error) throw new Error(`Last.fm ${d.error}: ${d.message}`);
    return d;
  }

  return {
    name: 'lastfm',

    async artistInfo(artist) {
      const a = (await call('artist.getInfo', { artist })).artist;
      return {
        name: a.name,
        mbid: a.mbid || null,
        listeners: +a.stats?.listeners || 0,
        tags: arr(a.tags?.tag).map((t) => t.name.toLowerCase()),
      };
    },

    async similarArtists(artist, limit = 100) {
      const d = await call('artist.getSimilar', { artist, limit });
      return arr(d.similarartists?.artist).map((a) => ({ name: a.name, mbid: a.mbid || null, match: +a.match || 0 }));
    },

    async topTracks(artist, limit = 50) {
      const d = await call('artist.getTopTracks', { artist, limit });
      return arr(d.toptracks?.track).map((t) => t.name);
    },

    async topTags(artist) {
      const d = await call('artist.getTopTags', { artist });
      return arr(d.toptags?.tag).filter((t) => +t.count >= 5).map((t) => t.name.toLowerCase());
    },

    async tagArtists(tag, page = 1, limit = 50) {
      const d = await call('tag.getTopArtists', { tag, page, limit });
      return arr(d.topartists?.artist).map((a) => ({ name: a.name, mbid: a.mbid || null }));
    },

    async similarTracks(artist, track, limit = 60) {
      const d = await call('track.getSimilar', { artist, track, limit });
      return arr(d.similartracks?.track).map((t) => ({ artist: t.artist?.name || '', title: t.name, match: +t.match || 0 }));
    },

    async validate() {
      await this.artistInfo('Radiohead');
      return true;
    },
  };
}
