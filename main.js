// UI-laag: koppelt DOM, filters, engine, speler en output aan elkaar.

import { store, history, saved, clearCache } from './storage.js';
import { createCatalog } from './catalog.js';
import { drift, DRIFT_LEVELS } from './engine.js';
import { FAME_OPTIONS, ERA_PRESETS, EXCLUDE_TAGS, REGIONS, COUNTRIES, eraRange, countryLabel } from './filters.js';
import { Player } from './player.js';
import { toPlaylist, listSinks, sendTo } from './output/playlist.js';
import { spotifySearchUrl } from './output/links.js';
import { escapeHtml as h } from './util.js';

const VERSION = '1.1.1';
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
let lastRun = store.get('lastRun', null); // { seed, tracks, chain, createdAt, filtersLabel }
let running = null; // { controller, tracks, chain }

history.prune(settings.historyDays);

const saveFilters = () => store.set('filters', filters);
const saveSettings = () => store.set('settings', settings);

// ---------------- toast ----------------
let toastTimer;
function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------------- navigatie ----------------
function showView(name) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  if (name === 'saved') renderSaved();
  if (name === 'settings') renderSettings();
  window.scrollTo({ top: 0 });
}
$$('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-goto]');
  if (g) showView(g.dataset.goto);
});

function renderBadge() {
  const b = $('#sourceBadge');
  b.textContent = catalog.hasLastfm ? 'Last.fm' : 'Open sources';
  b.classList.toggle('on', catalog.hasLastfm);
  b.title = catalog.hasLastfm ? 'Last.fm key active' : 'No Last.fm key (Deezer + MusicBrainz + iTunes)';
}

// ---------------- startpunt ----------------
const PLACEHOLDERS = {
  artist: 'Artist, e.g. Khruangbin',
  track: 'Artist – Title, e.g. Portishead – Roads',
  tag: 'Genre tag, e.g. shoegaze, city pop, afrobeat',
};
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

// ---------------- filters ----------------
function buildFilterControls() {
  $('#fameSeg').innerHTML = FAME_OPTIONS.map(([v, l]) => `<button type="button" role="radio" data-v="${v}">${h(l)}</button>`).join('');
  $('#eraPreset').innerHTML = ERA_PRESETS.map(([v, l]) => `<option value="${v}">${h(l)}</option>`).join('');
  $('#country').innerHTML =
    `<option value="">All countries</option>` +
    `<optgroup label="Regions">${Object.entries(REGIONS).map(([k, [l]]) => `<option value="r:${k}">${h(l)}</option>`).join('')}</optgroup>` +
    `<optgroup label="Countries">${COUNTRIES.slice().sort((a, b) => a[1].localeCompare(b[1], 'en')).map(([c, l]) => `<option value="c:${c}">${h(l)}</option>`).join('')}</optgroup>`;
  $('#excludeChips').innerHTML = Object.entries(EXCLUDE_TAGS)
    .map(([k, r]) => `<label class="chip"><input type="checkbox" value="${k}"><span>${h(r.label)}</span></label>`)
    .join('');
}

function renderFilters() {
  $('#drift').value = filters.drift;
  const lvl = DRIFT_LEVELS[filters.drift];
  $('#driftOut').textContent = `${filters.drift} · ${lvl.name}`;
  $('#driftDesc').textContent = lvl.desc;
  $('#drift').style.setProperty('--p', ((filters.drift - 1) / 4) * 100 + '%');
  $$('#fameSeg button').forEach((b) => {
    const on = b.dataset.v === filters.fame;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on);
  });
  $('#eraPreset').value = filters.era.preset;
  $('#eraCustom').hidden = filters.era.preset !== 'custom';
  $('#eraFrom').value = filters.era.from;
  $('#eraTo').value = filters.era.to;
  $('#country').value = filters.country;
  $$('#excludeChips input').forEach((i) => (i.checked = filters.exclude.includes(i.value)));
  $('#memToggle').checked = filters.memory;
  const c = history.counts(settings.historyDays);
  $('#memInfo').textContent = `${c.tracks} tracks · ${c.artists} artists · ${settings.historyDays} days`;
  renderFilterSummary();
}

