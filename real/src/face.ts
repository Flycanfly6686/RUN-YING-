// 小創：一張圓形的時鐘笑臉。兩個圓點是眼睛，時針和分針彎成微笑。18:00 以後，指針變成一直線
import * as THREE from 'three';

export interface Face { /** 1 微笑、0 一直線、負的往下彎 */ smile: number; /** 0 橫的、1 轉成六點鐘（直的） */ six: number; /** 看哪裡 -1～1 */ gx: number; gy: number; /** 眼睛張開 0～1 */ eye: number; /** 說話 0～1 */ talk: number }
export const HAPPY = (): Face => ({ smile: 1, six: 0, gx: 0, gy: 0, eye: 1, talk: 0 });
const INK = '#12302b', RIM = '#17806f', PAPER = '#f3f7f2', GOLD = '#d79a2b', F = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
/** 畫在 2D 畫布上（廣告、電梯螢幕、電腦） */
export function drawFace(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, s: Face): void {
  g.save(); g.translate(cx, cy); g.scale(R, R); g.lineCap = 'round'; g.lineJoin = 'round';
  g.fillStyle = PAPER; g.beginPath(); g.arc(0, 0, 0.95, 0, 7); g.fill(); g.lineWidth = 0.09; g.strokeStyle = RIM; g.stroke(); g.lineWidth = 0.035; g.strokeStyle = '#8fb9b0'; for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, r = i % 3 ? 0.80 : 0.75; g.beginPath(); g.moveTo(Math.sin(a) * r, Math.cos(a) * r); g.lineTo(Math.sin(a) * 0.85, Math.cos(a) * 0.85); g.stroke(); }
  for (const q of [-1, 1]) { const x = q * 0.33 + s.gx * 0.07, y = -0.20 - s.gy * 0.05; g.fillStyle = INK; g.beginPath(); g.ellipse(x, y, 0.115, Math.max(0.012, 0.13 * s.eye), 0, 0, 7); g.fill(); if (s.eye > 0.4) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 0.035 + s.gx * 0.02, y - 0.045, 0.03, 0, 7); g.fill(); } }
  g.translate(0, 0.24); g.rotate(-s.six * Math.PI / 2); g.strokeStyle = INK; const hand = (l: number, w: number) => { const b = -Math.abs(l) * 0.62 * s.smile * (1 + 0.12 * s.talk), n = Math.sign(l); g.lineWidth = w; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(n * Math.abs(l) * 0.62, 0.02 * s.smile + 0.05 * s.talk, l, b); g.stroke(); }; hand(-0.40, 0.085); hand(0.54, 0.060);
  g.fillStyle = GOLD; g.beginPath(); g.arc(0, 0, 0.062, 0, 7); g.fill(); g.restore();
}
const back = (g: CanvasRenderingContext2D, w: number, h: number) => { const q = g.createLinearGradient(0, 0, w * 0.4, h); q.addColorStop(0, '#1d9a86'); q.addColorStop(1, '#0d5a50'); g.fillStyle = q; g.fillRect(0, 0, w, h); };
const text = (g: CanvasRenderingContext2D, t: string, x: number, y: number, px: number, c = '#fff', w = 600) => { g.font = `${w} ${px}px ${F}`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };

