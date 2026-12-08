// UI-laag: koppelt het scherm aan filters, engine, speler en export.

import { store, history, saved, clearCache } from './storage.js';
import { createCatalog } from './catalog.js';
import { drift, DRIFT_LEVELS } from './engine.js';
import { FAME_OPTIONS, ERA_PRESETS, EXCLUDE_TAGS, REGIONS, COUNTRIES, eraRange, countryLabel } from './filters.js';
import { Player } from './player.js';
import { toPlaylist, listSinks, sendTo } from './playlist.js';
import { spotifySearchUrl } from './links.js';
import { escapeHtml as h } from './util.js';

const VERSION = '1.2.0';
const TARGET = 25;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------------- toestand ----------------
const DEFAULT_FILTERS = { drift: 2, fame: 'all', era: { preset: 'all', from: 1970, to: 1985 }, country: '', exclude: ['karaoke', 'live'], memory: true };
const DEFAULT_SETTINGS = { lastfmKey: '', storefront: 'NL', historyDays: 30, rememberGenerated: true, blockArtists: true };

const filters = { ...DEFAULT_FILTERS, ...store.get('filters', {}) };
filters.era = { ...DEFAULT_FILTERS.era, ...(filters.era || {}) };
const settings = { ...DEFAULT_SETTINGS, ...store.get('settings', {}) };
let seedType = store.get('seedType', 'artist');
let catalog = createCatalog(settings);
let lastRun = store.get('lastRun', null);
let running = null;

history.prune(settings.historyDays);
const saveFilters = () => store.set('filters', filters);
const saveSettings = () => store.set('settings', settings);

// ---------------- toast ----------------
let toastTimer;
function toast(msg, ms = 2200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------------- tabs ----------------
function showView(name) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  if (name === 'saved') renderSaved();
  if (name === 'settings') renderSettings();
  window.scrollTo({ top: 0 });
}
$$('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));

// ---------------- startpunt ----------------
const PLACEHOLDERS = { artist: 'Artist', track: 'Artist – Song', tag: 'Genre, e.g. nederhop or shoegaze' };
function renderSeedType() {
  $$('#seedType button').forEach((b) => {
    const on = b.dataset.type === seedType;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on);
  });
  $('#seedInput').placeholder = PLACEHOLDERS[seedType];
  $('#seedInput').value = store.get('seedText.' + seedType, '');
}
$('#seedType').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  seedType = b.dataset.type;
  store.set('seedType', seedType);
  renderSeedType();
});
$('#seedForm').addEventListener('submit', (e) => {
  e.preventDefault();
  $('#seedInput').blur();
  startDrift();
});

// ---------------- station-instellingen ----------------
function buildFilterControls() {
  $('#fameSeg').innerHTML = FAME_OPTIONS.map(([v, l]) => `<button type="button" role="radio" data-v="${v}">${h(l)}</button>`).join('');
  $('#eraPreset').innerHTML = ERA_PRESETS.map(([v, l]) => `<option value="${v}">${h(l)}</option>`).join('');
  $('#country').innerHTML =
    `<option value="">Anywhere</option>` +
    `<optgroup label="Regions">${Object.entries(REGIONS).map(([k, [l]]) => `<option value="r:${k}">${h(l)}</option>`).join('')}</optgroup>` +
    `<optgroup label="Countries">${COUNTRIES.slice().sort((a, b) => a[1].localeCompare(b[1], 'en')).map(([c, l]) => `<option value="c:${c}">${h(l)}</option>`).join('')}</optgroup>`;
  $('#excludeList').innerHTML = Object.entries(EXCLUDE_TAGS)
    .map(([k, r]) => `<label class="cell"><span class="grow">${h(r.label)}</span><input type="checkbox" class="switch" value="${k}"></label>`)
    .join('');
}

function eraText() {
  if (filters.era.preset === 'custom') {
    const r = eraRange(filters.era);
    return `${r.from}–${r.to}`;
  }
  return ERA_PRESETS.find((p) => p[0] === filters.era.preset)?.[1] || 'Any time';
}

function skipText() {
  if (!filters.exclude.length) return 'Nothing';
  const short = { live: 'Live', remix: 'Remixes', acoustic: 'Acoustic', karaoke: 'Karaoke', instrumental: 'Instrumentals', demo: 'Demos' };
  return filters.exclude.map((k) => short[k] || k).join(', ');
}