function filterLabels() {
  const out = [`Drift ${filters.drift}`];
  if (filters.fame !== 'all') out.push(FAME_OPTIONS.find((f) => f[0] === filters.fame)[1]);
  const r = eraRange(filters.era);
  if (r) out.push(r.from === r.to ? String(r.from) : `${r.from}–${r.to}`);
  if (filters.country) out.push(countryLabel(filters.country));
  if (filters.exclude.length) out.push(`no ${filters.exclude.join('/')}`);
  return out;
}
function renderFilterSummary() {
  $('#filterSummary').innerHTML = filterLabels().slice(0, 4).map((l) => `<span>${h(l)}</span>`).join('');
}

$('#drift').addEventListener('input', (e) => {
  filters.drift = +e.target.value;
  saveFilters();
  renderFilters();
});
$('#fameSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  filters.fame = b.dataset.v;
  saveFilters();
  renderFilters();
});
$('#eraPreset').addEventListener('change', (e) => {
  filters.era.preset = e.target.value;
  saveFilters();
  renderFilters();
});
for (const id of ['eraFrom', 'eraTo']) {
  $('#' + id).addEventListener('change', (e) => {
    const v = parseInt(e.target.value, 10);
    if (Number.isFinite(v)) filters.era[id === 'eraFrom' ? 'from' : 'to'] = v;
    saveFilters();
    renderFilters();
  });
}
$('#country').addEventListener('change', (e) => {
  filters.country = e.target.value;
  saveFilters();
  renderFilters();
});
$('#excludeChips').addEventListener('change', () => {
  filters.exclude = $$('#excludeChips input:checked').map((i) => i.value);
  saveFilters();
  renderFilterSummary();
});
$('#memToggle').addEventListener('change', (e) => {
  filters.memory = e.target.checked;
  saveFilters();
});
$('#filtersPanel').open = store.get('filtersOpen', true);
$('#filtersPanel').addEventListener('toggle', (e) => store.set('filtersOpen', e.target.open));

// ---------------- tracklijsten ----------------
function trackItem(t, i) {
  const isSaved = saved.has(t.id);
  const playing = player.current?.id === t.id;
  const sub = [t.artist, t.year].filter(Boolean).join(' · ');
  const via = t.viaTag ? `via #${t.viaTag}` : t.via ? `via ${t.via}` : '';
  const tier = t.tier === 'underground' ? '<span class="tag-pill">niche</span>' : '';
  return `<li class="track${playing ? ' playing' : ''}${t.preview ? '' : ' no-preview'}" data-id="${h(t.id)}">
    <button class="art" data-act="play" type="button" aria-label="${t.preview ? 'Play preview of ' + h(t.title) : 'No preview'}" ${t.preview ? '' : 'disabled'}>
      ${t.artwork ? `<img src="${h(t.artwork)}" alt="" loading="lazy">` : '<span class="art-ph"></span>'}
      <span class="art-ov"><svg><use href="#i-${playing && player.playing ? 'pause' : 'play'}"/></svg></span>
      <span class="num">${i + 1}</span>
    </button>
    <div class="meta">
      <div class="title">${h(t.title)}</div>
      <div class="sub">${h(sub)} ${tier}</div>
      ${via ? `<div class="via">${h(via)}</div>` : ''}
      <a class="spotify-btn" href="${h(spotifySearchUrl(t.artist, t.title))}" target="_blank" rel="noopener"><svg><use href="#i-out"/></svg>Open in Spotify</a>
    </div>
    <button class="icon-btn save${isSaved ? ' on' : ''}" data-act="save" type="button" aria-label="${isSaved ? 'Remove from saved' : 'Save'}" aria-pressed="${isSaved}">
      <svg><use href="#i-${isSaved ? 'saved' : 'save'}"/></svg>
    </button>
  </li>`;
}

function exportButtons(container, getTracks, getMeta) {
  const sinks = listSinks();
  container.innerHTML =
    `<button class="btn primary small" data-sink="__play" type="button"><svg><use href="#i-play"/></svg>Play all</button>` +
    sinks.map((s) => `<button class="btn ghost small" data-sink="${s.id}" type="button">${s.icon ? `<svg><use href="#i-${s.icon}"/></svg>` : ''}${h(s.label)}</button>`).join('');
  container.onclick = async (e) => {
    const b = e.target.closest('[data-sink]');
    if (!b) return;
    const tracks = getTracks();
    if (!tracks.length) return toast('The list is empty');
    if (b.dataset.sink === '__play') {
      if (!tracks.some((t) => t.preview)) return toast('No previews available');
      player.load(tracks);
      return;
    }
    try {
      const msg = await sendTo(b.dataset.sink, toPlaylist(tracks, getMeta()));
      if (msg) toast(msg);
    } catch (err) {
      toast('Export failed: ' + err.message);
    }
  };
}

