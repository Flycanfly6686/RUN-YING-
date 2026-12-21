// 程式產生的音效（原型階段不使用音檔）
import { settings, onSettingsChange } from './settings';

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

  private tone(freq: number, dur: number, type: Wave = 'square', vol = 0.2, slideTo?: number, delay = 0): void {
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
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, q = 1, delay = 0, type: BiquadFilterType = 'bandpass'): void {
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
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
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

  /** 碎紙機：一陣碎紙聲 */
  shredder(): void {
    this.noise(0.18, 0.45, 1200, 0.6);
    this.tone(90, 0.12, 'square', 0.18, 50);
  }
  /** 釘槍：短促「啪」 */
  nail(): void {
    this.noise(0.04, 0.3, 3500, 1.5);
    this.tone(420, 0.03, 'square', 0.08, 200);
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
  staple(): void {
    this.noise(0.04, 0.5, 3000, 1.2);
    this.tone(220, 0.08, 'square', 0.25, 90);
    this.noise(0.06, 0.3, 900, 2, 0.03);
  }
  empty(): void {
    this.noise(0.03, 0.25, 2500, 4);
  }
  reload(): void {
    this.noise(0.05, 0.3, 1800, 3);
    this.tone(500, 0.05, 'square', 0.1, undefined, 0.35);
    this.noise(0.06, 0.35, 2200, 3, 0.7);
  }
  doorUnlock(): void {
    this.noise(0.05, 0.4, 1500, 3);
    this.tone(180, 0.08, 'square', 0.2, 120, 0.06);
  }
  /** 跳出式驚嚇（受「驚嚇音量上限」影響的地方之後再接） */
  scare(): void {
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
  phoneRing(): void {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 8; j++) {
        const d = i * 1.8 + j * 0.1;
        this.tone(440, 0.05, 'sine', 0.12, undefined, d);
        this.tone(480, 0.05, 'sine', 0.12, undefined, d);
      }
    }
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
  }

  stopHum(): void {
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