function renderFilters() {
  const lvl = DRIFT_LEVELS[filters.drift];
  $('#drift').value = filters.drift;
  $('#drift').style.setProperty('--p', ((filters.drift - 1) / 4) * 100 + '%');
  $('#driftOut').textContent = lvl.name;
  $('#driftDesc').textContent = lvl.desc;
  $$('#fameSeg button').forEach((b) => {
    const on = b.dataset.v === filters.fame;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on);
  });
  $('#eraPreset').value = filters.era.preset;
  $('#eraValue').textContent = eraText();
  $('#eraCustom').hidden = filters.era.preset !== 'custom';
  $('#eraFrom').value = filters.era.from;
  $('#eraTo').value = filters.era.to;
  $('#country').value = filters.country;
  $('#countryValue').textContent = filters.country ? countryLabel(filters.country) : 'Anywhere';
  $$('#excludeList input').forEach((i) => (i.checked = filters.exclude.includes(i.value)));
  $('#skipValue').textContent = skipText();
  $('#filterSummary').textContent = '· ' + filterLabels().join(' · ');
}

function filterLabels() {
  const out = [DRIFT_LEVELS[filters.drift].name];
  if (filters.fame !== 'all') out.push(FAME_OPTIONS.find((f) => f[0] === filters.fame)[1]);
  if (filters.era.preset !== 'all') out.push(eraText());
  if (filters.country) out.push(countryLabel(filters.country));
  return out;
}

$('#drift').addEventListener('input', (e) => { filters.drift = +e.target.value; saveFilters(); renderFilters(); });
$('#fameSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  filters.fame = b.dataset.v;
  saveFilters();
  renderFilters();
});
$('#eraPreset').addEventListener('change', (e) => { filters.era.preset = e.target.value; saveFilters(); renderFilters(); });
for (const id of ['eraFrom', 'eraTo']) {
  $('#' + id).addEventListener('change', (e) => {
    const v = parseInt(e.target.value, 10);
    if (Number.isFinite(v)) filters.era[id === 'eraFrom' ? 'from' : 'to'] = v;
    saveFilters();
    renderFilters();
  });
}
$('#country').addEventListener('change', (e) => { filters.country = e.target.value; saveFilters(); renderFilters(); });
$('#excludeList').addEventListener('change', () => {
  filters.exclude = $$('#excludeList input:checked').map((i) => i.value);
  saveFilters();
  renderFilters();
});
$('#filtersPanel').open = store.get('filtersOpen', true);
$('#filtersPanel').addEventListener('toggle', (e) => store.set('filtersOpen', e.target.open));

// ---------------- tracklijsten ----------------
function trackItem(t) {
  const isSaved = saved.has(t.id);
  const playing = player.current?.id === t.id;
  const sub = [t.artist, t.year].filter(Boolean).join(' · ');
  return `<li class="track${playing ? ' playing' : ''}" data-id="${h(t.id)}" data-act="play">
    <div class="art">${t.artwork ? `<img src="${h(t.artwork)}" alt="" loading="lazy">` : ''}<span class="eq"><svg><use href="#i-eq"/></svg></span></div>
    <div class="meta"><div class="t-title">${h(t.title)}</div><div class="t-sub">${h(sub)}</div></div>
    <a class="spotify" href="${h(spotifySearchUrl(t.artist, t.title))}" target="_blank" rel="noopener" aria-label="Open ${h(t.title)} in Spotify">Spotify<svg><use href="#i-out"/></svg></a>
    <button class="icon-btn save${isSaved ? ' on' : ''}" data-act="save" type="button" aria-label="${isSaved ? 'Remove from Saved' : 'Save'}" aria-pressed="${isSaved}">
      <svg><use href="#i-${isSaved ? 'saved' : 'save'}"/></svg></button>
  </li>`;
}

const SINK_ICONS = { text: 'copy', csv: 'share' };
function toolbar(container, getTracks, getMeta) {
  container.innerHTML =
    `<button class="btn fill" data-sink="__play" type="button"><svg><use href="#i-play"/></svg>Play</button>` +
    listSinks().map((s) => `<button class="btn" data-sink="${s.id}" type="button"><svg><use href="#i-${SINK_ICONS[s.id] || 'share'}"/></svg>${h(s.label)}</button>`).join('');
  container.onclick = async (e) => {
    const b = e.target.closest('[data-sink]');
    if (!b) return;
    const tracks = getTracks();
    if (!tracks.length) return toast('Nothing here yet');
    if (b.dataset.sink === '__play') {
      if (!tracks.some((t) => t.preview)) return toast('No previews available');
      return player.load(tracks);
    }
    try {
      const msg = await sendTo(b.dataset.sink, toPlaylist(tracks, getMeta()));
      if (msg) toast(msg);
    } catch (err) {
      toast("Couldn't export: " + err.message);
    }
  };
}

