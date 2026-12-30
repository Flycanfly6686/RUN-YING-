// 大門外的街：Blender 算好的 360 度全景（夜、晨各一張），投影在街道的簡單形狀上。
// 每個點的顏色＝從全景中心 C 看過去的顏色，所以不管往哪裡看都是完整的街，走動時也有遠近。
import * as THREE from 'three';
const V = THREE.Vector3, C = new V(-1.2, 1.6, -4.7);
const img = async (n: string): Promise<THREE.Texture> => { const b = await createImageBitmap(await (await fetch('./m/' + n)).blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none' }), t = new THREE.Texture(b); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
export class Street {
  readonly root = new THREE.Group(); readonly ready: Promise<void>; private u = { a: { value: null as THREE.Texture | null }, b: { value: null as THREE.Texture | null }, c: { value: null as THREE.Texture | null }, d: { value: null as THREE.Texture | null }, k: { value: 0 }, C: { value: C } };
  constructor() {
    const vs = 'varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', mat = (fs: string) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vs, fragmentShader: `uniform sampler2D a,b,c,d;uniform float k;uniform vec3 C;varying vec3 vP;\nvoid main(){${fs} m*=vec3(1.10,.97,.80);m=mix(m,m*m*1.35,.35);gl_FragColor=vec4(mix(n*.34,m*.40,k),1.);}`, side: THREE.DoubleSide, fog: false, toneMapped: false });
    // 全景：正前方（-x）在圖的中間，右邊是 -z；上下 -40～90 度
    const pano = mat('vec3 q=normalize(vP-C);vec2 t=vec2(.5+atan(-q.z,-q.x)/6.2831853,(degrees(asin(q.y))+40.)/130.);vec3 n=texture2D(a,t).rgb,m=texture2D(b,t).rgb;'), top = mat('float x=vP.y>.02?clamp(vP.x,-3.40,-3.20):vP.x;vec2 t=vec2((x+4.3)/6.3,(1.25-vP.z)/11.8);vec3 n=texture2D(c,t).rgb,m=texture2D(d,t).rgb;');
    const post = mat('vec3 q=normalize(cross(dFdx(vP),dFdy(vP)));float s=max(0.,dot(q,vec3(-.96,.165,.22)));vec3 n=vec3(.085,.080,.075)*(.55+.45*q.y+.35*max(0.,q.x)),m=vec3(.060,.060,.064)*(.75+.25*q.y)+vec3(.20,.13,.07)*s*smoothstep(.2,.6,vP.y);');   // 門口的短柱
    const P: number[] = [], quad = (...q: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) P.push(...q[i]); }, wallX = (x: number, z0: number, z1: number, y0: number, y1: number) => quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]), wallZ = (z: number, x0: number, x1: number, y0: number, y1: number) => quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]), E = 48;
    quad([-E, 0.002, -E], [1.93, 0.002, -E], [1.93, 0.002, E], [-E, 0.002, E]);
    wallX(1.92, -E, E, 3.60, 32); wallX(1.92, -E, -9.31, 0, 3.60); wallX(1.92, -0.29, E, 0, 3.60);   // 公司這一側的外牆，中間留給玻璃大門
    for (const s of [-1, 1]) { wallX(-16, s * 9.5, s * E, 0, 30); wallZ(s * 9.5, -30, -16, 0, 30); } wallX(-24, -9.5, 9.5, 0, 34);   // 對街兩側的房子、公園的樹
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); const add = (q: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.frustumCulled = false; this.root.add(o); return o; };
    add(g, pano); add(new THREE.SphereGeometry(55, 40, 24), pano, C.x, C.y, C.z); for (const z of [-1.2, -7.9]) add(new THREE.CylinderGeometry(0.067, 0.067, 0.906, 20), post, -1.6, 0.453, z);
    add(new THREE.PlaneGeometry(5.70, 11.8).rotateX(-Math.PI / 2), top, -0.93, 0.006, -4.65); add(new THREE.BoxGeometry(0.275, 0.14, 11.8), top, -3.30, 0.068, -4.65); for (const [z0, z1] of [[-E, -10.55], [1.25, E]]) add(new THREE.BoxGeometry(0.265, 0.136, z1 - z0), pano, -3.30, 0.066, (z0 + z1) / 2);   // 門前的人行道和路緣石：另外一張俯視圖，比較清楚
    this.root.visible = false; this.ready = Promise.all([img('st_n.webp'), img('st_d.webp'), img('st_nt.webp'), img('st_dt.webp')]).then(([a, b, c, d]) => { this.u.a.value = a; this.u.b.value = b; this.u.c.value = c; this.u.d.value = d; });
  }
  /** on：看得到外面嗎；d：0 夜、1 晨 */
  set(on: boolean, d: number): void { this.root.visible = on && !!this.u.a.value; this.u.k.value = d; }
}
