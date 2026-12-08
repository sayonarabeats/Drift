// Deep links naar streamingdiensten. Versie 1: zoek-links, geen login nodig.
// Op mobiel openen open.spotify.com-links de Spotify-app als die geïnstalleerd is.

export function spotifySearchUrl(artist, title) {
  const q = title ? `${title} ${artist}` : artist;
  return `https://open.spotify.com/search/${encodeURIComponent(q)}`;
}

export function spotifyArtistSearchUrl(artist) {
  return `https://open.spotify.com/search/${encodeURIComponent(artist)}/artists`;
}
