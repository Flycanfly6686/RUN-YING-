// 程式產生的音效（原型階段不使用音檔）
import { settings, onSettingsChange } from './settings';
import { jolt } from './postfx';

type Wave = OscillatorType;

class Sfx {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private hum: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode } | null = null;
  private muted = false;

  constructor() {
    onSettingsChange(() => this.applyVolume());
  }

  /** 第一次使用者互動時呼叫（UI 文件 §4、§15） */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.applyVolume();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyVolume();
  }

  applyVolume(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : settings.master / 100;
  }

  private tone(freq: number, dur: number, type: Wave = 'square', vol = 0.2, slideTo?: number, delay = 0, dest?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(dest ?? this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, q = 1, delay = 0, type: BiquadFilterType = 'bandpass', dest?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest ?? this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // ── 槍聲匯流排：飽和＋壓縮（厚重感）＋辦公室殘響 ──
  private gunIn: GainNode | null = null;
  private gun(): AudioNode | null {
    const ctx = this.ctx;
    if (!ctx || !this.master) return null;
    if (this.gunIn) return this.gunIn;
    const input = ctx.createGain();
    // 軟削波：把瞬間的衝擊壓得更「肥」
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 6;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    input.connect(shaper).connect(comp).connect(out).connect(this.master);
    // 殘響：1.3 秒、高頻衰減比較快（像水泥牆的辦公室）
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 1.3);
    const ir = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const tt = i / len;
        const damp = 0.25 + 0.7 * tt;
        lp += (Math.random() * 2 - 1 - lp) * (1 - damp);
        d[i] = lp * Math.pow(1 - tt, 2.6) * (i < rate * 0.008 ? 0 : 1);
      }
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    comp.connect(verb).connect(wet).connect(this.master);
    this.gunIn = input;
    return input;
  }
  /** 一發槍響的共通層：爆裂＋火藥＋低頻重擊＋次低頻＋尾音 */
  private shot(o: { crack: number; body: number; bodyF: number; bodyDur: number; thump: number; thumpF: number; sub: number; tail: number; tailDur: number; thumpDur?: number; subDur?: number }): void {
    const bus = this.gun();
    if (!bus) return;
    const v = 0.94 + Math.random() * 0.12; // 每發音高略有不同
    this.noise(0.012, o.crack, 3800 * v, 0.7, 0, 'highpass', bus); // 槍口爆裂
    this.noise(o.bodyDur, o.body, o.bodyF * v, 0.6, 0.002, 'lowpass', bus); // 火藥
    this.tone(o.thumpF * v, o.thumpDur ?? 0.16, 'sine', o.thump, 38, 0, bus); // 胸口那一下
    this.tone(o.thumpF * 0.5 * v, 0.1, 'triangle', o.thump * 0.5, 30, 0.004, bus);
    this.tone(55 * v, o.subDur ?? 0.34, 'sine', o.sub, 26, 0.006, bus); // 次低頻
    this.noise(o.tailDur, o.tail, 700 * v, 0.5, 0.03, 'lowpass', bus); // 回音尾巴
  }
  /** 金屬零件的「喀」 */
  private clack(vol: number, delay: number, freq = 2600): void {
    const bus = this.gun() ?? undefined;
    this.noise(0.025, vol, freq, 5, delay, 'bandpass', bus);
    this.tone(freq * 0.42, 0.03, 'triangle', vol * 0.5, freq * 0.3, delay, bus);
    this.tone(190, 0.05, 'sine', vol * 0.6, 120, delay, bus);
  }
  /** 彈殼／訂書針掉在地上 */
  private tink(delay: number): void {
    const f = 3800 + Math.random() * 1400;
    this.tone(f, 0.06, 'sine', 0.04, undefined, delay);
    this.tone(f * 1.33, 0.05, 'sine', 0.025, undefined, delay + 0.07);
  }

  // ── UI ──
  menuMove(): void {
    this.noise(0.03, 0.25, 3200, 2);
  }
  /** 打卡機「嗶」 */
  beep(): void {
    this.tone(1250, 0.08, 'square', 0.12);
    this.tone(1250, 0.16, 'square', 0.12, undefined, 0.11);
  }
  back(): void {
    this.noise(0.18, 0.3, 500, 0.7);
  }
  pickup(): void {
    this.tone(660, 0.07, 'square', 0.1);
    this.tone(990, 0.1, 'square', 0.1, undefined, 0.07);
  }
  paper(): void {
    this.noise(0.25, 0.25, 2500, 0.5);
  }
  notify(): void {
    this.tone(880, 0.08, 'sine', 0.18);
    this.tone(1320, 0.14, 'sine', 0.18, undefined, 0.1);
  }

  /** 召喚陣：低頻往上爬＋嘶嘶聲 */
  summon(): void {
    this.tone(70, 1.1, 'sawtooth', 0.22, 220);
    this.tone(140, 1.1, 'square', 0.06, 440, 0.1);
    this.noise(1.0, 0.18, 2600, 0.6);
  }

  /** 碎紙霰彈槍：最重的一聲＋碎紙＋泵動上膛 */
  shredder(): void {
    this.shot({ crack: 1, body: 1, bodyF: 850, bodyDur: 0.34, thump: 1.1, thumpF: 80, thumpDur: 0.26, sub: 1, subDur: 0.6, tail: 0.42, tailDur: 1.5 });
    const bus = this.gun() ?? undefined;
    // 第二層低頻：像大口徑在胸口炸開，比第一下晚一點點
    this.tone(48, 0.45, 'sine', 0.7, 24, 0.012, bus);
    this.tone(120, 0.12, 'triangle', 0.45, 45, 0.003, bus);
    // 低頻的悶爆（濾掉高頻的噪音）
    this.noise(0.22, 0.75, 260, 0.7, 0.004, 'lowpass', bus);
    // 遠處牆面反彈回來的第二聲
    this.noise(0.4, 0.16, 420, 0.6, 0.11, 'lowpass', bus);
    this.noise(0.12, 0.12, 1600, 0.8, 0.01, 'bandpass', bus); // 碎紙
    // 泵動：往後、往前
    this.clack(0.35, 0.2, 1700);
    this.clack(0.42, 0.37, 2200);
    this.tink(0.6);
  }
  /** 釘槍：氣動的重「碰」＋排氣聲 */
  nail(): void {
    this.shot({ crack: 0.6, body: 0.55, bodyF: 2400, bodyDur: 0.07, thump: 0.6, thumpF: 170, sub: 0.3, tail: 0.14, tailDur: 0.45 });
    this.noise(0.05, 0.08, 6000, 0.7, 0.03, 'highpass', this.gun() ?? undefined); // 排氣
    if (Math.random() < 0.4) this.tink(0.35 + Math.random() * 0.2);
  }
  /** 碳粉匣爆開 */
  explode(): void {
    this.noise(0.6, 0.5, 300, 0.5, 0, 'lowpass');
    this.tone(60, 0.5, 'sine', 0.4, 30);
  }

  /** 天花板廣播的提示音（叮～咚～叮） */
  chime(): void {
    this.tone(784, 0.35, 'sine', 0.22);
    this.tone(622, 0.35, 'sine', 0.22, undefined, 0.38);
    this.tone(523, 0.6, 'sine', 0.22, undefined, 0.76);
  }

  /** 跳躍：衣服摩擦＋輕微吸氣 */
  jump(): void {
    this.noise(0.08, 0.18, 1400, 0.6);
  }
  /** 落地：地毯悶響 */
  land(): void {
    this.tone(110, 0.08, 'sine', 0.3, 60);
    this.noise(0.06, 0.2, 500, 0.8);
  }

  /** 拆下通風口的鐵網蓋：金屬刮一下、哐啷掉地 */
  ventOpen(): void {
    this.noise(0.12, 0.25, 3200, 0.5);
    this.tone(620, 0.25, 'square', 0.12, 380);
    setTimeout(() => {
      this.tone(410, 0.3, 'square', 0.14, 300);
      this.tone(870, 0.2, 'triangle', 0.1, 700);
      this.noise(0.1, 0.3, 2500, 0.8);
    }, 260);
  }
  /** 美工刀劃過空氣：細而尖的咻 */
  cutterSwing(): void {
    this.noise(0.1, 0.32, 4200, 0.45);
    this.tone(1900, 0.09, 'sine', 0.05, 900);
  }

  // ── 戰鬥 ──
  swing(): void {
    this.noise(0.12, 0.3, 1800, 0.8);
  }
  hit(): void {
    this.tone(150, 0.12, 'sine', 0.5, 60);
    this.noise(0.08, 0.35, 900, 1);
  }
  /** 重擊（滅火器、蓄滿的球桿） */
  heavyHit(): void {
    this.tone(90, 0.25, 'sine', 0.7, 35);
    this.noise(0.16, 0.5, 500, 0.8);
    this.tone(600, 0.15, 'triangle', 0.12, 300, 0.02);
  }
  /** 雨傘擋下東西 */
  block(): void {
    this.noise(0.06, 0.4, 2400, 1.5);
    this.tone(320, 0.08, 'square', 0.1, 180);
  }
  hurt(): void {
    this.tone(95, 0.3, 'sawtooth', 0.3, 45);
    this.noise(0.15, 0.25, 400, 0.8);
  }
  rise(): void {
    this.tone(320, 0.7, 'sawtooth', 0.08, 80);
    this.noise(0.5, 0.08, 300, 2);
  }
  glitch(): void {
    for (let i = 0; i < 4; i++) this.tone(200 + Math.random() * 1600, 0.05, 'square', 0.06, undefined, i * 0.06);
  }
  execute(): void {
    this.noise(0.3, 0.45, 600, 0.6);
    this.tone(70, 0.35, 'sine', 0.6, 35, 0.05);
  }
  /** 訂書機「喀嚓」 */
  /** 訂書手槍：手槍級的「碰」＋滑套回位＋訂書針落地 */
  staple(): void {
    this.shot({ crack: 0.75, body: 0.7, bodyF: 1800, bodyDur: 0.12, thump: 0.75, thumpF: 140, sub: 0.45, tail: 0.22, tailDur: 0.75 });
    this.clack(0.18, 0.045, 3000);
    this.tink(0.4 + Math.random() * 0.15);
  }
  /** 爆頭：清脆的金屬「叮」（打到頭盔那種）＋一下悶擊 */
  headshot(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    // 非整數倍的泛音＝金屬感
    const f = 1850 + Math.random() * 80;
    this.tone(f, 0.32, 'sine', 0.32);
    this.tone(f * 2.76, 0.18, 'sine', 0.16);
    this.tone(f * 5.4, 0.08, 'sine', 0.08);
    this.tone(f * 1.5, 0.22, 'triangle', 0.06, f * 1.45);
    this.noise(0.015, 0.5, 6000, 0.8, 0, 'highpass'); // 撞擊瞬間
    this.tone(160, 0.09, 'sine', 0.35, 70); // 悶擊
  }
  /** 日光燈閃的時候「滋」一聲（很小聲） */
  /** 人資長的腳步（皮鞋「叩」）：vol 隨距離、pan 左右（-1～1）、隔牆會變悶 */
  footstep(vol: number, pan: number, muffled: boolean, running: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || vol <= 0.02) return;
    const pn = ctx.createStereoPanner();
    pn.pan.value = Math.max(-1, Math.min(1, pan));
    pn.connect(this.master);
    const v = Math.min(1, vol) * (running ? 1.15 : 1);
    if (!muffled) this.noise(0.025, 0.3 * v, 3000, 4, 0, 'bandpass', pn); // 鞋跟
    this.noise(0.06, 0.32 * v, muffled ? 500 : 1100, 2, 0.005, 'bandpass', pn);
    this.tone(muffled ? 70 : 95, 0.08, 'sine', 0.32 * v, 55, 0, pn);
    setTimeout(() => pn.disconnect(), 400);
  }
  // ───────────────────── 怪物的存在感：喘氣、笑聲（分左右、隔牆變悶） ─────────────────────
  /** 一條「從某個方向傳來」的聲音線路；用完自己斷開 */
  private voiceBus(pan: number, muffled: boolean, life: number): AudioNode | null {
    const ctx = this.ctx;
    if (!ctx || !this.master) return null;
    const pn = ctx.createStereoPanner();
    pn.pan.value = Math.max(-1, Math.min(1, pan));
    pn.connect(this.master);
    let input: AudioNode = pn;
    if (muffled) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 650;
      lp.connect(pn);
      input = lp;
    }
    setTimeout(() => {
      pn.disconnect();
      if (input !== pn) input.disconnect();
    }, life * 1000 + 300);
    return input;
  }

  /** 一口氣：濾過的雜訊，慢慢大聲再慢慢收（吸氣比較高、吐氣比較低） */
  private breathPuff(dest: AudioNode, t0: number, dur: number, vol: number, freq: number, q: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t0);
    f.frequency.linearRampToValueAtTime(freq * 0.8, t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  /**
   * 喘氣：坐著的（還沒醒）是又慢又沙啞的呼吸；醒著在找你的是急促的喘
   * vol 0～1（隨距離）、pan -1～1、muffled＝隔著牆
   */
  breath(vol: number, pan: number, muffled: boolean, fast: boolean): void {
    if (!this.ctx || !this.noiseBuf || vol <= 0.02) return;
    const n = fast ? 2 : 1;
    const inT = fast ? 0.28 : 0.75;
    const outT = fast ? 0.32 : 1.0;
    const gap = fast ? 0.05 : 0.2;
    const life = n * (inT + outT + gap) + 0.2;
    const bus = this.voiceBus(pan, muffled, life);
    if (!bus) return;
    const v = Math.min(1, vol) * (muffled ? 0.7 : 1);
    let t = this.ctx.currentTime + 0.01;
    for (let i = 0; i < n; i++) {
      this.breathPuff(bus, t, inT, 0.16 * v, fast ? 1500 : 1100, 0.9);
      t += inT + gap * 0.3;
      this.breathPuff(bus, t, outT, 0.2 * v, fast ? 900 : 620, 0.8);
      // 喉嚨的沙啞
      this.tone(fast ? 95 : 72, outT * 0.9, 'sawtooth', 0.018 * v, fast ? 80 : 60, t - this.ctx.currentTime, bus);
      t += outT + gap;
    }
  }

  /** 詭異的笑聲：「嘻嘻嘻……」一聲比一聲低、越來越慢，最後拖長 */
  giggle(vol: number, pan: number, muffled: boolean): void {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.02) return;
    const n = 4 + Math.floor(Math.random() * 3);
    const bus = this.voiceBus(pan, muffled, n * 0.2 + 0.8);
    if (!bus) return;
    // 嗓音：鋸齒波過一個像「ㄧ」的共振峰
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = 2300;
    formant.Q.value = 2.5;
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 420;
    body.gain.value = 8;
    formant.connect(bus);
    body.connect(bus);
    const v = Math.min(1, vol) * (muffled ? 0.75 : 1);
    const base = 520 + Math.random() * 120;
    let t = 0;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const f = base * Math.pow(0.93, i) * (1 + (Math.random() - 0.5) * 0.04);
      const dur = last ? 0.55 : 0.1 + i * 0.012;
      const at = ctx.currentTime + t;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, at);
      osc.frequency.exponentialRampToValueAtTime(f * (last ? 0.6 : 0.82), at + dur);
      // 抖音（不太像人）
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = last ? 7 : 11;
      lg.gain.value = f * 0.04;
      lfo.connect(lg).connect(osc.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(0.11 * v, at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(g);
      g.connect(formant);
      g.connect(body);
      osc.start(at);
      lfo.start(at);
      osc.stop(at + dur + 0.02);
      lfo.stop(at + dur + 0.02);
      // 每一聲前面帶一點氣音
      this.noise(dur * 0.6, 0.05 * v, 3200, 1.5, t, 'bandpass', bus);
      t += dur + 0.06 + i * 0.015;
    }
    setTimeout(() => {
      formant.disconnect();
      body.disconnect();
    }, (t + 0.6) * 1000);
  }

  /** 心跳（vol 可調） */
  heartbeatSoft(vol: number): void {
    const v = Math.max(0.05, Math.min(1, vol));
    this.tone(55, 0.12, 'sine', 0.5 * v, 40);
    this.tone(50, 0.14, 'sine', 0.4 * v, 38, 0.22);
  }
  /** 抽搐瞬移：骨頭「喀」一聲 */
  boneCrack(vol = 1): void {
    const v = Math.max(0.05, Math.min(1, vol));
    this.noise(0.03, 0.5 * v, 2600, 5);
    this.noise(0.05, 0.3 * v, 1200, 4, 0.025);
    this.tone(95, 0.09, 'triangle', 0.25 * v, 60);
  }
  // ───────────────────── 新怪物（v1.25） ─────────────────────
  /** 印表機頭開機：馬達往上爬的嗡聲＋喀喀兩下 */
  printerWake(): void {
    this.tone(180, 0.7, 'square', 0.05, 720);
    this.tone(90, 0.8, 'sawtooth', 0.06, 130);
    this.noise(0.04, 0.3, 2400, 5, 0.3);
    this.noise(0.04, 0.3, 2000, 5, 0.55);
  }
  /** 進紙：滾輪＋紙張摩擦（一小段） */
  printerFeed(v = 1): void {
    const k = Math.max(0.05, Math.min(1, v));
    this.noise(0.1, 0.14 * k, 2600, 2);
    this.tone(170, 0.1, 'square', 0.035 * k, 190);
  }
  /** 一疊紙噴出來 */
  paperBurst(v = 1): void {
    const k = Math.max(0.05, Math.min(1, v));
    this.noise(0.35, 0.32 * k, 3200, 0.7, 0, 'highpass');
    this.noise(0.2, 0.18 * k, 1500, 1, 0.05);
    for (let i = 0; i < 5; i++) this.noise(0.03, 0.12 * k, 4000 + i * 300, 4, 0.04 + i * 0.03);
  }
  /** 卡紙：齒輪磨擦、喀喀喀 */
  printerJam(): void {
    this.tone(90, 0.45, 'sawtooth', 0.12, 70);
    for (let i = 0; i < 5; i++) this.noise(0.04, 0.3, 900 + Math.random() * 400, 3, i * 0.08);
  }
  /** 碳粉噴出來：悶悶的「噗」＋嘶 */
  tonerPuff(): void {
    this.noise(0.5, 0.55, 380, 0.7, 0, 'lowpass');
    this.noise(0.8, 0.18, 2400, 0.5, 0.05, 'highpass');
    this.tone(70, 0.3, 'sine', 0.4, 40);
  }
  /** 椅子醒來：吱——的一聲＋手指一根一根折響 */
  chairWake(): void {
    this.tone(320, 0.45, 'sawtooth', 0.07, 170);
    for (let i = 0; i < 5; i++) this.noise(0.025, 0.35, 2600 + Math.random() * 900, 6, 0.15 + i * 0.07);
  }
  /** 椅子撲過來 */
  chairLunge(): void {
    this.tone(260, 0.18, 'sawtooth', 0.08, 420);
    for (let i = 0; i < 6; i++) this.noise(0.014, 0.22, 3400 + Math.random() * 1500, 6, i * 0.03);
  }
  /** 椅子的吱嘎聲 */
  chairCreak(v = 1): void {
    const k = Math.max(0.05, Math.min(1, v));
    this.tone(240 + Math.random() * 80, 0.22, 'sawtooth', 0.05 * k, 180);
  }
  /** 吸氣（尖叫前）：越吸越高 */
  screamInhale(): void {
    for (let i = 0; i < 8; i++) this.noise(0.14, 0.05 + i * 0.012, 500 + i * 260, 2, i * 0.11);
    this.tone(220, 0.9, 'sine', 0.05, 440);
  }
  /** 尖叫：好幾個走音的鋸齒波疊在一起，刺耳 */
  scream(k = 1): void {
    for (const [f, to, v] of [[980, 760, 0.16], [1240, 900, 0.12], [1610, 1180, 0.1], [520, 380, 0.12]] as Array<[number, number, number]>)
      this.tone(f, 1.2, 'sawtooth', v * k, to);
    this.noise(1.1, 0.45 * k, 2200, 0.6);
    this.noise(0.9, 0.3 * k, 5200, 0.8, 0.1);
  }
  /** 低語（接線生背對著你：「您好，請稍候……」） */
  whisper(v = 1): void {
    const k = Math.max(0.03, Math.min(1, v));
    for (let i = 0; i < 4; i++) this.noise(0.12 + Math.random() * 0.1, 0.07 * k, 1800 + Math.random() * 1600, 3, i * 0.16 + Math.random() * 0.05);
  }
  /** 紙板在地上拖（立牌移動，你沒看到的時候） */
  scrape(v = 1): void {
    const k = Math.max(0.03, Math.min(1, v));
    this.noise(0.2, 0.22 * k, 700, 0.9);
    this.noise(0.12, 0.12 * k, 1800, 1.5, 0.04);
  }
  /** 立牌撲上來：紙板「啪」一聲壓扁 */
  mannequinHit(): void {
    this.noise(0.12, 0.6, 900, 0.8);
    this.tone(110, 0.25, 'sine', 0.5, 60);
    this.noise(0.4, 0.25, 500, 1, 0.05);
  }
  /** 天花板上的東西要掉下來了：尖叫 */
  ceilingShriek(): void {
    this.tone(1700, 0.35, 'sawtooth', 0.2, 820);
    this.tone(1230, 0.3, 'sawtooth', 0.14, 700, 0.03);
    this.noise(0.3, 0.3, 2800, 0.8);
  }
  /** 一個人從天花板摔下來 */
  bodyDrop(v = 1): void {
    const k = Math.max(0.1, Math.min(1, v));
    this.tone(75, 0.35, 'sine', 0.6 * k, 38);
    this.noise(0.25, 0.4 * k, 300, 0.8);
    this.noise(0.06, 0.3 * k, 2400, 4, 0.02);
  }
  /** 倒爬：手指、指甲敲在地上的細碎聲 */
  skitter(vol = 1): void {
    const v = Math.max(0.03, Math.min(1, vol));
    for (let i = 0; i < 3; i++) this.noise(0.015, 0.14 * v, 3200 + Math.random() * 1500, 6, i * 0.045 + Math.random() * 0.02);
  }
  /** 抽屜自己滑開：金屬滑軌摩擦＋撞到底的「喀」（vol 隨距離） */
  drawer(vol = 1): void {
    const v = Math.max(0.05, Math.min(1, vol));
    this.noise(0.32, 0.16 * v, 1400, 3);
    this.noise(0.28, 0.09 * v, 600, 2, 0.03);
    this.tone(320, 0.25, 'sawtooth', 0.02 * v, 260);
    this.noise(0.05, 0.4 * v, 2000, 6, 0.3);
    this.tone(140, 0.12, 'triangle', 0.22 * v, 90, 0.3);
  }
  /** 櫃子裡面的敲擊聲（兩三下） */
  cabinetKnock(vol = 1): void {
    const v = Math.max(0.05, Math.min(1, vol));
    for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
      this.tone(170 + Math.random() * 30, 0.08, 'triangle', 0.3 * v, 110, i * 0.22);
      this.noise(0.04, 0.2 * v, 900, 2, i * 0.22);
    }
  }
  /** 嗡嗡聲的大小（1 = 平常；靠近機房會變大） */
  private humMul = 1;
  humLevel(mul: number): void {
    if (!this.hum || !this.ctx || Math.abs(mul - this.humMul) < 0.05) return;
    this.humMul = mul;
    this.hum.gain.gain.setTargetAtTime(0.05 * mul, this.ctx.currentTime, 0.4);
  }
  lampBuzz(): void {
    this.tone(120, 0.06, 'sawtooth', 0.025);
    this.noise(0.03, 0.04, 4000, 2);
  }
  /** 空膛：乾乾的「喀」 */
  empty(): void {
    this.noise(0.02, 0.35, 2400, 8);
    this.tone(900, 0.015, 'triangle', 0.12, 500);
  }
  /** 換彈：退匣、插匣、拉滑套 */
  reload(): void {
    this.clack(0.3, 0, 1500);
    this.noise(0.12, 0.08, 900, 1.5, 0.05); // 彈匣滑出
    this.clack(0.4, 0.38, 1900); // 插進去
    this.tone(140, 0.08, 'sine', 0.2, 80, 0.38);
    this.clack(0.35, 0.68, 2600); // 拉滑套
    this.clack(0.45, 0.78, 3200); // 回位
  }
  /** 置物櫃的門被用力拉開 */
  lockerSlam(): void {
    this.noise(0.25, 0.5, 900, 1.2, 0, 'bandpass');
    this.tone(140, 0.3, 'square', 0.18, 60);
  }
  doorUnlock(): void {
    this.noise(0.05, 0.4, 1500, 3);
    this.tone(180, 0.08, 'square', 0.2, 120, 0.06);
  }
  /** 跳出式驚嚇（受「驚嚇音量上限」影響的地方之後再接） */
  scare(): void {
    jolt(1);
    this.tone(1400, 0.5, 'sawtooth', 0.35, 300);
    this.tone(90, 0.6, 'sawtooth', 0.45, 40);
    this.noise(0.5, 0.5, 2000, 0.5);
  }
  dodge(): void {
    this.noise(0.15, 0.2, 1200, 0.5, 0, 'highpass');
  }
  /** 鍵盤聲（環境） */
  key(vol: number): void {
    this.noise(0.018, vol, 3800 + Math.random() * 1500, 3);
  }

  // ── 演出 ──
  private phoneBus: GainNode | null = null;
  phoneRing(): void {
    const ctx = this.ctx;
    let bus: AudioNode | undefined;
    if (ctx && this.master) {
      this.phoneBus = ctx.createGain();
      this.phoneBus.connect(this.master);
      bus = this.phoneBus;
    }
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 8; j++) {
        const d = i * 1.8 + j * 0.1;
        this.tone(440, 0.05, 'sine', 0.12, undefined, d, bus);
        this.tone(480, 0.05, 'sine', 0.12, undefined, d, bus);
      }
    }
  }
  /** 接起來：剩下的鈴聲馬上停 */
  stopPhone(): void {
    const ctx = this.ctx;
    if (!ctx || !this.phoneBus) return;
    this.phoneBus.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    const b = this.phoneBus;
    setTimeout(() => b.disconnect(), 300);
    this.phoneBus = null;
  }
  /** 電梯門滑動 */
  elevatorDoor(): void {
    this.noise(1.0, 0.12, 600, 0.8, 0, 'bandpass');
    this.tone(90, 0.9, 'triangle', 0.08, 70);
  }
  /** 電梯運轉的低鳴（每兩秒補一次） */
  elevatorHum(): void {
    this.tone(48, 2.4, 'sine', 0.16, 46);
    this.noise(2.3, 0.05, 140, 0.6, 0, 'lowpass');
  }
  // ── 倒塌 ──
  /** 天花板嘎吱作響、裂開（倒塌前的預警） */
  creak(): void {
    this.tone(62, 1.3, 'sawtooth', 0.12, 44);
    this.tone(95, 0.9, 'triangle', 0.08, 70, 0.25);
    this.tone(820, 0.7, 'sine', 0.025, 610, 0.4);
    for (let i = 0; i < 6; i++) this.noise(0.05, 0.18, 1600 + Math.random() * 1600, 2.5, 0.1 + i * 0.17 + Math.random() * 0.08);
  }
  /** 小碎片、掉灰 */
  debrisTick(v = 1): void {
    this.noise(0.04 + Math.random() * 0.04, 0.22 * v, 1200 + Math.random() * 2400, 1.6);
  }
  /** 整片天花板砸下來（v：距離衰減 0–1） */
  collapse(v = 1): void {
    this.noise(1.4, 0.9 * v, 380, 0.5, 0, 'lowpass');
    this.tone(55, 0.9, 'sine', 0.8 * v, 28);
    this.tone(110, 0.4, 'square', 0.18 * v, 45);
    for (let i = 0; i < 10; i++) this.noise(0.08 + Math.random() * 0.12, (0.25 + Math.random() * 0.3) * v, 700 + Math.random() * 2600, 1.2, 0.05 + Math.random() * 0.9);
    // 日光燈管碎掉
    this.noise(0.25, 0.3 * v, 6500, 1.5, 0.18);
    this.noise(0.18, 0.22 * v, 8000, 2, 0.42);
    // 鐵條
    this.tone(1240, 0.5, 'triangle', 0.06 * v, 1180, 0.3);
    this.tone(1710, 0.4, 'triangle', 0.04 * v, 1650, 0.33);
  }
  /** 電梯：鋼索斷一下 */
  cableSnap(): void {
    this.noise(0.12, 0.8, 2200, 1.0);
    this.tone(180, 0.6, 'sawtooth', 0.3, 40);
    this.noise(1.2, 0.35, 300, 0.7, 0.1, 'lowpass');
  }
  /** 電梯：緊急煞車 */
  brakeScreech(): void {
    this.tone(2400, 1.4, 'sawtooth', 0.06, 1900);
    this.tone(2460, 1.4, 'sawtooth', 0.05, 2000);
    this.noise(1.4, 0.25, 3200, 3);
    this.tone(70, 0.5, 'sine', 0.6, 30, 1.3);
  }
  elevatorDing(): void {
    this.tone(1046, 0.9, 'sine', 0.2);
    this.tone(784, 1.2, 'sine', 0.2, undefined, 0.35);
  }
  blackout(): void {
    this.tone(60, 1.8, 'sawtooth', 0.4, 25);
    this.noise(1.2, 0.4, 150, 0.5, 0, 'lowpass');
  }
  printer(): void {
    for (let i = 0; i < 10; i++) this.noise(0.12, 0.18, 1400, 1.5, i * 0.16);
  }
  heartbeat(): void {
    this.tone(55, 0.12, 'sine', 0.5, 40);
    this.tone(50, 0.14, 'sine', 0.4, 38, 0.22);
  }

  /** 停電後的日光燈／機器嗡嗡聲 */
  startHum(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.hum) return;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    osc2.type = 'sine';
    osc2.frequency.value = 110.7;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 2);
    osc.connect(f);
    osc2.connect(f);
    f.connect(gain).connect(this.master);
    osc.start();
    osc2.start();
    this.hum = { osc, osc2, gain };
    this.humMul = 1;
  }

  // ── 1F：雨聲、大廳音樂 ──
  private rainNode: { src: AudioBufferSourceNode; f: BiquadFilterNode; gain: GainNode } | null = null;
  /** 雨聲：vol 0 會漸漸停；muffled＝隔著玻璃門 */
  rainLevel(vol: number, muffled: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    if (!this.rainNode) {
      if (vol <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = 0.83;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(f).connect(gain).connect(this.master);
      src.start();
      this.rainNode = { src, f, gain };
    }
    const t = ctx.currentTime;
    this.rainNode.f.frequency.setTargetAtTime(muffled ? 600 : 2600, t, 0.3);
    this.rainNode.gain.gain.setTargetAtTime(vol * 0.09, t, 0.4);
  }
  stopRain(): void {
    if (!this.rainNode || !this.ctx) return;
    const { src, gain } = this.rainNode;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    src.stop(this.ctx.currentTime + 0.5);
    this.rainNode = null;
  }
  /** 宿舍管理員的手搖鈴 */
  handbell(): void {
    for (let i = 0; i < 6; i++) {
      const d = i * 0.16;
      this.tone(1760, 0.5, 'sine', 0.16, undefined, d);
      this.tone(2637, 0.35, 'sine', 0.08, undefined, d);
      this.tone(1174, 0.6, 'triangle', 0.05, undefined, d);
    }
  }
  /** 睡著的人翻身、呻吟 */
  groan(vol = 1): void {
    this.tone(120, 0.6, 'sawtooth', 0.05 * vol, 90);
    this.noise(0.5, 0.05 * vol, 400, 2, 0.05, 'bandpass');
  }
  /** 大廳音樂的一個音（電鋼琴的感覺） */
  musicNote(freq: number, dur: number, vol: number): void {
    this.tone(freq, dur, 'triangle', vol);
    this.tone(freq * 2, dur * 0.5, 'sine', vol * 0.35);
  }

  stopHum(): void {
    this.stopRain();
    if (!this.hum || !this.ctx) return;
    const { osc, osc2, gain } = this.hum;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.3);
    osc.stop(t + 0.35);
    osc2.stop(t + 0.35);
    this.hum = null;
  }
}

export const sfx = new Sfx();
