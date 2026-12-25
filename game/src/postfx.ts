// 詭異濾鏡：整個畫面先畫進一張低解析度的貼圖，再用一個全螢幕 shader 做後製——
// 日光燈的病態色調、暗角、色差、顆粒、像舊螢幕一樣滾過的暗帶、偶爾的畫面撕裂，
// 還有眼角餘光偶爾閃過的細長黑影。越往下層越重；被追、打頭目、受傷時更明顯。
// shader 編譯失敗（舊手機）就自動退回直接畫，遊戲照常進行。
import * as THREE from 'three';
import { settings } from './settings';

export interface FxState {
  /** 0–1：樓層越深越重 */
  depth: number;
  /** 0–1：被追、頭目戰、低血量 */
  fear: number;
  /** 0–1：剛受傷 */
  hurt: number;
}

/** 驚嚇、倒塌、被抓：畫面立刻撕裂一下（0–1） */
let pendingJolt = 0;
export function jolt(n = 1): void {
  pendingJolt = Math.max(pendingJolt, n);
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
// XYK_POSTFX
uniform sampler2D tScene;
uniform vec2 res;
uniform float time;
uniform float depth;
uniform float fear;
uniform float hurt;
uniform float tear;
uniform float tearY;
uniform float tearH;
uniform float tearShift;
uniform float calm;
uniform vec3 ghost;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 toSRGB(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

float capsule(vec2 p, float y0, float y1, float r) {
  vec2 q = vec2(p.x, p.y - clamp(p.y, y0, y1));
  return length(q) - r;
}

void main() {
  vec2 uv = vUv;
  vec2 px = 1.0 / res;
  float aspect = res.x / res.y;
  vec2 c = uv - 0.5;
  vec2 ca = c * vec2(aspect, 1.0);
  float r2 = dot(ca, ca);
  // 0（中間）→ 1（角落）
  float vr = length(ca) / length(vec2(aspect, 1.0) * 0.5);

  // 心跳：被追時畫面邊緣一縮一放、微微變形
  float beat = fear * (1.0 - calm) * pow(0.5 + 0.5 * sin(time * 7.0), 8.0);
  uv = 0.5 + c * (1.0 - (0.035 * beat + 0.01 * depth) * r2);

  // 畫面撕裂：一條橫帶往旁邊錯開，帶裡每一行再各自抖一下
  float inBand = tear * step(abs(uv.y - tearY), tearH);
  float row = floor(uv.y * res.y);
  float rowJit = hash12(vec2(row, mod(floor(time * 30.0), 61.0))) - 0.5;
  uv.x += inBand * (tearShift + rowJit * 5.0) * px.x;

  // 色差：越外圍越明顯（像素單位）
  float caAmt = (0.35 + 0.6 * depth + 1.2 * fear + 2.6 * hurt) * r2 + 2.0 * inBand;
  vec2 off = normalize(c + vec2(0.0001)) * caAmt * px;
  vec3 col;
  col.r = texture2D(tScene, uv + off).r;
  col.g = texture2D(tScene, uv).g;
  col.b = texture2D(tScene, uv - off).b;
  // 之後都在螢幕的色彩空間裡調色
  col = toSRGB(col);

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  // 去飽和：越往下越灰
  col = mix(col, vec3(lum), 0.12 + 0.25 * depth + 0.15 * fear);
  // 日光燈的病態色調：暗部偏青綠、亮部偏黃
  col *= mix(vec3(0.86, 1.04, 0.98), vec3(1.05, 1.02, 0.84), smoothstep(0.15, 0.75, lum));
  // 越深的樓層，暗部越帶一點乾掉的血色
  col = mix(col, col * vec3(1.15, 0.88, 0.86), depth * depth * 0.5);

  // 舊螢幕滾過的暗帶
  float roll = 1.0 - smoothstep(0.0, 0.06, abs(fract(vUv.y * 0.5 - time * 0.07) - 0.5));
  col *= 1.0 - roll * (0.03 + 0.05 * depth) * (1.0 - calm);

  // 眼角餘光的黑影：細長的人形、手垂到膝蓋，一閃就不見
  if (ghost.z > 0.001) {
    vec2 g = (vUv - ghost.xy) * vec2(aspect, 1.0);
    float d = length(g - vec2(0.0, 0.17)) - 0.042;
    d = min(d, capsule(g, -0.25, 0.1, 0.045));
    d = min(d, length(vec2(g.x * 0.62, g.y - 0.085)) - 0.045);
    d = min(d, capsule(g - vec2(0.072, 0.0), -0.21, 0.08, 0.011));
    d = min(d, capsule(g + vec2(0.072, 0.0), -0.21, 0.08, 0.011));
    col *= 1.0 - (1.0 - smoothstep(0.0, 0.012, d)) * ghost.z * 0.9;
  }

  // 暗角：被追時往中間收
  float vig = smoothstep(0.36 - 0.14 * fear - 0.1 * beat, 1.05, vr);
  col *= 1.0 - vig * (0.45 + 0.2 * depth + 0.25 * fear);
  // 受傷：邊緣一片血紅
  col = mix(col, vec3(0.55, 0.03, 0.02) * (0.35 + lum), hurt * smoothstep(0.25, 1.0, vr) * 0.85);

  // 顆粒（以內部像素為單位，跟像素風一致）
  float frameN = mod(floor(time * 24.0), 64.0) * (1.0 - calm);
  float n = hash12(floor(vUv * res) + vec2(frameN * 17.0, frameN * 31.0)) - 0.5;
  col += n * (0.03 + 0.03 * depth + 0.035 * fear) * (1.0 - 0.5 * lum);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export class PostFx {
  /** shader 壞掉就不再使用 */
  failed = false;
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mat: THREE.ShaderMaterial;
  private time = 0;
  private tearT = 0;
  private nextTear = 8;
  private ghostT = 0;
  private nextGhost = 40;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    // sRGB 貼圖：暗部才不會出現色階
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      colorSpace: THREE.SRGBColorSpace,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.rt.texture },
        res: { value: new THREE.Vector2(4, 4) },
        time: { value: 0 },
        depth: { value: 0 },
        fear: { value: 0 },
        hurt: { value: 0 },
        tear: { value: 0 },
        tearY: { value: 0.5 },
        tearH: { value: 0.02 },
        tearShift: { value: 0 },
        calm: { value: 0 },
        ghost: { value: new THREE.Vector3() },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
    const prev = renderer.debug.onShaderError;
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const mine = (gl.getShaderSource(fs) ?? '').includes('XYK_POSTFX');
      if (mine) {
        this.failed = true;
        console.warn('詭異濾鏡的 shader 編譯失敗，改回直接畫：', gl.getShaderInfoLog(fs), gl.getProgramInfoLog(program));
      } else if (prev) prev(gl, program, vs, fs);
      else console.error('shader error', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(program));
    };
  }

  get enabled(): boolean {
    return settings.eerieFx && !this.failed;
  }

  setSize(w: number, h: number): void {
    this.rt.setSize(w, h);
    (this.mat.uniforms.res.value as THREE.Vector2).set(w, h);
  }

  /**
   * 先編譯一個場景的材質（非同步，不卡畫面）。要跟真的畫的時候用同一個目標
   * （有後製時畫進貼圖、沒有就畫到螢幕），不然編出來的著色器對不上、到時候還是要重編
   */
  compileAsync(scene: THREE.Scene, camera: THREE.Camera): Promise<unknown> {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.enabled ? this.rt : null);
    const p = r.compileAsync(scene, camera);
    r.setRenderTarget(prev);
    return p;
  }

  /** 接下來畫的東西都畫進貼圖 */
  begin(): void {
    this.renderer.setRenderTarget(this.rt);
  }

  /** 把貼圖加上後製畫到螢幕上。live＝遊戲進行中（才會有隨機撕裂、黑影） */
  finish(dt: number, s: FxState, live: boolean): void {
    this.renderer.setRenderTarget(null);
    const calm = settings.reduceFlicker;
    this.time = (this.time + dt) % 600;
    const u = this.mat.uniforms;
    // 隨機撕裂：越深越常見，被追時更頻繁
    this.tearT = Math.max(0, this.tearT - dt);
    if (live && !calm) {
      this.nextTear -= dt * (0.25 + s.depth * 1.2 + s.fear * 2.5);
      if (pendingJolt > 0) {
        this.startTear(0.6 + 0.4 * pendingJolt, 0.2 + 0.25 * pendingJolt);
        pendingJolt = 0;
      } else if (this.nextTear <= 0) {
        this.startTear(0.35 + Math.random() * 0.5, 0.06 + Math.random() * 0.12);
        this.nextTear = 6 + Math.random() * 14;
      }
      // 眼角的黑影：只在比較深的樓層、很久才一次
      this.ghostT = Math.max(0, this.ghostT - dt);
      if (s.depth >= 0.3 && this.ghostT <= 0) {
        this.nextGhost -= dt * (0.4 + s.depth);
        if (this.nextGhost <= 0) {
          this.nextGhost = 45 + Math.random() * 70;
          this.ghostT = 0.1 + Math.random() * 0.12;
          const left = Math.random() < 0.5;
          (u.ghost.value as THREE.Vector3).set(left ? 0.05 + Math.random() * 0.07 : 0.88 + Math.random() * 0.07, 0.4 + Math.random() * 0.08, 0);
        }
      }
    } else {
      pendingJolt = 0;
      this.ghostT = 0;
    }
    const g = u.ghost.value as THREE.Vector3;
    g.z = this.ghostT > 0 ? 1 : 0;
    u.time.value = this.time;
    u.depth.value = s.depth;
    u.fear.value = s.fear;
    u.hurt.value = s.hurt;
    u.calm.value = calm ? 1 : 0;
    u.tear.value = this.tearT > 0 ? 1 : 0;
    if (this.tearT > 0 && Math.random() < 0.3) {
      // 撕裂的位置每隔幾幀跳一下
      u.tearY.value = Math.random();
      u.tearShift.value = (Math.random() - 0.5) * 18;
    }
    this.renderer.render(this.scene, this.cam);
  }

  private startTear(strength: number, dur: number): void {
    this.tearT = Math.max(this.tearT, dur);
    const u = this.mat.uniforms;
    u.tearY.value = Math.random();
    u.tearH.value = 0.015 + Math.random() * 0.05 * strength;
    u.tearShift.value = (Math.random() < 0.5 ? -1 : 1) * (4 + strength * 14);
  }
}
