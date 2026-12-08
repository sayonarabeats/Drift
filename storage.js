// Alles wat in localStorage leeft: instellingen, cache, anti-herhaalgeheugen en bewaarde nummers.

const NS = 'dr.';
const CACHE = 'dr.c.';
const DAY = 864e5;

export function clearCache() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(CACHE)) keys.push(k);
  }
  keys.forEach((k) => localStorage.removeItem(k));
  mem.clear();
  return keys.length;
}

export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(NS + key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, val) {
    const raw = JSON.stringify(val);
    try {
      localStorage.setItem(NS + key, raw);
      return true;
    } catch {
      clearCache(); // vol? dan eerst de API-cache opofferen
      try {
        localStorage.setItem(NS + key, raw);
        return true;
      } catch {
        return false;
      }
    }
  },
  remove(key) {
    localStorage.removeItem(NS + key);
  },
};

// ---------- API-cache (geheugen + optioneel localStorage) ----------
const mem = new Map();

function cacheGet(key) {
  const raw = localStorage.getItem(CACHE + key);
  if (!raw) return undefined;
  try {
    const { e, v } = JSON.parse(raw);
    if (e < Date.now()) {
      localStorage.removeItem(CACHE + key);
      return undefined;
    }
    return v;
  } catch {
    return undefined;
  }
}

function cacheSet(key, v, ttl) {
  try {
    localStorage.setItem(CACHE + key, JSON.stringify({ e: Date.now() + ttl, v }));
  } catch {
    clearCache();
  }
}

/** Haal op uit cache of voer `producer` uit. Lopende verzoeken worden gedeeld. */
export async function cached(key, ttl, producer, { persist = true } = {}) {
  const hit = mem.get(key);
  if (hit && hit.e > Date.now()) return hit.p;
  if (persist) {
    const v = cacheGet(key);
    if (v !== undefined) {
      mem.set(key, { e: Date.now() + ttl, p: Promise.resolve(v) });
      return v;
    }
  }
  const p = Promise.resolve().then(producer);
  mem.set(key, { e: Date.now() + ttl, p });
  try {
    const v = await p;
    if (persist) cacheSet(key, v, ttl);
    return v;
  } catch (err) {
    mem.delete(key);
    throw err;
  }
}

// ---------- Anti-herhaalgeheugen ----------
export const history = {
  _d: null,
  data() {
    if (!this._d) this._d = store.get('history', { artists: {}, tracks: {} });
    return this._d;
  },
  save() {
    store.set('history', this._d);
  },
  prune(days) {
    const cut = Date.now() - days * DAY;
    const d = this.data();
    for (const kind of ['artists', 'tracks']) {
      for (const [k, t] of Object.entries(d[kind])) if (t < cut) delete d[kind][k];
    }
    this.save();
  },
  has(kind, key, days) {
    const t = this.data()[kind][key];
    return !!t && t > Date.now() - days * DAY;
  },
  add({ artists = [], tracks = [] }) {
    const now = Date.now();
    const d = this.data();
    artists.forEach((k) => k && (d.artists[k] = now));
    tracks.forEach((k) => k && (d.tracks[k] = now));
    this.save();
  },
  clear() {
    this._d = { artists: {}, tracks: {} };
    this.save();
  },
  counts(days) {
    const cut = Date.now() - days * DAY;
    const d = this.data();
    const c = (o) => Object.values(o).filter((t) => t >= cut).length;
    return { artists: c(d.artists), tracks: c(d.tracks) };
  },
};

// ---------- Bewaarde vondsten ----------
export const saved = {
  list() {
    return store.get('saved', []);
  },
  has(id) {
    return this.list().some((t) => t.id === id);
  },
  toggle(track) {
    const list = this.list();
    const i = list.findIndex((t) => t.id === track.id);
    if (i >= 0) list.splice(i, 1);
    else list.unshift({ ...track, savedAt: Date.now() });
    store.set('saved', list);
    return i < 0;
  },
  remove(id) {
    store.set('saved', this.list().filter((t) => t.id !== id));
  },
  clear() {
    store.set('saved', []);
  },
};
