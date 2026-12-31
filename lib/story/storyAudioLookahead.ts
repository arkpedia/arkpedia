interface Entry<T> {
  asset: T;
  request?: AbortController;
  data?: Promise<AudioBuffer>;
  bytes?: Promise<ArrayBuffer | undefined>;
  consumed?: boolean;
  failed?: boolean;
  size?: number;
}

/** Two items at most, one speculative decode at a time. This cache never
 * creates voices. Playback takes ownership even if the read is in flight. */
export class AudioLookahead<T> {
  private entries: Entry<T>[] = [];
  private timer?: number;
  private decoding = false;
  private ctx?: AudioContext;

  constructor(
    private read: (asset: T, signal: AbortSignal) => Promise<ArrayBuffer>,
    private budget: number,
    private allowed: (asset: T) => boolean = () => true,
    private eager = false,
  ) {}

  pause() {
    window.clearTimeout(this.timer);
    this.ctx = undefined;
  }

  clear() {
    this.pause();
    for (const item of this.entries) if (!item.consumed) item.request?.abort();
    this.entries = [];
  }

  update(assets: readonly T[], ctx: AudioContext, prepared?: { file:T; request:AbortController; bytes:Promise<ArrayBuffer | undefined> }) {
    if (this.ctx === ctx && assets.length === this.entries.length &&
      assets.every((asset, i) => asset === this.entries[i].asset)) return;
    this.ctx = ctx;
    const next = assets.slice(0, 2).map(asset => this.entries.find(e => e.asset === asset)
      ?? (prepared && prepared.file === asset ? { asset, request:prepared.request, bytes:prepared.bytes } : { asset }));
    for (const item of this.entries) if (!item.consumed && !next.includes(item)) item.request?.abort();
    this.entries = next;
    this.schedule();
  }

  take(asset: T) {
    const entry = this.entries.find(e => e.asset === asset);
    if (!entry) return;
    entry.consumed = true;
    return entry.data;
  }

  schedule() {
    window.clearTimeout(this.timer);
    if (!this.ctx || this.decoding || !this.entries.some(e => !e.consumed && !e.data && !e.failed)) return;
    this.timer = window.setTimeout(() => this.warm(), this.eager ? 0 : 160);
  }

  private warm() {
    const ctx = this.ctx;
    const entry = this.entries.find(e => !e.consumed && !e.data && !e.failed);
    if (!entry || !ctx || document.hidden || (!this.eager && ctx.state !== 'running') || !this.allowed(entry.asset)) return;
    this.decoding = true;
    const request = entry.request ??= new AbortController();
    const input = entry.bytes ?? this.read(entry.asset, request.signal);
    entry.bytes = undefined;
    entry.data = input.then(bytes => {
      if (!bytes) throw Error('Lookahead unavailable');
      if (request.signal.aborted) throw Error('Lookahead cancelled');
      return ctx.decodeAudioData(bytes);
    });
    void entry.data.then(buffer => {
      if (!this.entries.includes(entry) || entry.consumed) return;
      entry.size = buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;
      if (this.entries.reduce((sum, e) => sum + (e.size ?? 0), 0) > this.budget) {
        entry.data = entry.size = undefined;
        entry.failed = true;
      }
    }, () => {
      // Do not retry on every line. Playback can still make a normal request.
      entry.data = undefined;
      entry.failed = true;
    }).finally(() => {
      this.decoding = false;
      this.schedule();
    });
  }
}