function bindList(listEl, getTracks) {
  listEl.addEventListener('click', (e) => {
    const li = e.target.closest('.track');
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!li || !act) return;
    const tracks = getTracks();
    const t = tracks.find((x) => x.id === li.dataset.id);
    if (!t) return;
    if (act === 'play') {
      if (player.current?.id === t.id) player.toggle();
      else player.load(tracks, t.id);
    } else if (act === 'save') {
      const now = saved.toggle(t);
      toast(now ? 'Saved' : 'Removed from saved', 1400);
      refreshTrackStates();
      if (listEl.id === 'savedList') renderSaved();
    }
  });
}

/** Werk afspeel-/bewaarstatus bij zonder de lijst opnieuw op te bouwen. */
function refreshTrackStates() {
  $$('.track').forEach((li) => {
    const id = li.dataset.id;
    const isSaved = saved.has(id);
    const playing = player.current?.id === id;
    li.classList.toggle('playing', playing);
    const s = li.querySelector('.save');
    if (s) {
      s.classList.toggle('on', isSaved);
      s.setAttribute('aria-pressed', isSaved);
      s.querySelector('use').setAttribute('href', isSaved ? '#i-saved' : '#i-save');
    }
    const ov = li.querySelector('.art-ov use');
    if (ov) ov.setAttribute('href', playing && player.playing ? '#i-pause' : '#i-play');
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

// ---------------- radio-resultaten ----------------
const currentTracks = () => (running ? running.tracks : lastRun?.tracks || []);

function renderChain(chain) {
  const wrap = $('#chainWrap');
  wrap.hidden = !chain?.length;
  if (!chain?.length) return;
  $('#chain').innerHTML = chain
    .map((c, i) => `${i ? '<span class="arrow">→</span>' : ''}<span class="node ${c.role}"${c.reason ? ` title="${h(c.reason)}"` : ''}>${h(c.name)}</span>`)
    .join('');
  const el = $('#chain');
  el.scrollLeft = el.scrollWidth;
}

function renderResults() {
  const tracks = currentTracks();
  $('#emptyRadio').hidden = !!tracks.length || !!running;
  $('#resultsHead').hidden = !tracks.length;
  $('#results').innerHTML = tracks.map(trackItem).join('');
  if (!running && lastRun) {
    $('#resultsTitle').textContent = lastRun.seedLabel || 'Your drift';
    $('#resultsMeta').textContent = `${tracks.length} tracks · ${lastRun.filtersLabel || ''}`;
    renderChain(lastRun.chain);
  }
}

function appendTrack(t, i) {
  $('#results').insertAdjacentHTML('beforeend', trackItem(t, i));
}

function setRunUI(on) {
  $('#runPanel').hidden = !on;
  $('#goBtn').disabled = on;
  $('#goBtn span').textContent = on ? 'Drifting…' : 'Start drift';
}

async function startDrift() {
  const text = $('#seedInput').value.trim();
  if (!text) {
    toast('Enter a starting point first');
    $('#seedInput').focus();
    return;
  }
  store.set('seedText.' + seedType, text);
  if (running) running.controller.abort();

  const controller = new AbortController();
  const run = (running = { controller, tracks: [], chain: [] });
  const seedLabel = `${seedType === 'tag' ? '#' : ''}${text}`;
  const fl = filterLabels().join(' · ');

  setRunUI(true);
  $('#results').innerHTML = '';
  $('#emptyRadio').hidden = true;
  $('#resultsHead').hidden = false;
  $('#resultsTitle').textContent = `From ${seedLabel}`;
  $('#resultsMeta').textContent = fl;
  $('#runCount').textContent = `0 / ${TARGET}`;
  $('#runBar').style.width = '0%';
  renderChain([]);
  if (matchMedia('(max-width: 700px)').matches) $('#filtersPanel').open = false;

  let error = null;
  let done = null;
  try {
    const gen = drift({
      seed: { type: seedType, text },
      filters: { ...filters },
      catalog,
      memory: { on: filters.memory, blockArtists: settings.blockArtists, days: settings.historyDays, history },
      target: TARGET,
      signal: controller.signal,
    });
    for await (const ev of gen) {
      if (controller.signal.aborted) break;
      if (ev.type === 'status') $('#runStatus').textContent = ev.text;
      else if (ev.type === 'node') {
        run.chain.push({ name: ev.node.name, role: ev.role, reason: ev.reason || null });
        renderChain(run.chain);
      } else if (ev.type === 'track') {
        run.tracks.push(ev.track);
        run.chain.push({ name: ev.track.artist, role: 'hit' });
        appendTrack(ev.track, run.tracks.length - 1);
        renderChain(run.chain);
        $('#runCount').textContent = `${run.tracks.length} / ${TARGET}`;
        $('#runBar').style.width = (run.tracks.length / TARGET) * 100 + '%';
      } else if (ev.type === 'done') done = ev;
    }
  } catch (e) {
    error = e;
    console.error(e);
  }

  if (running !== run) return; // vervangen door een nieuwe run
  running = null;
  setRunUI(false);

  if (run.tracks.length) {
    lastRun = { seed: { type: seedType, text }, seedLabel: `From ${seedLabel}`, filtersLabel: fl, tracks: run.tracks, chain: run.chain.slice(-120), createdAt: Date.now() };
    store.set('lastRun', lastRun);
    if (filters.memory && settings.rememberGenerated) {
      history.add({ artists: run.tracks.map((t) => t.artistKey), tracks: run.tracks.map((t) => t.id) });
    }
  }
  renderResults();
  renderFilters();

  if (error) toast(error.message || 'Something went wrong', 4000);
  else if (controller.signal.aborted) toast(`Stopped after ${run.tracks.length} tracks`);
  else if (done && done.count < done.target)
    toast(`Found ${done.count} tracks. Loosen the filters or clear the memory for more.`, 5000);
  else toast('Your drift is ready');
}
$('#cancelBtn').addEventListener('click', () => running?.controller.abort());

// ---------------- bewaard ----------------
function renderSaved() {
  const list = saved.list();
  $('#savedList').innerHTML = list.map(trackItem).join('');
  $('#emptySaved').hidden = !!list.length;
  $('#savedActions').hidden = !list.length;
  $('#savedMeta').textContent = list.length ? `${list.length} find${list.length === 1 ? '' : 's'}` : '';
  refreshTrackStates();
}
function setupSavedActions() {
  exportButtons($('#savedActions'), () => saved.list(), () => ({ name: 'Drift Radio · Saved', description: 'Finds saved in Drift Radio' }));
  $('#savedActions').insertAdjacentHTML('beforeend', `<button class="btn ghost small danger-text" id="savedClear" type="button"><svg><use href="#i-trash"/></svg>Clear</button>`);
  armConfirm($('#savedClear'), 'Sure? Tap again', () => {
    saved.clear();
    renderSaved();
    toast('Saved list cleared');
  });
}

/** Twee-tik-bevestiging (geen blokkerende confirm()-dialoog). */
function armConfirm(btn, confirmText, action) {
  let armed = false, t;
  const label = btn.innerHTML;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!armed) {
      armed = true;
      btn.classList.add('armed');
      btn.textContent = confirmText;
      t = setTimeout(() => { armed = false; btn.classList.remove('armed'); btn.innerHTML = label; }, 3000);
      return;
    }
    clearTimeout(t);
    armed = false;
    btn.classList.remove('armed');
    btn.innerHTML = label;
    action();
  });
}