/** 廣告詞：配音、字幕、幾秒 */
export const AD: [string, string, number][] = [['x1', '您好，我是小創。\n很高興為您服務。', 3.15], ['x2', '每打一次卡，\n我就更懂你一點。', 2.85], ['x3', '有我在，\n離職率 0%。', 2.9]];
export const ADLEN = AD.reduce((a, b) => a + b[2], 0);
type Seq = [string, string, number][];
/** 第 t 秒播到哪一句 */
export const at = (L: Seq, t: number): [number, number] => { let k = 0, u = t; while (k < L.length - 1 && u > L[k][2]) u -= L[k++][2]; return [k, u]; };
/** 廣告在第 t 秒的畫面；橫的、直的都能畫 */
export function drawAd(g: CanvasRenderingContext2D, W: number, H: number, t: number, s: Face, T: number, Q: Seq = AD): void {
  const [k, u] = at(Q, t), wide = W > H, R = wide ? H * 0.30 : W * 0.36, fx = wide ? W * 0.235 : W / 2, hop = Math.max(0, Math.sin(T * 5.2)) * 0.018 * R; back(g, W, H);
  g.globalAlpha = 0.10; g.strokeStyle = '#fff'; g.lineWidth = R * 0.05; for (let i = 0; i < 3; i++) { const r = ((T * 0.22 + i / 3) % 1) * Math.max(W, H) * 0.75; g.beginPath(); g.arc(fx, wide ? H * 0.5 : H * 0.36, r + R, 0, 7); g.stroke(); } g.globalAlpha = 1;
  drawFace(g, fx, (wide ? H * 0.5 : H * 0.36) - hop, R, s); const x = wide ? W * 0.70 : W / 2, px = wide ? H * 0.092 : W * 0.098, L = Q[k][1].split('\n'), y = wide ? H * 0.46 : H * 0.70, a = Math.min(1, u * 4); g.globalAlpha = a; L.forEach((q, i) => text(g, q, x, y + (i - 0.5) * px * 1.45 + (1 - a) * px * 0.4, /%/.test(q) ? px * 1.35 : px)); g.globalAlpha = 1;
  text(g, '創造AI　智慧工作夥伴', wide ? W * 0.70 : W / 2, wide ? H * 0.80 : H * 0.92, px * 0.50, '#bfe6dc', 500);
}
/** 跟著時間眨眼、說話 */
export function live(s: Face, T: number, talk: boolean): void { const b = T % 3.7; s.eye = b < 0.14 ? Math.abs(b - 0.07) / 0.07 : 1; s.talk = talk ? 0.5 + 0.5 * Math.sin(T * 17) * Math.sin(T * 6.1) : s.talk * 0.8; }

/** 電梯裡：中間讓電梯報站，最後一句講到一半就停電 */
const CAR: Seq = [['', '', 0.3], AD[0], ['', '智慧辦公\n從今天開始', 1.45], AD[2]];
/** 電梯門旁邊的直立廣告螢幕 */
export class CarScreen {
  readonly m: THREE.Mesh; private c = document.createElement('canvas'); private g: CanvasRenderingContext2D; private tx: THREE.CanvasTexture; readonly s = HAPPY(); private T = 0; private d = 0; private k = -1; private voice: { stop(t?: number): void } | null = null; /** off 關著、ad 播廣告、stop 停電那一刻、watch 醒著看你 */ mode: 'off' | 'ad' | 'stop' | 'watch' = 'off'; t = 0; private lum = 0; /** 門開了，關掉 */ out = false;
  constructor(private play: (n: string, at: THREE.Vector3) => { stop(t?: number): void }, private tick_: (at: THREE.Vector3) => void) {
    this.c.width = 270; this.c.height = 480; this.g = this.c.getContext('2d')!; this.tx = new THREE.CanvasTexture(this.c); this.tx.colorSpace = THREE.SRGBColorSpace; this.tx.anisotropy = 4;
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.364).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.tx, color: 0x000000, fog: false })); this.m.position.set(20.194, 1.62, -3.905); const f = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.392, 0.232), new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.35, metalness: 0.4 })); f.position.x = -0.0062; this.m.add(f); this.set('off');
  }
  set(m: CarScreen['mode']): void { if (m === this.mode && this.t > 0) return; this.voice?.stop(0.02); this.voice = null; this.mode = m; this.t = 0; this.k = -1; this.d = 0; this.out = false; if (m === 'ad') Object.assign(this.s, HAPPY()); }
  /** 停電：廣告講到一半斷掉 */
  tick(dt: number, cam: THREE.Vector3): void {
    this.T += dt; this.t += dt; const s = this.s, near = cam.x > 19.4, m = this.m.material as THREE.MeshBasicMaterial; let want = 0;
    if (this.mode === 'ad') { want = 0.62; const [i, u] = at(CAR, this.t), v = CAR[i][0]; if (i !== this.k) { this.k = i; if (v) this.voice = this.play('v_' + v, this.m.position); } live(s, this.T, !!v && u < CAR[i][2] - 0.5); }
    if (this.mode === 'stop') { const t = this.t; want = t < 0.5 ? (Math.random() < 0.4 ? 0.5 : 0.02) : this.out ? 0 : 0.42; s.talk = 0; s.smile = t < 1.5 ? 1 : Math.max(0, 1 - (t - 1.5) / 0.25); const a = Math.max(0, Math.min(6, Math.floor((t - 2.5) / 0.22))); if (a / 6 > s.six + 0.01) this.tick_(this.m.position); s.six = t < 1.5 ? 0 : a / 6; s.eye = t > 4.3 && t < 4.42 ? 0.1 : 1; }
    if (this.mode === 'watch') { want = 0.30; s.smile = 0; s.six = 1; s.talk = 0; const b = this.T % 6.1; s.eye = b < 0.16 ? 0.1 : 1; }
    if (this.mode !== 'ad') { const p = this.m.position, l = Math.max(0.4, cam.distanceTo(p)); s.gx += (Math.max(-1, Math.min(1, (p.z - cam.z) / l * 1.5)) - s.gx) * Math.min(1, dt * 4); s.gy += (Math.max(-1, Math.min(1, (cam.y - p.y) / l * 1.5)) - s.gy) * Math.min(1, dt * 4); } else { s.gx = Math.sin(this.T * 0.9) * 0.3; s.gy = 0; }
    this.lum += (want - this.lum) * Math.min(1, dt * (this.mode === 'stop' && this.t < 0.6 ? 40 : 5)); m.color.setScalar(this.lum); this.m.visible = near; if (!near || this.lum < 0.004 || (this.d -= dt) > 0) return; this.d = 0.05;
    if (this.mode === 'ad') drawAd(this.g, 270, 480, this.t, s, this.T, CAR); else { this.g.fillStyle = '#04110f'; this.g.fillRect(0, 0, 270, 480); drawFace(this.g, 135, 205, 98, s); text(this.g, '18:00', 135, 372, 44, '#cfe4de', 500); } this.tx.needsUpdate = true;
  }
  get glow(): number { return this.lum; }
}

