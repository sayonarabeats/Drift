# Drift Radio

Een PWA die nieuwe muziek vindt via een kettingreactie van verwante artiesten, zonder in een algoritme-loop te blijven hangen. Alles draait in de browser, zonder backend.

## Online zetten met GitHub Pages

1. Maak op github.com een nieuwe **public** repository, bijvoorbeeld `drift-radio`, zonder README.
2. Zet de bestanden erin. `index.html` moet in de **hoofdmap** van de repo staan, niet in een submap.
   - Via de browser: *Add file → Upload files* → sleep de inhoud van deze map erin → *Commit changes*.
   - Via de terminal: `git remote add origin https://github.com/JOUWNAAM/drift-radio.git` en daarna `git push -u origin main`.
3. Ga naar *Settings → Pages* en kies bij *Source* "Deploy from a branch". Kies dan branch `main` en map `/ (root)`, en klik op *Save*.
4. Na 1–2 minuten staat de app op `https://JOUWNAAM.github.io/drift-radio/`.

**Updates:** pas bij elke wijziging `VERSION` aan in `sw.js` (bijv. `drift-v1.0.1`). Anders blijven telefoons de oude, gecachte versie tonen.

## Andere gratis hosts

Het is een statische map en er is geen build-stap nodig.

- **Cloudflare Pages**: *Create project → Direct upload* → sleep de map `drift-radio` erin.
- **Vercel**: `npx vercel` in deze map, of importeer de map via het dashboard (framework: *Other*).
- **GitHub Pages**: push de inhoud naar een repo → *Settings → Pages → Deploy from branch*. Subpaden zoals `/drift-radio/` werken, omdat alle paden relatief zijn.

De PWA en de serviceworker hebben **https** nodig. Lokaal testen kan met `python3 -m http.server` (localhost telt als veilig). Openen via `file://` werkt níet, omdat ES-modules dat blokkeren.

## Bronnen

| Doel | Met Last.fm-sleutel | Zonder sleutel (open modus) |
|---|---|---|
| Verwante artiesten | `artist.getSimilar` (100 met score) | Deezer `/artist/{id}/related` (JSONP), anders MusicBrainz-tags |
| Verwante nummers (startpunt = nummer) | `track.getSimilar` | – |
| Genre-tag als startpunt | `tag.getTopArtists` | MusicBrainz-zoeken op `tag:` |
| Bekendheid | Last.fm-luisteraars | Deezer-fans |
| Land | MusicBrainz | MusicBrainz |
| Hoes, jaartal, preview van 30 s | iTunes Search (JSONP met fetch als reserve), anders Deezer | idem |

Deezer is toegevoegd als sleutelvrije bron voor verwantschap, omdat MusicBrainz zelf geen "similar artists" heeft.

## Architectuur

```
js/
  engine.js          kettingreactie + drift-niveaus (puur, los te testen)
  catalog.js         één ingang tot alle bronnen, met cache en stroomonderbreker
  sources/           lastfm · deezer · itunes · musicbrainz
  filters.js         bekendheid, tijdperk, land/regio, uitsluit-tags (puur)
  storage.js         localStorage: instellingen, cache, anti-herhaalgeheugen, bewaard
  player.js          previewspeler + Media Session (vergrendelscherm)
  output/            ← EXPORTLAAG, los van de rest (voorbereid op v2)
    playlist.js      tracks → neutrale Playlist → "sinks" (kopieer, CSV, later Spotify)
    links.js         Spotify-zoeklinks
  main.js            UI
```

### Drift-niveaus

| | Venster in de gelijkenislijst | Trekt naar | Terug naar kern | Sprongen per nummer |
|---|---|---|---|---|
| 1 Dichtbij | top 6 | sterk naar #1 | 75 % | 1 |
| 2 Zijpaadjes | top 12 | naar boven | 40 % | 1 |
| 3 Wandelen | eerste helft | licht | 12 % | 1 (soms via tag) |
| 4 Verdwalen | 15–80 % | gelijk | – | 1–2, tag-sprongen |
| 5 Vrije val | 35–100 % | naar de staart | – | 2–3, veel tag-sprongen |

Artiesten die door een filter vallen (te bekend, verkeerd land) gebruikt de app als **brug**: de ketting loopt via hen verder, maar hun nummers komen niet in de lijst. In het pad bovenaan zie je ze gestippeld.

## Bekende beperkingen

- Apple adviseert ongeveer 20 iTunes-verzoeken per minuut. De app vraagt per artiest één keer alle nummers op en houdt die in de cache. Bij een blokkade valt hij terug op Deezer-previews.
- Jaartallen komen uit iTunes. De app neemt de vroegste release van een titel, maar compilaties kunnen een te laat jaartal hebben.
- MusicBrainz staat maximaal 1 verzoek per seconde toe. Een landfilter maakt het genereren daarom merkbaar trager (ongeveer 1 s per artiest, daarna gecachet).

## Versie 2: Spotify (nog niet gebouwd)

De exportlaag (`js/output/playlist.js`) is al zo opgezet dat er alleen een `registerSink({ id: 'spotify', … })` bij hoeft. De UI toont dan automatisch een extra knop. Zie het antwoord bij de oplevering voor de vergelijking van de opties.

## Tests

Er staan twee tests in `tests/`. Je draait ze met Node 18+ en ze hebben geen internet nodig:

```bash
node tests/engine.test.mjs     # drift-niveaus in een synthetische genrewereld
node tests/quality.test.mjs    # echte catalogus + engine tegen gesimuleerde Deezer/iTunes/MusicBrainz (NL-hiphop)
```