function bindList(listEl, getTracks) {
  listEl.addEventListener('click', (e) => {
    if (e.target.closest('a')) return; // Spotify-link
    const li = e.target.closest('.track');
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!li || !act) return;
    const tracks = getTracks();
    const t = tracks.find((x) => x.id === li.dataset.id);
    if (!t) return;
    if (act === 'play') {
      if (!t.preview) return toast('No preview for this song');
      if (player.current?.id === t.id) player.toggle();
      else player.load(tracks, t.id);
    } else if (act === 'save') {
      toast(saved.toggle(t) ? 'Saved' : 'Removed from Saved', 1400);
      refreshTrackStates();
      if (listEl.id === 'savedList') renderSaved();
    }
  });
}

function refreshTrackStates() {
  $$('.track').forEach((li) => {
    const id = li.dataset.id;
    const isSaved = saved.has(id);
    li.classList.toggle('playing', player.current?.id === id);
    const s = li.querySelector('.save');
    if (s) {
      s.classList.toggle('on', isSaved);
      s.setAttribute('aria-pressed', isSaved);
      s.querySelector('use').setAttribute('href', isSaved ? '#i-saved' : '#i-save');
    }
  });
  const n = saved.list().length;
  $('#savedCount').hidden = !n;
  $('#savedCount').textContent = n;
  const cur = player.current;
  if (cur) {
    const on = saved.has(cur.id);
    $('#plSave use').setAttribute('href', on ? '#i-saved' : '#i-save');
    $('#plSave').classList.toggle('on', on);
  }
}

// ---------------- radio ----------------
const currentTracks = () => (running ? running.tracks : lastRun?.tracks || []);

function renderRoute(names) {
  $('#chain').textContent = names?.length ? names.join(' → ') : '';
}

function renderResults() {
  const tracks = currentTracks();
  $('#emptyRadio').hidden = !!tracks.length || !!running;
  $('#resultsHead').hidden = !tracks.length;
  $('#results').hidden = !tracks.length;
  $('#results').innerHTML = tracks.map(trackItem).join('');
  if (!running && lastRun) {
    $('#resultsTitle').textContent = lastRun.seedLabel || 'Your station';
    $('#resultsMeta').textContent = `${tracks.length} songs · ${lastRun.filtersLabel || ''}`;
    renderRoute(lastRun.route);
  }
}

function setRunUI(on) {
  $('#runPanel').hidden = !on;
  $('#goBtn').disabled = on;
  $('#goBtn').textContent = on ? 'Building your station…' : 'Start Radio';
}

