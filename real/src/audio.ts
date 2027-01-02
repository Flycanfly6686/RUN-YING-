// 聲音：全部是真實錄音（CC0），加上空間定位、殘響，被牆擋住會變悶
/** 聲音黏在會走動的人身上：人走到哪，聲音跟到哪（回音也比較少，聽得出方向） */
export const stick = (who: { x: number; z: number }, y: number): { x: number; y: number; z: number; who: true } => ({ y, who: true, get x() { return who.x; }, get z() { return who.z; } });
export class Sound {
  ctx!: AudioContext;
  private buf = new Map<string, AudioBuffer>();
  private raw = new Map<string, Promise<ArrayBuffer>>();
  private master!: GainNode; private wet!: GainNode; private low!: BiquadFilterNode;
  occluded: (x: number, y: number, z: number) => boolean = () => false;
  private live: { src: { x: number; y: number; z: number }; pan: PannerNode; lp: BiquadFilterNode; dull: number }[] = [];
  preload(names: string[]): Promise<unknown> { return Promise.all(names.map((n) => { const p = fetch(`./s/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }); this.raw.set(n, p); return p; })); }
  async start(): Promise<void> {
    const c = (this.ctx = new AudioContext()); void c.resume();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 8; comp.connect(c.destination);
    this.low = c.createBiquadFilter(); this.low.type = 'lowpass'; this.low.frequency.value = 20000; this.out = c.createGain(); this.out.gain.value = this.vol; this.low.connect(this.out); this.out.connect(comp);
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(this.low);
    const cv = c.createConvolver(), n = c.sampleRate * 1.3, ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, k = Math.exp(-t * 5.2) * 0.4; y += ((Math.random() * 2 - 1) - y) * Math.max(0.08, 0.6 - t * 0.7); d[i] = y * k; } for (const [t, a] of [[0.011, 0.5], [0.019, 0.35], [0.031, 0.25]]) d[Math.floor((t + ch * 0.002) * c.sampleRate)] += a; }
    cv.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0.55; cv.connect(this.wet); this.wet.connect(this.low); this.cv = cv;
    await Promise.all([...this.raw].map(async ([k, p]) => { this.buf.set(k, await c.decodeAudioData((await p).slice(0))); }));
  }
  private cv!: ConvolverNode; private out!: GainNode; private vol = 1; private voice = 1;
  volume(all: number, voice: number): void { this.vol = all; this.voice = voice; if (this.out) this.out.gain.value = all; }
  play(n: string, o: { v?: number; r?: number; at?: { x: number; y: number; z: number }; loop?: boolean; delay?: number; wet?: number; offset?: number; pan?: number; ref?: number } = {}): { stop(t?: number): void; gain: GainNode; rate?: AudioParam } {
    const c = this.ctx, b = this.buf.get(n); const g = c.createGain(); g.gain.value = (o.v ?? 1) * (n.startsWith('v_') ? this.voice : 1);
    if (!b) return { stop() {}, gain: g };
    const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = (o.r ?? 1); s.loop = !!o.loop; s.connect(g);
    let entry: (typeof this.live)[0] | null = null; let out: AudioNode = g;
    if (o.at) {
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = this.occluded(o.at.x, o.at.y, o.at.z) ? (o.ref ? 1300 : 750) : 18000;
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.ref ?? 1.1; p.rolloffFactor = 1.25; p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z;
      g.connect(lp); lp.connect(p); out = p; entry = { src: o.at, pan: p, lp, dull: o.ref ? 1300 : 750 }; this.live.push(entry);
    }
    if (o.pan) { const sp = c.createStereoPanner(); sp.pan.value = o.pan; out.connect(sp); out = sp; }
    out.connect(this.master); const w = c.createGain(); w.gain.value = o.wet ?? (o.at && 'who' in o.at ? 0.16 : 0.5); out.connect(w); w.connect(this.cv);
    s.start(c.currentTime + (o.delay ?? 0), o.offset ?? 0);
    s.onended = () => { if (entry) this.live.splice(this.live.indexOf(entry), 1); setTimeout(() => out.disconnect(), 1500); };
    return { gain: g, rate: s.playbackRate, stop: (t = 0.05) => { g.gain.setTargetAtTime(0, c.currentTime, Math.max(0.01, t / 3)); try { s.stop(c.currentTime + t * 2); } catch { /* 已停 */ } } };
  }
  /** 椅輪在地毯上滾：雜訊＋四顆輪子的喀喀聲，速度由外面控制 */
  roll(at: { x: number; y: number; z: number }): { stop(t?: number): void; gain: GainNode; rate: AudioParam } {
    if (!this.buf.has('roll')) { const c = this.ctx, n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let y = 0, z = 0; for (let i = 0; i < n; i++) { y += ((Math.random() * 2 - 1) - y) * 0.09; z += (y - z) * 0.25; d[i] = z * 1.5; } for (let k = 0; k < 26; k++) { const o = Math.floor((k / 26 + (k % 3) * 0.006) * n), f = 210 + (k % 4) * 60, a = 0.28 + (k % 3) * 0.14; for (let i = 0; i < 2600 && o + i < n; i++) d[o + i] += Math.sin((i / c.sampleRate) * f * 6.283) * Math.exp(-i / 380) * a; } this.buf.set('roll', b); }
    return this.play('roll', { at, loop: true, v: 0, wet: 0.9 }) as { stop(t?: number): void; gain: GainNode; rate: AudioParam };
  }
  /** 用錄音裡一下一下的按鍵聲，排成固定節奏的打字聲。at：每一下的秒數；len：一圈多長；r：音高 */
  keys(name: string, at: number[], len: number, r: number): void {
    const src = this.buf.get('type1'); if (!src || this.buf.has(name)) return; const c = this.ctx, sr = c.sampleRate, n = Math.floor(len * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), s = src.getChannelData(0), q = src.sampleRate;
    at.forEach((t, k) => { const o = [0.305, 0.515, 0.725, 1.775, 1.965][k % 5] * q, L = Math.floor((0.17 * sr) / r); for (let i = 0; i < L; i++) { const e = Math.min(1, i / (0.002 * sr)) * Math.min(1, (L - i) / (0.05 * sr)); d[(Math.floor(t * sr) + i) % n] += (s[Math.floor(o + (i * r * q) / sr)] ?? 0) * e; } });
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] *= 0.5 / (m || 1); this.buf.set(name, b);
  }
  len(n: string): number { return this.buf.get(n)?.duration ?? 0; }
  /** 底噪：空調低頻＋日光燈的 120Hz 嗡聲 */
  hum(): { set(v: number): void } {
    const c = this.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    const n = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = n.getChannelData(0); let y = 0; for (let i = 0; i < d.length; i++) { y += ((Math.random() * 2 - 1) - y) * 0.02; d[i] = y * 3.2; }
    const s = c.createBufferSource(); s.buffer = n; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 190; s.connect(f); f.connect(g); s.start();
    for (const [fr, a] of [[60, 0.05], [120, 0.028], [240, 0.008]]) { const o = c.createOscillator(), q = c.createGain(); o.frequency.value = fr; q.gain.value = a; o.connect(q); q.connect(g); o.start(); }
    return { set: (v) => g.gain.setTargetAtTime(v, c.currentTime, 0.12) };
  }
  muffle(on: boolean): void { this.low.frequency.setTargetAtTime(on ? 420 : 20000, this.ctx.currentTime, 0.15); }
  listen(p: { x: number; y: number; z: number }, f: { x: number; y: number; z: number }): void {
    if (!this.ctx) return; const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) { l.positionX.setTargetAtTime(p.x, t, 0.02); l.positionY.setTargetAtTime(p.y, t, 0.02); l.positionZ.setTargetAtTime(p.z, t, 0.02); l.forwardX.setTargetAtTime(f.x, t, 0.02); l.forwardY.setTargetAtTime(f.y, t, 0.02); l.forwardZ.setTargetAtTime(f.z, t, 0.02); }
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
    for (const e of this.live) { e.pan.positionX.setTargetAtTime(e.src.x, t, 0.03); e.pan.positionZ.setTargetAtTime(e.src.z, t, 0.03); e.lp.frequency.setTargetAtTime(this.occluded(e.src.x, e.src.y, e.src.z) ? e.dull : 18000, t, 0.12); }
  }
}
