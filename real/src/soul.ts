// 下班：人慢慢變成光，往上飛回自己的身體
import * as THREE from 'three';
import type { Rig } from './rig';

const V = THREE.Vector3;
/** 光的明暗：中間淡、輪廓亮，才看得出是一個人 */
let rim: THREE.CanvasTexture | null = null;
const rimTex = (): THREE.CanvasTexture => { if (rim) return rim; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 56, 4, 64, 64, 64); for (const [k, v] of [[0, 0.15], [0.45, 0.20], [0.75, 0.48], [0.93, 1], [1, 1]] as const) { const w = Math.round(v * 255); g.addColorStop(k, `rgb(${w},${w},${w})`); } x.fillStyle = g; x.fillRect(0, 0, 128, 128); rim = new THREE.CanvasTexture(c); rim.colorSpace = THREE.NoColorSpace; return rim; };
const glowMat = (): THREE.MeshMatcapMaterial => new THREE.MeshMatcapMaterial({ color: 0x000000, matcap: rimTex(), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
/** 一個人的光：跟身體共用骨架，疊在原本的身體上；飛遠了身體先不見，只剩光 */
export class Glow {
  private g: { m: THREE.SkinnedMesh; o: THREE.SkinnedMesh; v: boolean }[] = []; private mat = glowMat(); k = 0;
  constructor(root: THREE.Object3D) { const L: THREE.SkinnedMesh[] = []; root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !/teeth|tongue/i.test(m.name)) L.push(m); }); for (const o of L) { const m = new THREE.SkinnedMesh(o.geometry, this.mat); m.bind(o.skeleton, o.bindMatrix); m.frustumCulled = false; m.renderOrder = 7; m.visible = false; m.morphTargetInfluences = o.morphTargetInfluences; o.parent!.add(m); this.g.push({ m, o, v: o.visible }); } }
  /** k：0 原本的樣子、1 整個人都是光；a：光的濃淡（飛遠了就淡掉） */
  set(k: number, a = 1): void { this.k = k; const e = k * k * (3 - 2 * k) * a; this.mat.color.setRGB(0.70 * e, 0.42 * e, 0.15 * e); for (const q of this.g) { q.m.visible = e > 0.002 && q.v; q.o.visible = q.v && (k < 0.72 || a > 0.98); } }
  free(): void { this.set(0); for (const q of this.g) q.m.removeFromParent(); this.mat.dispose(); }
}

/** 一道一道往上飛的光 */
export class Lights {
  readonly m: THREE.Mesh; private u = { T: { value: 0 }, a: { value: 1 } }; private n = 0; private A: THREE.InstancedBufferAttribute; private B: THREE.InstancedBufferAttribute; on = false;
  constructor(readonly max: number) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); this.A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('o', this.A); g.setAttribute('q', this.B); g.instanceCount = 0;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: 'attribute vec4 o,q;uniform float T;varying vec2 v;varying float al;void main(){float t=T-o.w;float u=max(t,0.);float y=o.y+u*q.x+u*u*q.x*.09;vec3 p=vec3(o.x+sin(u*.9+q.y)*.22*min(1.,u*.4),y,o.z+cos(u*.7+q.y*2.)*.22*min(1.,u*.4));al=smoothstep(0.,1.2,t)*(1.-smoothstep(8.,13.,y))*(.8+.2*sin(T*5.+q.y*7.));vec4 c=viewMatrix*vec4(p,1.);vec2 s=vec2(q.z,q.z*(3.2+u*.55));vec4 a=viewMatrix*vec4(p+vec3(0.,.01,0.),1.);c.xy+=vec2(position.x*s.x,0.)+position.y*s.y*normalize(a.xy-c.xy+vec2(0.,1e-5));v=uv*2.-1.;gl_Position=projectionMatrix*c;if(t<0.)gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: 'uniform float a;varying vec2 v;varying float al;void main(){float r=v.x*v.x,h=smoothstep(-1.,.55,v.y)*(1.-smoothstep(.55,1.,v.y));float c=exp(-r*30.)*1.5+exp(-r*5.)*.30;gl_FragColor=vec4(vec3(1.,.70,.32)*c*h*al*a,1.);}' }));
    this.m.frustumCulled = false; this.m.renderOrder = 8; this.m.visible = false;
  }
  start(): void { this.n = 0; this.u.T.value = 0; this.on = true; this.m.visible = true; (this.m.geometry as THREE.InstancedBufferGeometry).instanceCount = 0; }
  stop(): void { this.on = false; this.m.visible = false; }
  get t(): number { return this.u.T.value; }
  get count(): number { return this.n; }
  /** 再放一道：p 起點、d 幾秒後出發、v 速度、s 粗細 */
  add(p: THREE.Vector3, d: number, v: number, s: number): void { if (this.n >= this.max) return; this.A.setXYZW(this.n, p.x, p.y, p.z, this.t + d); this.B.setXYZW(this.n, v, Math.random() * 6.28, s, 0); this.n++; this.A.needsUpdate = this.B.needsUpdate = true; (this.m.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; }
  tick(dt: number): void { if (this.on) this.u.T.value += dt; }
}
export const headOf = (r: Rig): THREE.Vector3 => r.bone('Head').getWorldPosition(new V());
