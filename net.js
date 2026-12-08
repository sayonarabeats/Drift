// Netwerk: fetch met time-out, JSONP (voor API's zonder CORS) en een eenvoudige rate-limiter.

import { sleep } from './util.js';

export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status}`);
    this.status = status;
    this.url = String(url);
  }
}

export async function fetchJson(url, { timeout = 12000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new HttpError(r.status, url);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

let seq = 0;
/** JSONP: laadt een <script> met ?callback=naam. Werkt zonder CORS-headers. */
export function jsonp(url, { callbackParam = 'callback', timeout = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const name = `__drift_cb_${Date.now().toString(36)}_${seq++}`;
    const u = new URL(url);
    u.searchParams.set(callbackParam, name);
    const script = document.createElement('script');
    let done = false;
    const finish = () => {
      done = true;
      clearTimeout(timer);
      script.remove();
      // Laat een no-op achter zodat een te laat antwoord geen fout gooit.
      window[name] = () => { delete window[name]; };
    };
    const timer = setTimeout(() => {
      if (done) return;
      finish();
      reject(new Error('JSONP timeout'));
    }, timeout);
    window[name] = (data) => {
      if (done) return;
      finish();
      delete window[name];
      resolve(data);
    };
    script.onerror = () => {
      if (done) return;
      finish();
      reject(new Error('JSONP load error'));
    };
    script.src = u.toString();
    script.async = true;
    document.head.appendChild(script);
  });
}

/** Rate-limiter: voert taken één voor één uit met minimaal `minInterval` ms ertussen. */
export function createLimiter(minInterval) {
  let chain = Promise.resolve();
  let last = 0;
  return (fn) => {
    const run = chain.then(async () => {
      const wait = last + minInterval - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      return fn();
    });
    chain = run.catch(() => {});
    return run;
  };
}
