// iTunes Search API: albumhoes, jaartal en 30-seconden preview.
// Eerst JSONP (omzeilt CORS), daarna een gewone fetch als reserve.

import { jsonp, fetchJson, createLimiter } from '../net.js';
import { yearOf } from '../util.js';

const BASE = 'https://itunes.apple.com/search';
const limit = createLimiter(900); // Apple adviseert ±20 verzoeken/minuut; we cachen daarom agressief

async function search(params) {
  const u = new URL(BASE);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  try {
    return await limit(() => jsonp(u.toString(), { callbackParam: 'callback', timeout: 9000 }));
  } catch {
    return await limit(() => fetchJson(u.toString(), { timeout: 9000 }));
  }
}

function mapSong(r) {
  return {
    title: r.trackName,
    artist: r.artistName,
    album: r.collectionName || '',
    year: yearOf(r.releaseDate),
    preview: r.previewUrl || null,
    artwork: r.artworkUrl100 ? r.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : null,
    url: r.trackViewUrl || null,
    durationMs: r.trackTimeMillis || 0,
    source: 'itunes',
  };
}

const isSong = (r) => r.wrapperType === 'track' && r.kind === 'song';

export const itunes = {
  async artistSongs(artist, country = 'NL') {
    const d = await search({ term: artist, media: 'music', entity: 'song', attribute: 'artistTerm', limit: 100, country });
    return (d.results || []).filter(isSong).map(mapSong);
  },
  async searchSongs(term, country = 'NL', n = 10) {
    const d = await search({ term, media: 'music', entity: 'song', limit: n, country });
    return (d.results || []).filter(isSong).map(mapSong);
  },
};
