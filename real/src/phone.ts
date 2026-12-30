// 小穎的手機：真的從口袋拿出來，螢幕上看得到是誰打的
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** away 收著、buzz 在口袋震動、look 拿出來看、talk 接起來、ear 貼在耳邊、end 通話結束、chat 看和阿昱的對話 */
export type PhoneState = 'away' | 'buzz' | 'look' | 'talk' | 'ear' | 'end' | 'chat';
const F = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';

export class Phone {
  readonly obj = new THREE.Group();
  readonly glow = new THREE.PointLight(0x9fc4ff, 0, 0.9, 1.4);
  st: PhoneState = 'away'; t = 0; up = 0; private ear = 0; private cv = document.createElement('canvas'); private tex: THREE.CanvasTexture; private drawT = 0; private call = 0;
  who = '阿昱'; clock = '18:00'; /** 對話最下面的「已讀」出現了沒 */ read = false; private readK = 0; private chatK = 0; private lit!: THREE.MeshBasicMaterial;
  constructor() {
    this.cv.width = 384; this.cv.height = 800; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.0735, 0.151, 0.0085, 4, 0.004), new THREE.MeshStandardMaterial({ color: 0x0b0c0f, metalness: 0.5, roughness: 0.28 }));
    const rim = new THREE.Mesh(new RoundedBoxGeometry(0.0748, 0.1522, 0.005, 4, 0.0024), new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.9, roughness: 0.3 }));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.0685, 0.1427), new THREE.MeshBasicMaterial({ map: this.tex, color: new THREE.Color(0.34, 0.34, 0.34), fog: false })); scr.position.z = 0.0045; this.lit = scr.material as THREE.MeshBasicMaterial;
    this.glow.position.set(0, 0, 0.13); this.obj.add(body, rim, scr, this.glow); this.obj.visible = false; this.obj.traverse((o) => { o.frustumCulled = false; });
  }
  set(s: PhoneState): void { this.st = s; this.t = 0; if (s === 'talk') this.call = 0; if (s === 'chat') { this.read = false; this.readK = 0; this.chatK = 1; } this.paint(); }
  /** 結局：半年前的對話。訊號回來了，最後一則旁邊的「已讀」慢慢亮起來 */
  private chat(): void {
    const g = this.cv.getContext('2d')!, W = 384, H = 800, tx = (t: string, x: number, y: number, f: string, c: string, a: CanvasTextAlign = 'left') => { g.font = `${f} ${F}`; g.fillStyle = c; g.textAlign = a; g.fillText(t, x, y); }, box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill(); };
    g.fillStyle = '#dfe6e4'; g.fillRect(0, 0, W, H); g.fillStyle = '#f6f8f7'; g.fillRect(0, 0, W, 132); g.fillStyle = '#c4cfcc'; g.fillRect(0, 131, W, 2);
    tx('06:02', 34, 40, '600 21px', '#1c2524'); for (let i = 0; i < 4; i++) { g.fillStyle = '#1c2524'; g.fillRect(262 + i * 8, 38 - 5 - i * 4, 5, 5 + i * 4); } g.strokeStyle = '#1c2524'; g.lineWidth = 2; g.strokeRect(306, 24, 38, 18); g.fillStyle = '#d8483a'; g.fillRect(309, 27, 4, 12); g.fillStyle = '#000'; g.beginPath(); g.roundRect(W / 2 - 42, 16, 84, 25, 13); g.fill();
    tx('‹', 26, 106, '300 58px', '#2c3a38'); g.fillStyle = '#3d5563'; g.beginPath(); g.arc(88, 90, 26, 0, 7); g.fill(); tx('昱', 88, 100, '28px', '#e6eef0', 'center'); tx('阿昱', 128, 102, '600 34px', '#1c2524');
    tx('6 月 30 日', W / 2, 196, '24px', '#6d7a77', 'center'); box(24, 222, 262, 76, '#ffffff'); tx('我在樓下等你。', 44, 272, '32px', '#1c2524'); tx('18:00', 298, 294, '22px', '#6d7a77');
    tx('7 月 1 日', W / 2, 366, '24px', '#6d7a77', 'center'); box(92, 392, 276, 120, '#9fd9c6'); tx('抱歉，昨天加班。', 108, 442, '31px', '#10201c'); tx('你到家了嗎？', 108, 489, '31px', '#10201c'); tx('09:12', 84, 508, '20px', '#5d6a67', 'right');
    const k = this.readK; if (k > 0) { g.save(); g.globalAlpha = Math.min(1, k * 1.4); const s = 1 + 0.35 * Math.max(0, 1 - k * 1.6); g.translate(W - 40, 562); g.scale(s, s); tx('已讀', 0, 0, '600 38px', '#0b6b57', 'right'); g.restore(); }
    box(22, 712, 288, 58, '#ffffff'); tx('輸入訊息', 46, 751, '26px', '#9aa5a2'); g.fillStyle = '#17806f'; g.beginPath(); g.arc(342, 741, 27, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(332, 728); g.lineTo(357, 741); g.lineTo(332, 754); g.closePath(); g.fill(); this.tex.needsUpdate = true;
  }
  private paint(): void {
    if (this.st === 'chat') { this.chat(); return; }
    const g = this.cv.getContext('2d')!, W = 384, H = 800, inc = this.st === 'buzz' || this.st === 'look', end = this.st === 'end';
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#26323b'); bg.addColorStop(0.55, '#131a20'); bg.addColorStop(1, '#080b0e'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.textAlign = 'left'; g.fillStyle = '#e9eeee'; g.font = `600 21px ${F}`; g.fillText(this.clock, 34, 40); g.textAlign = 'right'; g.fillStyle = '#ff7a6b'; g.font = `19px ${F}`; g.fillText('無服務', 292, 40); g.strokeStyle = '#e9eeee'; g.lineWidth = 2; g.strokeRect(306, 24, 38, 18); g.fillStyle = '#ff7a6b'; g.fillRect(309, 27, 5, 12);
    g.fillStyle = '#000'; g.beginPath(); g.roundRect(W / 2 - 42, 16, 84, 25, 13); g.fill();
    g.textAlign = 'center'; const cy = 250; g.fillStyle = '#3d5563'; g.beginPath(); g.arc(W / 2, cy, 74, 0, 7); g.fill(); g.fillStyle = '#d6e2e6'; g.font = `300 70px ${F}`; g.fillText(this.who.slice(-1), W / 2, cy + 26);
    g.fillStyle = '#f2f5f5'; g.font = `500 66px ${F}`; g.fillText(this.who, W / 2, 400); g.fillStyle = end ? '#ff8d80' : '#c2ced3'; g.font = `28px ${F}`; const s = Math.floor(this.call), mm = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    g.fillText(inc ? '來電中' + '．'.repeat(1 + (Math.floor(this.t * 2) % 3)) : end ? `通話結束　${mm}` : mm, W / 2, 446);
    const btn = (x: number, c: string, a: number, l: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, 660, 41, 0, 7); g.fill(); g.save(); g.translate(x, 660); g.rotate(a); g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.arc(0, 15, 23, Math.PI * 1.17, Math.PI * 1.83); g.stroke(); g.restore(); g.fillStyle = '#c4cdd0'; g.font = `24px ${F}`; g.fillText(l, x, 736); };
    if (inc) { btn(98, '#d5392f', 0, '拒絕'); const r = (this.t * 1.1) % 1; g.strokeStyle = `rgba(70,210,110,${0.7 * (1 - r)})`; g.lineWidth = 4; g.beginPath(); g.arc(286, 660, 42 + r * 28, 0, 7); g.stroke(); btn(286, '#2fae52', -2.35, '接聽'); } else if (!end) btn(W / 2, '#d5392f', 0, '結束');
    this.tex.needsUpdate = true;
  }
  update(dt: number, T: number): void {
    this.t += dt; if (this.st === 'talk' || this.st === 'ear') this.call += dt;
    if (this.st === 'talk' && this.t > 0.75) { this.st = 'ear'; this.t = 0; } if (this.st === 'end' && this.t > 1.5) { this.st = 'away'; this.t = 0; }
    if (this.read) this.readK = Math.min(1, this.readK + dt * 2.2); if (this.up < 0.02 && this.st !== 'chat') this.chatK = 0; this.lit.color.setScalar(this.chatK ? 0.15 : 0.34); const want = this.st === 'away' || this.st === 'buzz' ? 0 : 1; this.up += (want - this.up) * (1 - Math.exp(-dt * (want ? 6.5 : 5))); this.ear += ((this.st === 'ear' ? 1 : 0) - this.ear) * (1 - Math.exp(-dt * 6));
    this.obj.visible = this.up > 0.02; if (!this.obj.visible) { this.glow.intensity = 0; return; }
    const u = this.up, e = this.ear, b = this.st === 'look' ? Math.max(0, Math.sin(T * 5.2)) * 0.0011 : 0, sw = Math.sin(T * 1.1) * 0.002, L = (a: number, c: number) => a + (c - a) * e;
    this.obj.position.set(L(0.060, 0.20) + (1 - u) * 0.10 + Math.sin(T * 190) * b, L(-0.040, -0.055) - (1 - u) * 0.40 + sw, L(-0.215, -0.075) + (1 - u) * 0.10); if (this.chatK) { this.obj.position.x -= 0.022 * u; this.obj.position.y += 0.020 * u; this.obj.position.z += 0.036 * u; }
    this.obj.rotation.set(L(-0.16, -0.1) - (1 - u) * 1.0, L(-0.10, -1.25), L(-0.06, 0.32) + Math.sin(T * 170) * b * 5);
    this.glow.intensity = u * (1 - e * 0.7) * (this.chatK ? 0.012 : 0.05); if ((this.drawT -= dt) < 0) { this.drawT = this.st === 'chat' ? 0.04 : 0.1; this.paint(); }
  }
}
