// 9F 會議廳的投影光：靜態場景直接在著色器裡算，投影片會滑過牆壁和桌子，被桌子、白板、柱子擋住
import * as THREE from 'three';
import data from './level9.json';

const D = data as unknown as { tab: number[][]; brd: number[][]; pil: number[][] };
/** 光的半張角（切線）：左右、上下 */
export const TX = 0.185, TY = 0.14, FAR = 11.5;
/** 擋光的盒子（座標是三維的 x、z）：桌子只擋到桌面，白板和柱子擋整個人 */
export const BOX = [...D.tab.map(([x, y, l, w]) => [x - l / 2, -y - w / 2, x + l / 2, -y + w / 2, 0.735]), ...D.brd.map(([x, y]) => [x - 0.03, -y - 0.75, x + 0.03, -y + 0.75, 1.79]), ...D.pil.map(([x, y]) => [x - 0.25, -y - 0.25, x + 0.25, -y + 0.25, 3])];
const NB = BOX.length, NP = 6;
/** pos.w＝亮度，0 就不算；sl＝第幾張投影片 */
export const beam = { uBp: { value: Array.from({ length: NP }, () => new THREE.Vector4()) }, uBf: { value: Array.from({ length: NP }, () => new THREE.Vector3(0, 0, 1)) }, uBs: { value: new Float32Array(NP) }, uSl: { value: null as THREE.Texture | null }, uBx: { value: BOX.map((b) => new THREE.Vector4(b[0], b[1], b[2], b[3])) }, uBh: { value: new Float32Array(BOX.map((b) => b[4])) }, /** 門和門中間的小玄關：天花板一盞小燈有多亮 */ uNk: { value: 0.17 } };
/** 五個一模一樣的小玄關（中心 x、門口 z），走過去會悄悄換位置，所以燈光要完全一樣 */
export const NOOK = [[3.15, -7.2], [10.4, -7.2], [1.2, -13.12], [3.7, -13.12], [6.2, -13.12]];

/** 四張投影片，排成 2×2 */
export function slides(): void {
  if (beam.uSl.value) return; const W = 512, H = 384, c = document.createElement('canvas'), g = c.getContext('2d')!, F = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif'; c.width = W * 2; c.height = H * 2;
  const page = (i: number, t: string, f: () => void) => { g.save(); g.translate((i % 2) * W, Math.floor(i / 2) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.fillStyle = '#dfe9ee'; g.fillRect(0, 0, W, H); g.fillStyle = '#1d4f86'; g.fillRect(0, 0, W, 70); g.fillStyle = '#fff'; g.font = `600 36px ${F}`; g.textAlign = 'left'; g.fillText(t, 28, 48); g.fillStyle = '#1c2a35'; f(); g.restore(); };
  page(0, '本季離職率', () => { g.strokeStyle = '#1c2a35'; g.lineWidth = 5; g.beginPath(); g.moveTo(60, 110); g.lineTo(60, 330); g.lineTo(470, 330); g.stroke(); g.strokeStyle = '#c33527'; g.lineWidth = 9; g.beginPath(); g.moveTo(66, 322); g.lineTo(466, 322); g.stroke(); g.font = `700 92px ${F}`; g.textAlign = 'center'; g.fillText('0%', 270, 240); });
  page(1, '今天的議程', () => { g.font = `500 38px ${F}`; for (let k = 0; k < 5; k++) g.fillText(`${k + 1}．再討論`, 46, 130 + k * 52); });
  page(2, '結論', () => { g.font = `500 40px ${F}`; g.fillStyle = '#8b9aa4'; g.textAlign = 'center'; g.fillText('（尚未填寫）', W / 2, 235); });
  page(3, '出席規定', () => { g.font = `700 96px ${F}`; g.textAlign = 'center'; g.fillText('請坐下', W / 2, 250); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; beam.uSl.value = t;
}

/** cloth＝桌布：光從外面打，裡面也會透一點 */
export const BEAM = (cloth: boolean): string => `
uniform vec4 uBp[${NP}]; uniform vec3 uBf[${NP}]; uniform float uBs[${NP}]; uniform sampler2D uSl; uniform vec4 uBx[${NB}]; uniform float uBh[${NB}]; varying vec3 vP9; uniform float uNk;
vec3 nook9(vec3 N) { vec3 S = vec3(0.); ${NOOK.map(([x, z]) => `{ vec3 a = vP9 - vec3(${x.toFixed(2)}, 0., ${z.toFixed(2)}); if (abs(a.x) < .80 && a.z < .14 && a.z > -2.16) { vec3 L = vec3(0., 2.62, -1.0) - a; float q = dot(L, L); S += vec3(1., .90, .70) * uNk * (.16 + max(0., dot(N, L) / sqrt(q))) / (q + .35); } }`).join(' ')} return S; }
vec3 beam9(vec3 N, bool front) {
  vec3 S = vec3(0.);
  for (int i = 0; i < ${NP}; i++) {
    float I = uBp[i].w; if (I < .01) continue; vec3 d = vP9 - uBp[i].xyz, f = uBf[i]; float z = dot(d, f); if (z < .15 || z > ${(FAR + 1.5).toFixed(1)}) continue;
    vec3 r = normalize(vec3(-f.z, 0., f.x)), u = cross(r, f); vec2 q = vec2(dot(d, r) / (z * ${TX.toFixed(3)}), dot(d, u) / (z * ${TY.toFixed(3)})); if (abs(q.x) > 1. || abs(q.y) > 1.) continue;
    vec3 L = -normalize(d); float nl = dot(N, L); vec3 o = N;
    ${cloth ? 'if (nl < 0.) { nl = -nl * .42; o = -N; }' : 'if (nl <= 0.) continue;'}
    vec3 a = vP9 + o * .035, e = uBp[i].xyz - a; float lit = 1.;
    for (int k = 0; k < ${NB}; k++) { vec4 b = uBx[k]; vec2 t0 = (b.xy - a.xz) / e.xz, t1 = (b.zw - a.xz) / e.xz, mn = min(t0, t1), mx = max(t0, t1); float s = max(max(mn.x, mn.y), 0.), v = min(min(mx.x, mx.y), 1.); if (s < v && min(a.y + e.y * s, a.y + e.y * v) < uBh[k]) { lit = 0.; break; } }
    if (lit < .5) continue; vec2 w = q * .5 + .5, m = smoothstep(vec2(0.), vec2(.018), w) * smoothstep(vec2(0.), vec2(.018), 1. - w); float k = uBs[i]; vec2 at = vec2(mod(k, 2.), 1. - floor(k * .5));
    S += textureLod(uSl, (w * .992 + .004 + at) * .5, 0.).rgb * (m.x * m.y * nl * I / (.8 + .022 * z * z) * (1. - smoothstep(${(FAR - 1).toFixed(1)}, ${(FAR + 1.5).toFixed(1)}, z)));
  }
  return S;
}`;