async function startDrift() {
  const text = $('#seedInput').value.trim();
  if (!text) {
    toast(seedType === 'tag' ? 'Type a genre first' : seedType === 'track' ? 'Type a song first' : 'Type an artist first');
    $('#seedInput').focus();
    return;
  }
  store.set('seedText.' + seedType, text);
  if (running) running.controller.abort();

  const controller = new AbortController();
  const run = (running = { controller, tracks: [], route: [] });
  const seedLabel = seedType === 'tag' ? text : text.split(/\s+[-–—]\s+/)[0];
  const fl = filterLabels().join(' · ');

  setRunUI(true);
  $('#filtersPanel').open = false;
  $('#results').innerHTML = '';
  $('#results').hidden = true;
  $('#emptyRadio').hidden = true;
  $('#resultsHead').hidden = true;
  $('#resultsTitle').textContent = `${seedLabel} Radio`;
  $('#resultsMeta').textContent = fl;
  $('#runCount').textContent = `0 of ${TARGET} songs`;
  $('#runBar').style.width = '0%';
  renderRoute([]);
  $('#runPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });

  let error = null, done = null;
  try {
    for await (const ev of drift({
      seed: { type: seedType, text },
      filters: { ...filters },
      catalog,
      memory: { on: filters.memory, blockArtists: settings.blockArtists, days: settings.historyDays, history },
      target: TARGET,
      signal: controller.signal,
    })) {
      if (controller.signal.aborted) break;
      if (ev.type === 'status') $('#runStatus').textContent = ev.text;
      else if (ev.type === 'node' && ev.role === 'seed') run.route.push(ev.node.name);
      else if (ev.type === 'track') {
        run.tracks.push(ev.track);
        run.route.push(ev.track.artist);
        $('#resultsHead').hidden = false;
        $('#results').hidden = false;
        $('#results').insertAdjacentHTML('beforeend', trackItem(ev.track));
        renderRoute(run.route);
        $('#runCount').textContent = `${run.tracks.length} of ${TARGET} songs`;
        $('#runBar').style.width = (run.tracks.length / TARGET) * 100 + '%';
      } else if (ev.type === 'done') done = ev;
    }
  } catch (e) {
    error = e;
    console.error(e);
  }

  if (running !== run) return;
  running = null;
  setRunUI(false);

  if (run.tracks.length) {
    lastRun = { seed: { type: seedType, text }, seedLabel: `${seedLabel} Radio`, filtersLabel: fl, tracks: run.tracks, route: run.route.slice(0, 60), createdAt: Date.now() };
    store.set('lastRun', lastRun);
    if (filters.memory && settings.rememberGenerated) {
      history.add({ artists: run.tracks.map((t) => t.artistKey), tracks: run.tracks.map((t) => t.id) });
    }
  }
  renderResults();

  if (error) toast(error.message || 'Something went wrong', 4000);
  else if (controller.signal.aborted) toast(`Stopped at ${run.tracks.length} songs`);
  else if (done && done.count < done.target) toast(`Found ${done.count} songs. Try fewer filters for more.`, 4500);
}
$('#cancelBtn').addEventListener('click', () => running?.controller.abort());

// ---------------- bewaard ----------------
function renderSaved() {
  const list = saved.list();
  $('#savedList').innerHTML = list.map(trackItem).join('');
  $('#savedList').hidden = !list.length;
  $('#emptySaved').hidden = !!list.length;
  $('#savedActions').hidden = !list.length;
  $('#savedMeta').textContent = list.length ? `${list.length} song${list.length === 1 ? '' : 's'}` : '';
  refreshTrackStates();
}
function setupSaved() {
  toolbar($('#savedActions'), () => saved.list(), () => ({ name: 'Drift Radio · Saved', description: 'Songs saved in Drift Radio' }));
  $('#savedActions').insertAdjacentHTML('beforeend', `<button class="btn" id="savedClear" type="button" style="color:var(--red)">Clear</button>`);
  confirmTap($('#savedClear'), 'Tap again to clear', () => { saved.clear(); renderSaved(); toast('Saved list cleared'); });
}

/** Tweemaal tikken om te bevestigen (geen pop-upvenster). */
function confirmTap(btn, armedText, action) {
  let armed = false, t;
  const label = btn.textContent;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!armed) {
      armed = true;
      btn.textContent = armedText;
      t = setTimeout(() => { armed = false; btn.textContent = label; }, 3000);
      return;
    }
    clearTimeout(t);
    armed = false;
    btn.textContent = label;
    action();
  });
}

// ---------------- instellingen ----------------
const STOREFRONTS = [['NL', 'Netherlands'], ['BE', 'Belgium'], ['DE', 'Germany'], ['GB', 'United Kingdom'], ['US', 'United States'], ['FR', 'France'], ['SE', 'Sweden'], ['JP', 'Japan'], ['BR', 'Brazil'], ['AU', 'Australia']];
const DAY_STEPS = [7, 14, 30, 60, 90, 180, 365];

function renderSettings() {
  $('#memToggle').checked = filters.memory;
  $('#memDaysLabel').textContent = `${settings.historyDays} days`;
  $('#memGenerated').checked = settings.rememberGenerated;
  $('#memArtists').checked = settings.blockArtists;
  $('#storefront').value = settings.storefront;
  $('#storefrontValue').textContent = STOREFRONTS.find((s) => s[0] === settings.storefront)?.[1] || settings.storefront;
  const c = history.counts(settings.historyDays);
  $('#memCounts').textContent = `Drift Radio remembers ${c.tracks} songs and ${c.artists} artists, so your stations stay fresh.`;
  $('#lfKey').value = settings.lastfmKey;
  $('#lfRemove').hidden = !settings.lastfmKey;
  $('#lfStatus').textContent = settings.lastfmKey ? 'Last.fm is connected.' : 'Optional: a free Last.fm key gives more accurate stations.';
  $('#versionInfo').textContent = VERSION;
}