/** 2F：每台螢幕一個員工，被拉成兩個。字先畫在一張貼圖上：1～101 號、兩個標籤、最下面一大塊計數 */
export const LAB = { w: 1024, h: 1088, cols: 8, cw: 128, ch: 64, body: 102, soul: 103 };
function labels(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = LAB.w; c.height = LAB.h; g.fillStyle = '#000'; g.fillRect(0, 0, LAB.w, LAB.h); const put = (i: number, t: string, px: number) => { g.save(); g.translate((i % LAB.cols) * LAB.cw, Math.floor(i / LAB.cols) * LAB.ch); g.beginPath(); g.rect(0, 0, LAB.cw, LAB.ch); g.clip(); g.font = `600 ${px}px ${F}`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, LAB.cw / 2, LAB.ch / 2 + 2); g.restore(); };
  for (let i = 1; i <= 101; i++) put(i - 1, 'No.' + String(i).padStart(3, '0'), 34); put(LAB.body, '身體', 44); put(LAB.soul, 'B2', 46);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 158px ${F}`; g.fillText('已分離', 256, 964); g.font = `700 134px ${F}`; g.fillText('101/102', 768, 964);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
/** 整面牆的大臉：每一台螢幕各畫一小塊，直接在著色器裡算 */
let labT: THREE.CanvasTexture | null = null;
export const wallMat = (): THREE.ShaderMaterial => { const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { lv: { value: 0 }, T: { value: 0 }, gaze: { value: new THREE.Vector2() }, smile: { value: 1 }, six: { value: 0 }, eye: { value: 1 }, talk: { value: 0 }, dmg: { value: 0 }, skew: { value: 0 }, only: { value: 0 }, cut: { value: 0 }, tug: { value: 0 }, lab: { value: null } },
  vertexShader: 'attribute vec2 fp;attribute vec2 st;attribute float pn;varying vec2 q,l,s;varying float no;void main(){q=fp;l=uv;s=st;no=pn;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float lv,T,smile,six,eye,talk,dmg,skew,only,cut,tug;uniform vec2 gaze;uniform sampler2D lab;varying vec2 q,l,s;varying float no;
float h1(float n){return fract(sin(n*91.7)*43758.5);}
vec2 crv(float t,float L){return vec2(L*t,L*(.46*smile*(1.+.12*talk)*t*t-.05*talk*(1.-t)*t+skew*t));}
float bez(vec2 p,float L,float w){float d=1e3;vec2 a=vec2(0.);for(int i=1;i<9;i++){vec2 b=crv(float(i)/8.,L),pa=p-a,ba=b-a;d=min(d,length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)));a=b;}return d-w;}
// ── 被拉成兩個的人：p 的單位是公尺，k 讓每個人的頭髮和肩膀不一樣 ──
float man(vec2 p,float k){
 float hd=(length((p-vec2(0.,.112))/vec2(1.,1.24))-(.070+.008*k)),nk=max(abs(p.x)-.030,abs(p.y-.01)-.07);
 vec2 r=vec2(.185+.045*fract(k*7.3),.30);float sh=(length((p-vec2(0.,-.345))/r)-1.)*.19;
 float hr=k>.62?max((length((p-vec2(0.,.085))/vec2(.100,.150))-1.)*.10,-p.y-.045):k>.3?(length((p-vec2(0.,.140))/vec2(.082,.082))-1.)*.082:1.;
 return min(min(hd,nk),min(sh,hr));}
float tag(float i,vec2 u){if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return 0.;vec2 c=vec2(mod(i,8.),floor(i/8.));return texture2D(lab,vec2((c.x+u.x)*128./1024.,1.-(c.y+1.-u.y)*64./1088.)).r;}
/** t：分開多少。左邊留下灰色的身體，右邊拉出發光的另一半，中間還連著絲 */
vec3 torn(vec2 c,float k,float t,float w,float a){
 float dx=w*t;vec3 o=vec3(0.);float d1=man(c+vec2(dx,0.),k);float n1=1.-smoothstep(-a,a,d1);
 vec3 live=mix(vec3(.07,.24,.19),vec3(.26,.58,.48),smoothstep(-.3,.2,c.y)),dead=mix(vec3(.030,.036,.035),vec3(.130,.146,.140),smoothstep(-.34,.2,c.y));o=mix(o,mix(live,dead,smoothstep(.02,.55,t)),n1);
 if(t>.004){vec2 p=c-vec2(dx,.012*sin(T*1.3+k*30.)*t);p.x+=(sin(p.y*34.-T*3.1+k*20.)*.006+sin(p.y*71.+T*4.3)*.003)*min(1.,t*2.);float d2=man(p,k),n2=1.-smoothstep(-a,a,d2);
  float row=floor(c.y*110.),half_=step(man(vec2(0.,c.y),k),0.),str=half_*step(abs(c.x),dx)*step(.62,h1(row+k*91.))*(.25+.75*abs(sin(row*1.7+T*6.)));float mid=t*(1.-t)*4.;
  o+=vec3(.42,.95,.78)*str*(mid*.85+.05)*(1.-n1*.6);o=mix(o,o*.35+vec3(.08,.34,.27)*(.35+.65*smoothstep(-.34,.15,c.y)),n2*.85);o+=vec3(.42,1.,.80)*(exp(-abs(d2)*110.)*.80+exp(-max(d2,0.)*20.)*.09)*min(1.,t*3.);}
 return o;}
void split(){
 float k=h1(floor(s.y+.5)),nn=floor(no+.5),a=fwidth(q.x)*1.1+.0008;vec3 c=vec3(.004,.016,.014);
 if(no>.5){vec2 p=(l*2.-1.)*vec2(.632,.352);c+=vec3(.005,.020,.017)*(step(.965,fract(p.x*7.9))+step(.965,fract(p.y*7.9)));float t=smoothstep(0.,1.,(cut-.5-k*2.3)/1.9);t=t*(1.+.05*sin(T*1.7+k*40.));vec3 m=torn(p,k,t,.285,a);c=max(c,m);
  c+=vec3(.42,.80,.68)*tag(nn-1.,(p-vec2(-.615,.215))/vec2(.225,.112))*.8;float z=smoothstep(.85,1.,t);c+=vec3(.42,.46,.44)*z*tag(102.,(p-vec2(-.385,-.348))/vec2(.200,.100))*1.4;c+=vec3(.55,1.,.84)*z*tag(103.,(p-vec2(.185,-.348))/vec2(.200,.100))*1.2;}
 else if(no>-.5){ // 中間六台：第 102 個，還沒被拉開
  vec2 p=(q-vec2(0.,-.42))/2.62;float t=tug*(.16+.05*sin(T*23.)*sin(T*7.));c=max(c,torn(p,.45,t,.285,a/2.62));float R=step(0.,q.x);vec2 u=(vec2(q.x-mix(-.665,.665,R),q.y-.77)/vec2(1.24,.62))+.5;if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)c=max(c,mix(vec3(.62,1.,.86),vec3(1.,.20,.12)*1.5,R)*texture2D(lab,vec2((u.x+R)*.5,u.y*256./1088.)).r*mix(1.,.55+.45*step(.18,fract(T*1.1)),R));}
 float sc=.90+.10*sin(l.y*330.);c*=sc;vec2 v=l*2.-1.;c*=1.-.10*dot(v,v);gl_FragColor=vec4(c*(.003+lv*.64),1.);}
void main(){if(s.x<.5)discard;if(s.x>1.5){split();return;}float id=floor(s.y+.5),k=h1(id),brk=step(k,dmg);vec2 p=q;
 if(dmg>0.){float g=step(.90-.25*dmg,h1(floor(T*9.)+id*3.1));p.x+=g*(h1(id+floor(T*14.))-.5)*1.4;}
 vec3 bg=mix(vec3(.16,.42,.36),vec3(.80,.92,.86),smoothstep(5.2,.6,length(p*vec2(.70,1.))));float a=fwidth(p.x)*1.2+.004;
 float ring=abs(length(p)-4.35)-.10;vec3 c=mix(vec3(.02,.21,.17),bg,smoothstep(-a,a,ring));
 float an=atan(p.x,p.y),rr=length(p),tk=abs(fract(an/6.28318*12.+.5)-.5)*6.28318/12.*rr;c=mix(vec3(.25,.5,.44),c,smoothstep(-a,a,max(tk-.05,abs(rr-3.85)-.22)));
 vec3 ink=vec3(.006,.030,.024);vec3 m=ink;float al=0.;
 for(float e=-1.;e<2.;e+=2.){vec2 c0=vec2(e*1.40+gaze.x*.36,.47+gaze.y*.16),r=(p-c0)/vec2(1.,max(eye,.05));float d=(length(r)-.39)*max(eye,.05);al=max(al,(1.-smoothstep(-a,a,d))*(1.-only));vec2 g=p-c0-vec2(.13+gaze.x*.13,.14+gaze.y*.08);if(eye>.4)m=mix(vec3(1.),m,smoothstep(-a,a,length(g)-.11));}
 vec2 o=p-vec2(0.,-.70);float t=six*1.5708,cs=cos(t),sn=sin(t);o=vec2(cs*o.x+sn*o.y,-sn*o.x+cs*o.y);float d=min(bez(o,1.18,.080),bez(vec2(-o.x,o.y),.90,.120));float mo=1.-smoothstep(-a,a,d);al=max(al,mo);
 c=mix(c,m,al);c=mix(c,vec3(.75,.42,.05),1.-smoothstep(-a,a,length(o)-.15));
 vec3 sm=vec3(.55,1.,.85)*(mo+.35*exp(-max(d,0.)*5.));c=mix(c,sm,only);
 float sc=.92+.08*sin(l.y*330.);c*=sc;vec2 v=l*2.-1.;c*=1.-.16*dot(v,v)*.5;
 if(brk>.5){float n=h1(floor(l.x*46.)+floor(l.y*26.)*57.+floor(T*18.)+id);float bar=step(.5,h1(floor(l.y*9.)+id+floor(T*5.)));c=mix(vec3(.003),vec3(n*.35),bar*step(.55,h1(id*7.+floor(T*2.3))));}
 gl_FragColor=vec4(c*(.004+lv*mix(.27,.62,only)),1.);}` }); m.uniforms.lab.value = labT ??= labels(); return m; };
