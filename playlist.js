// ===================================================================
//  OUTPUT-LAAG  (bewust los van ontdekken, UI en speler)
// ===================================================================
// Alles wat een lijst de app uit stuurt loopt via deze module:
//
//   tracks ──toPlaylist()──▶ Playlist (neutraal, serialiseerbaar) ──sink──▶ klembord / CSV / …
//
// Versie 2 voegt hier alleen een nieuwe "sink" toe (bijv. 'spotify') die dezelfde Playlist
// ontvangt, nummers matcht op artiest+titel (of ISRC) en een afspeellijst/wachtrij vult.
// De drift-engine en de UI hoeven daarvoor niet te veranderen: de UI toont simpelweg
// een extra knop voor elke geregistreerde sink.
// ===================================================================

import { spotifySearchUrl } from './links.js';

/**
 * @typedef {Object} PlaylistTrack
 * @property {number} position
 * @property {string} artist
 * @property {string} title
 * @property {string} album
 * @property {number|null} year
 * @property {number} durationMs
 * @property {string|null} isrc            - nog leeg in v1; handig voor exacte Spotify-matching in v2
 * @property {{spotifySearch:string, preview:string|null, store:string|null}} links
 *
 * @typedef {Object} Playlist
 * @property {string} name
 * @property {string} description
 * @property {string} createdAt   ISO-datum
 * @property {PlaylistTrack[]} tracks
 */

/** @returns {Playlist} */
export function toPlaylist(tracks, { name, description = '' } = {}) {
  const createdAt = new Date().toISOString();
  return {
    name: name || `Drift Radio · ${createdAt.slice(0, 10)}`,
    description,
    createdAt,
    tracks: tracks.map((t, i) => ({
      position: i + 1,
      artist: t.artist,
      title: t.title,
      album: t.album || '',
      year: t.year || null,
      durationMs: t.durationMs || 0,
      isrc: t.isrc || null,
      links: { spotifySearch: spotifySearchUrl(t.artist, t.title), preview: t.preview || null, store: t.url || null },
    })),
  };
}

export function toText(pl) {
  const lines = pl.tracks.map((t) => `${t.position}. ${t.artist} – ${t.title}${t.year ? ` (${t.year})` : ''}`);
  return [pl.name, pl.description, '', ...lines].filter((l, i) => i !== 1 || l).join('\n');
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Standard comma-separated CSV with a UTF-8 BOM so Excel shows accents correctly. */
export function toCSV(pl) {
  const head = ['position', 'artist', 'title', 'album', 'year', 'spotify_search_url', 'preview_url', 'store_url'];
  const rows = pl.tracks.map((t) => [t.position, t.artist, t.title, t.album, t.year ?? '', t.links.spotifySearch, t.links.preview ?? '', t.links.store ?? '']);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

// ---------------- sinks ----------------
/** @typedef {{id:string, label:string, icon?:string, available?:()=>boolean, run:(pl:Playlist)=>Promise<string|void>}} Sink */
const sinks = new Map();

export function registerSink(sink) {
  sinks.set(sink.id, sink);
}
export function listSinks() {
  return [...sinks.values()].filter((s) => !s.available || s.available());
}
export async function sendTo(id, playlist) {
  const s = sinks.get(id);
  if (!s) throw new Error(`Unknown export: ${id}`);
  return s.run(playlist);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

export async function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const file = new File([blob], filename, { type });
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  // In een geïnstalleerde iOS-PWA werkt <a download> slecht; het deelmenu wel.
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

registerSink({ id: 'text', label: 'Copy', icon: 'copy', run: async (pl) => { await copyText(toText(pl)); return 'List copied'; } });
registerSink({ id: 'csv', label: 'Export', icon: 'download', run: async (pl) => { await downloadFile(`${slug(pl.name)}.csv`, toCSV(pl), 'text/csv;charset=utf-8'); return 'CSV ready'; } });

// ---- Versie 2 (nog niet actief) ----------------------------------
// registerSink({
//   id: 'spotify',
//   label: 'Send to Spotify',
//   available: () => spotifyAuth.isConnected(),
//   run: async (pl) => {
//     const uris = await matchToSpotifyUris(pl.tracks);   // /v1/search per nummer, of ISRC-match
//     await replacePlaylistItems(DRIFT_PLAYLIST_ID, uris); // PUT /v1/playlists/{id}/tracks
//     return `${uris.length} tracks added to "Drift Radio"`;
//   },
// });