function setupSettings() {
  $('#storefront').innerHTML = STOREFRONTS.map(([c, l]) => `<option value="${c}">${h(l)}</option>`).join('');
  $('#memToggle').addEventListener('change', (e) => { filters.memory = e.target.checked; saveFilters(); });
  const stepDays = (dir) => {
    const i = DAY_STEPS.findIndex((d) => d >= settings.historyDays);
    const next = DAY_STEPS[Math.max(0, Math.min(DAY_STEPS.length - 1, (i < 0 ? DAY_STEPS.length - 1 : i) + dir))];
    settings.historyDays = next;
    saveSettings();
    history.prune(next);
    renderSettings();
  };
  $('#memMinus').addEventListener('click', () => stepDays(-1));
  $('#memPlus').addEventListener('click', () => stepDays(1));
  $('#memGenerated').addEventListener('change', (e) => { settings.rememberGenerated = e.target.checked; saveSettings(); });
  $('#memArtists').addEventListener('change', (e) => { settings.blockArtists = e.target.checked; saveSettings(); });
  $('#storefront').addEventListener('change', (e) => {
    settings.storefront = e.target.value;
    saveSettings();
    catalog = createCatalog(settings);
    renderSettings();
  });
  $('#lfSave').addEventListener('click', async () => {
    const key = $('#lfKey').value.trim();
    if (!/^[a-f0-9]{32}$/i.test(key)) return toast('That doesn’t look like a Last.fm key');
    $('#lfStatus').textContent = 'Checking…';
    const test = createCatalog({ ...settings, lastfmKey: key });
    try {
      await test.validateLastfm();
      settings.lastfmKey = key;
      saveSettings();
      catalog = test;
      toast('Last.fm connected');
    } catch {
      toast('That key didn’t work');
    }
    renderSettings();
  });
  $('#lfRemove').addEventListener('click', () => {
    settings.lastfmKey = '';
    saveSettings();
    catalog = createCatalog(settings);
    renderSettings();
  });
  confirmTap($('#memClear'), 'Tap Again to Clear', () => { history.clear(); renderSettings(); toast('History cleared'); });
  $('#cacheClear').addEventListener('click', () => { clearCache(); toast('Music data refreshed'); });
}

// ---------------- speler ----------------
const player = new Player({
  onChange: renderPlayer,
  onTime: (cur, dur) => ($('#plBar').style.width = Math.min(100, (cur / (dur || 30)) * 100) + '%'),
  onPlayTrack: (t) => {
    if (filters.memory) history.add({ artists: settings.blockArtists ? [t.artistKey] : [], tracks: [t.id] });
  },
  onError: (t) => toast(`Couldn’t play “${t.title}”`),
});

function renderPlayer() {
  const t = player.current;
  $('#player').hidden = !t;
  document.body.classList.toggle('has-player', !!t);
  if (t) {
    $('#plTitle').textContent = t.title;
    $('#plArtist').textContent = t.artist;
    $('#plArt').src = t.artwork || 'icon-192.png';
    $('#plPlay use').setAttribute('href', player.playing ? '#i-pause' : '#i-play');
    $('#plPlay').setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  }
  refreshTrackStates();
}
$('#plPlay').addEventListener('click', () => player.toggle());
$('#plNext').addEventListener('click', () => player.next());
$('#plSave').addEventListener('click', () => {
  const t = player.current;
  if (!t) return;
  toast(saved.toggle(t) ? 'Saved' : 'Removed from Saved', 1400);
  refreshTrackStates();
  if ($('#view-saved').classList.contains('active')) renderSaved();
});

// ---------------- start ----------------
buildFilterControls();
renderSeedType();
renderFilters();
setupSettings();
setupSaved();
toolbar($('#runActions'), currentTracks, () => ({
  name: `Drift Radio · ${lastRun?.seedLabel || 'Station'} · ${new Date().toLocaleDateString('en-GB')}`,
  description: lastRun ? `Started from ${lastRun.seed.text} · ${lastRun.filtersLabel}` : '',
}));
bindList($('#results'), currentTracks);
bindList($('#savedList'), () => saved.list());
renderResults();
refreshTrackStates();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW:', e)));
}
window.addEventListener('unhandledrejection', (e) => console.warn('[drift]', e.reason));
