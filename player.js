// Mini-speler voor 30-seconden previews, met wachtrij en vergrendelscherm-bediening (Media Session).

export class Player {
  constructor({ onChange = () => {}, onTime = () => {}, onPlayTrack = () => {}, onError = () => {} } = {}) {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.queue = [];
    this.index = -1;
    this.onChange = onChange;
    this.onTime = onTime;
    this.onPlayTrack = onPlayTrack;
    this.onError = onError;

    const a = this.audio;
    a.addEventListener('timeupdate', () => this.onTime(a.currentTime, a.duration || 30));
    a.addEventListener('ended', () => this.next(true));
    a.addEventListener('play', () => this.onChange(this));
    a.addEventListener('pause', () => this.onChange(this));
    this.errorStreak = 0;
    a.addEventListener('playing', () => (this.errorStreak = 0));
    a.addEventListener('error', () => {
      if (!this.current || !a.getAttribute('src')) return;
      this.onError(this.current);
      // Na 3 mislukte previews op rij stoppen i.p.v. door de hele lijst te racen.
      if (++this.errorStreak >= 3) { this.errorStreak = 0; this.pause(); this.onChange(this); return; }
      this.next(true);
    });

    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      const set = (k, fn) => { try { ms.setActionHandler(k, fn); } catch { /* niet ondersteund */ } };
      set('play', () => this.resume());
      set('pause', () => this.pause());
      set('nexttrack', () => this.next());
      set('previoustrack', () => this.prev());
    }
  }

  get current() {
    return this.queue[this.index] || null;
  }
  get playing() {
    return !this.audio.paused && !this.audio.ended;
  }

  /** Nieuwe wachtrij (alleen nummers met preview) en start bij `startId`. */
  load(tracks, startId) {
    this.queue = tracks.filter((t) => t.preview);
    const i = startId ? this.queue.findIndex((t) => t.id === startId) : 0;
    this.play(Math.max(0, i));
  }

  play(i) {
    if (i < 0 || i >= this.queue.length) {
      this.pause();
      return;
    }
    this.index = i;
    const t = this.current;
    this.audio.setAttribute('src', t.preview);
    this.audio.play().catch(() => this.onChange(this));
    this.onPlayTrack(t);
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title,
        artist: t.artist,
        album: t.album || 'Drift Radio',
        artwork: t.artwork ? [{ src: t.artwork, sizes: '600x600', type: 'image/jpeg' }] : [],
      });
    }
    this.onChange(this);
  }

  toggle() {
    if (!this.current) return;
    this.playing ? this.pause() : this.resume();
  }
  resume() {
    this.audio.play().catch(() => {});
  }
  pause() {
    this.audio.pause();
  }
  next(auto = false) {
    if (this.index + 1 < this.queue.length) this.play(this.index + 1);
    else if (auto) { this.audio.pause(); this.onChange(this); }
  }
  prev() {
    if (this.audio.currentTime > 3) this.audio.currentTime = 0;
    else if (this.index > 0) this.play(this.index - 1);
  }
  seek(frac) {
    const d = this.audio.duration;
    if (Number.isFinite(d)) this.audio.currentTime = Math.max(0, Math.min(d, frac * d));
  }
}