// ---------------- instellingen ----------------
const STOREFRONTS = [['NL', 'Netherlands'], ['BE', 'Belgium'], ['DE', 'Germany'], ['GB', 'United Kingdom'], ['US', 'United States'], ['FR', 'France'], ['SE', 'Sweden'], ['JP', 'Japan'], ['BR', 'Brazil'], ['AU', 'Australia']];

function renderSettings() {
  $('#lfKey').value = settings.lastfmKey;
  $('#memDays').value = settings.historyDays;
  $('#memGenerated').checked = settings.rememberGenerated;
  $('#memArtists').checked = settings.blockArtists;
  $('#storefront').value = settings.storefront;
  const c = history.counts(settings.historyDays);
  $('#memCounts').textContent = `Currently remembered: ${c.tracks} tracks and ${c.artists} artists. They are skipped while "Anti-repeat memory" is on in the filters.`;
  $('#lfStatus').textContent = settings.lastfmKey ? 'Key saved.' : 'No key: open mode active.';
  $('#versionInfo').textContent = `Drift Radio v${VERSION}`;
}

function setupSettings() {
  $('#storefront').innerHTML = STOREFRONTS.map(([c, l]) => `<option value="${c}">${h(l)}</option>`).join('');
  $('#lfSave').addEventListener('click', async () => {
    const key = $('#lfKey').value.trim();
    if (!/^[a-f0-9]{32}$/i.test(key)) {
      $('#lfStatus').textContent = 'A Last.fm key is 32 characters (0-9, a-f).';
      return;
    }
    $('#lfStatus').textContent = 'Testing…';
    const test = createCatalog({ ...settings, lastfmKey: key });
    try {
      await test.validateLastfm();
      settings.lastfmKey = key;
      saveSettings();
      catalog = test;
      renderBadge();
      $('#lfStatus').textContent = '✓ Key works and has been saved.';
    } catch (e) {
      $('#lfStatus').textContent = 'Key doesn\'t work: ' + e.message;
    }
  });
  $('#lfRemove').addEventListener('click', () => {
    settings.lastfmKey = '';
    saveSettings();
    catalog = createCatalog(settings);
    renderBadge();
    renderSettings();
  });
  $('#memDays').addEventListener('change', (e) => {
    const v = Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 30));
    settings.historyDays = v;
    saveSettings();
    history.prune(v);
    renderSettings();
    renderFilters();
  });
  $('#memGenerated').addEventListener('change', (e) => { settings.rememberGenerated = e.target.checked; saveSettings(); });
  $('#memArtists').addEventListener('change', (e) => { settings.blockArtists = e.target.checked; saveSettings(); });
  $('#storefront').addEventListener('change', (e) => {
    settings.storefront = e.target.value;
    saveSettings();
    catalog = createCatalog(settings);
  });
  armConfirm($('#memClear'), 'Sure? Tap again', () => {
    history.clear();
    renderSettings();
    renderFilters();
    toast('Memory cleared');
  });
  $('#cacheClear').addEventListener('click', () => toast(`${clearCache()} cache items removed`));
}

