# Drift Radio

Een PWA die nieuwe muziek vindt via een kettingreactie van verwante artiesten, zonder in een algoritme-loop te blijven hangen. Alles draait in de browser, zonder backend.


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