// ---------------- speler ----------------
const player = new Player({
  onChange: renderPlayer,
  onTime: (cur, dur) => ($('#plBar').style.width = Math.min(100, (cur / (dur || 30)) * 100) + '%'),
  onPlayTrack: (t) => {
    if (filters.memory) history.add({ artists: settings.blockArtists ? [t.artistKey] : [], tracks: [t.id] });
  },
  onError: (t) => toast(`Preview of "${t.title}" won't load, skipping…`),
});

function renderPlayer() {
  const t = player.current;
  const el = $('#player');
  el.hidden = !t;
  document.body.classList.toggle('has-player', !!t);
  if (t) {
    $('#plTitle').textContent = t.title;
    $('#plArtist').textContent = t.artist;
    $('#plArt').src = t.artwork || 'icons/icon-192.png';
    $('#plPlay use').setAttribute('href', player.playing ? '#i-pause' : '#i-play');
    $('#plPlay').setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  }
  refreshTrackStates();
}
$('#plPlay').addEventListener('click', () => player.toggle());
$('#plNext').addEventListener('click', () => player.next());
$('#plPrev').addEventListener('click', () => player.prev());
$('#plSave').addEventListener('click', () => {
  const t = player.current;
  if (!t) return;
  toast(saved.toggle(t) ? 'Saved' : 'Removed from saved', 1400);
  refreshTrackStates();
  if ($('#view-saved').classList.contains('active')) renderSaved();
});
$('#plProgress').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  player.seek((e.clientX - r.left) / r.width);
});

// ---------------- start ----------------
buildFilterControls();
renderSeedType();
renderFilters();
renderBadge();
setupSettings();
setupSavedActions();
exportButtons($('#runActions'), currentTracks, () => ({
  name: `Drift Radio · ${lastRun?.seed?.text || 'drift'} · ${new Date().toISOString().slice(0, 10)}`,
  description: lastRun ? `Starting point: ${lastRun.seed.text} · ${lastRun.filtersLabel}` : '',
}));
bindList($('#results'), currentTracks);
bindList($('#savedList'), () => saved.list());
renderResults();
refreshTrackStates();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW:', e)));
}

// klein foutvangnet
window.addEventListener('unhandledrejection', (e) => console.warn('[drift]', e.reason));
