import { stick as stickTo } from './audio';
// 《小穎塊陶》寫實版 12F 試玩：電話 → 蹲過座位區 → 打卡 → 釘槍 → 推電源 → 它站起來了 → 電梯
import { cardFlat, cardMark, cardMat, myCard } from './cards';
import * as THREE from 'three';
import { Scares } from './scare';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { loadLevel, load, lite, push, sees, cloth, trace, route, gate, setCol, SEATS, type Level, type Seat, under, ammo, inCar, riding } from './level';
import { Lead } from './lead';
import { Rig, P, mix, type Pose, clock } from './rig';
import { aim, headAt, onHit, slide } from './shot';
import { Sound } from './audio';
import { Phone } from './phone';
import { ease, inp, keys, kt, onDev, poll, rumble, settle, setup, toast } from './input';
import { tale } from './after';
import { CarScreen } from './face';
import { Glow } from './soul';
import { Chief, HOME, MARK } from './chief';
import { doc, show, close as closeDoc, answer as answerDoc, keypad, digit, MEMORIAL, RECORD, CARD, FORM, NOTE } from './docs';
import { read, saveAuto, panel, type Save } from './save';
import scale from './scale.json';
import scale9 from './scale9.json';
import scale7 from './scale7.json';
import { type Grip, Floor9, FALLB, type Host, type Floor, type Hide } from './f9';
import { Floor7, specs } from './f7';
import { Floor4 } from './f4';
import scale4 from './scale4.json';
import { Floor2 } from './f2';
import scale2 from './scale2.json';
import { Floor1 } from './f1';
import { Prologue, type PHost } from './pro';
import scale1 from './scale1.json';
import scale3 from './scale3.json';
import { Floor3 } from './f3';

const V = THREE.Vector3, $ = (i: string) => document.getElementById(i)!, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, rnd = (a: number, b: number) => a + Math.random() * (b - a);
const Qs = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches || Qs.has('touch'), DBG = Qs.has('debug'), NOLOCK = touch || (DBG && !Qs.has('lock'));
if (touch) { document.body.classList.add('t'); lite.on = true; }
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ───────────── 畫面 ─────────────
const renderer = new THREE.WebGLRenderer({ canvas: $('c') as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.setClearColor(0x000000);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(72, 1, 0.03, 40); cam.rotation.order = 'YXZ'; scene.add(cam); scene.fog = new THREE.FogExp2(0x05070a, 0.028);
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 });
const comp = new EffectComposer(renderer, rt); comp.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.55, 1.1); if (!touch) comp.addPass(bloom);
const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, expo: { value: 5.8 }, dim: { value: 1 }, fear: { value: 0 }, aa: { value: 1 }, res: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,expo,fear,aa,dim;uniform vec2 res;varying vec2 vUv;
  float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
  float lm(vec3 c){c=c*expo;return dot(c/(1.+c),vec3(.3,.59,.11));}
  vec3 S(vec2 u){return texture2D(tDiffuse,u).rgb;}
  // FXAA（便宜的抗鋸齒，取代 4 倍取樣）
  vec3 fx(vec2 u){vec2 p=1./res;vec3 m=S(u);float M=lm(m),a=lm(S(u+vec2(-1.,-1.)*p)),b=lm(S(u+vec2(1.,-1.)*p)),c=lm(S(u+vec2(-1.,1.)*p)),d=lm(S(u+vec2(1.,1.)*p));float lo=min(M,min(min(a,b),min(c,d))),hi=max(M,max(max(a,b),max(c,d)));if(hi-lo<max(.012,hi*.1))return m;
  vec2 g=vec2(-((a+b)-(c+d)),((a+c)-(b+d)));float k=max((a+b+c+d)*.03,.004);g=clamp(g/(min(abs(g.x),abs(g.y))+k),-8.,8.)*p;vec3 A=.5*(S(u+g*(1./3.-.5))+S(u+g*(2./3.-.5))),B=A*.5+.25*(S(u-g*.5)+S(u+g*.5));float L=lm(B);return(L<lo||L>hi)?A:B;}
  void main(){vec2 c=vUv-.5;float r=dot(c,c);vec2 o=c*r*(.006+.02*fear);vec3 k=aa>.5?fx(vUv):S(vUv);k.r+=S(vUv+o).r-S(vUv).r;k.b+=S(vUv-o).b-S(vUv).b;
  k=aces(k*expo*.62*dim);k*=1.-smoothstep(.12,.62,r)*(.55+.4*fear);float l=dot(k,vec3(.3,.59,.11));k=mix(k,vec3(l),.10+.45*fear);
  k=mix(k*12.92,1.055*pow(max(k,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,k));k+=(h(floor(vUv*res*.75)+floor(time*24.)*vec2(17.3,9.1))-.5)*(.045+.05*fear)*(1.-l*.6);gl_FragColor=vec4(k,1.);}` });
comp.addPass(fin);
// 畫質：用「一張畫面最多算幾個像素」來控制，大螢幕才不會爆掉。自動會依幀率調整
type Ql = 'auto' | 'low' | 'mid' | 'high'; const QN: Record<Ql, string> = { auto: '自動', low: '低', mid: '中', high: '高' };
const saveSet = (): void => { try { localStorage.setItem('xy_real_set', JSON.stringify(set)); } catch { /* 不存也沒關係 */ } };
const set = { sens: 100, psens: 100, bright: 100, vol: 100, voice: 100, shake: true, invert: false, assist: true, rumble: true, auto: false, autoAmmo: true }; try { const v = JSON.parse(localStorage.getItem('xy_real_set') ?? '{}'); for (const k of Object.keys(set) as (keyof typeof set)[]) if (typeof v[k] === typeof set[k] && (typeof v[k] !== 'number' || (Number.isFinite(v[k]) && v[k] >= 0 && v[k] <= 300))) (set as Record<string, unknown>)[k] = v[k]; } catch { /* 用預設值 */ }
let ql: Ql = 'auto'; try { const v = localStorage.getItem('xy_real_q') as Ql; if (v in QN) ql = v; } catch { /* 沒有就用自動 */ }
const BUD = { low: 0.5e6, mid: 1.15e6, high: 2.4e6 }; let budget = touch ? 0.7e6 : 1.15e6, ceilB = touch ? 0.9e6 : 2.1e6;
/** 畫面在螢幕上真正的大小。iPhone 轉向、收網址列的時候，innerWidth 可能還是舊的 */
const area = (): [number, number] => [renderer.domElement.clientWidth || innerWidth, renderer.domElement.clientHeight || innerHeight]; let rw = 0, rh = 0;
function resize(): void {
  const [w, h] = area(); if (w < 1 || h < 1) return; rw = w; rh = h; const b = ql === 'auto' ? budget : BUD[ql], d = Math.min(devicePixelRatio, touch ? 1.5 : 2, Math.sqrt(b / (w * h)));
  const ms = ql === 'high' ? 4 : 0; for (const t of [comp.renderTarget1, comp.renderTarget2]) if (t.samples !== ms) { t.samples = ms; t.dispose(); }
  bloom.enabled = ql !== 'low'; fin.uniforms.aa.value = ms ? 0 : 1;
  renderer.setPixelRatio(d); renderer.setSize(w, h, false); comp.setPixelRatio(d); comp.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); fin.uniforms.res.value.set(w * d, h * d);
}
addEventListener('resize', resize); resize();
/** 尺寸和畫好的不一樣就重算：瀏覽器有時漏掉通知，或通知的時候給舊的數字，畫面會被壓扁。now＝馬上改，不然要連續兩次量到一樣才改 */
let fw = 0, fh = 0;
function refit(now = false): void {
  if (document.hidden) return; if (scrollX || scrollY) scrollTo(0, 0);   // iPhone 轉向後偶爾會把整頁推歪
  const [w, h] = area(); if (w < 1 || h < 1) return; if ((w !== rw || h !== rh) && (now || (w === fw && h === fh))) resize(); fw = w; fh = h;
}
setInterval(() => refit(), 250); for (const e of ['orientationchange', 'pageshow']) addEventListener(e, () => refit(true)); for (const e of ['fullscreenchange', 'visibilitychange']) document.addEventListener(e, () => refit(true)); window.visualViewport?.addEventListener('resize', () => refit());

// ───────────── 燈 ─────────────
const hemi0 = new THREE.HemisphereLight(0x5d7488, 0x0a0a0c, 0.045); scene.add(hemi0);
const torch = new THREE.SpotLight(0xffeccf, 0, 18, 0.50, 0.9, 1.55); torch.castShadow = true; torch.shadow.mapSize.setScalar(touch ? 512 : 1024); torch.shadow.camera.near = 0.12; torch.shadow.camera.far = 14; torch.shadow.bias = -0.0006; torch.shadow.normalBias = 0.012; torch.shadow.radius = 3; scene.add(torch, torch.target);
{ const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); const r = g.createRadialGradient(128, 128, 4, 128, 128, 128); r.addColorStop(0, '#fff'); r.addColorStop(0.28, '#eee'); r.addColorStop(0.4, '#b4b4b4'); r.addColorStop(0.62, '#8a8a8a'); r.addColorStop(0.9, '#555'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); g.globalAlpha = 0.025; for (let i = 0; i < 9; i++) { g.strokeStyle = i % 2 ? '#000' : '#fff'; g.lineWidth = 2 + i % 3; g.beginPath(); g.arc(128 + i, 128 - i, 20 + i * 12, 0, 7); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; torch.map = t; }
const mineC = myCard(); mineC.visible = false; cam.add(mineC);
const muzzle = new THREE.SpotLight(0xffd9a0, 0, 9, 1.2, 1, 1.5); scene.add(muzzle, muzzle.target);
const lift = new THREE.SpotLight(0xfff1dc, 0, 9, 1.05, 0.9, 1.2); lift.position.set(21.2, 2.3, -3.2); lift.target.position.set(18, 0, -3.2); scene.add(lift, lift.target);
const liftIn = new THREE.PointLight(0xfff1dc, 0, 3.2, 1.3); liftIn.position.set(20.95, 1.45, -3.2); scene.add(liftIn);
const faceL = new THREE.PointLight(0xdfe8ff, 0, 2.2, 1.2); scene.add(faceL);
const FP = 1.06; const only12 = new THREE.Group(); scene.add(only12);   // 12F 專屬的東西，換樓層時一次藏起來
const PL: THREE.PointLight[] = [];
const pl = (c: number, i: number, d: number, x: number, y: number, z: number) => { const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); l.userData.home = [x, y, z, i]; l.userData.hex = c; l.userData.dist = d; PL.push(l); scene.add(l); return l; };
pl(0xbfe6ff, 1.1, 6, 18.3, 2.4, -4.5); pl(0x30ff80, 0.025, 2.6, 10.6, 2.35, -4.5); pl(0x7fa0d8, 0.18, 9, 5, 2, -8.4);

// ───────────── 輸入 ─────────────
const key: Record<string, boolean> = {}; const hit = new Set<string>(); const jx = { x: 0, y: 0 };
let yaw = Math.PI / 2, pitch = 0, crouchTog = false, playing = false;
addEventListener('keydown', (e) => { if (e.repeat) return; key[e.code] = true; hit.add(e.code); if (['KeyC', 'ControlLeft', 'ControlRight'].includes(e.code) && !doc.open) crouchTog = !crouchTog; if (['Space', 'Tab', 'Backspace'].includes(e.code) || (playing && e.ctrlKey)) e.preventDefault();
  const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? (e.code === 'Backspace' ? '<' : ''); if (doc.open && doc.check && n) typeKey(n); });
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (playing && !paused && au.ctx?.state === 'suspended') void au.ctx.resume(); }, true);
addEventListener('beforeunload', (e) => { if (playing && !DBG) e.preventDefault(); });   // Ctrl 是蹲下，按到 Ctrl+W 至少會先問一聲
const typeKey = (n: string) => { au.play('key', { v: 0.5, r: 1.1 }).stop(0.12); const k = digit(n); if (k === true) { au.play('ding', { v: 0.4, r: 1.6 }); setTimeout(closeDoc, 450); } else if (k === false) { au.play('wrong', { v: 0.5 }); au.play('v_k4', { v: 0.6, delay: 0.25 }); } };
addEventListener('keyup', (e) => { key[e.code] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; });
const cv = $('c');
let mdx = 0, mdy = 0, lockT = 0;
addEventListener('mousemove', (e) => { if ((document.pointerLockElement !== cv && !(free && !paused)) || performance.now() - lockT < 80) return; edge = free && document.pointerLockElement !== cv ? (e.clientX < innerWidth * 0.06 ? -1 : e.clientX > innerWidth * 0.94 ? 1 : 0) : 0; if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) return; mdx += e.movementX; mdy += e.movementY; });
addEventListener('mousedown', (e) => { if (!playing || touch) return; if (document.pointerLockElement !== cv && !DBG) { if (!paused) lock(); if (!free) return; } if (e.button === 0) { hit.add('fire'); fireOn = true; } if (e.button === 2) key.ads = true; });
addEventListener('mouseup', (e) => { if (e.button === 2) key.ads = false; if (e.button === 0) fireOn = false; }); addEventListener('wheel', (e) => { if (playing && !paused && Math.abs(e.deltaY) > 4) hit.add(e.deltaY > 0 ? 'wheel' : 'prevW'); }, { passive: true }); addEventListener('contextmenu', (e) => e.preventDefault());
let paused = false, free = false, /** 用手把玩：不鎖滑鼠 */ padPlay = false, edge = 0, tries = 0, lockTm = 0;
const locked = () => document.pointerLockElement === cv;
const pause = () => { if (locked()) document.exitPointerLock(); paused = true; fireOn = false; mdx = mdy = edge = 0; for (const k in key) key[k] = false; $('pause').style.display = 'flex'; document.body.style.cursor = ''; void au.ctx?.suspend(); const why = noSave(); ($('psave') as HTMLButtonElement).disabled = !!why; $('pmsg').textContent = why || (savedAt ? `上次自動存檔：${Date.now() - savedAt < 60000 ? '不到 1 分鐘前' : `${Math.floor((Date.now() - savedAt) / 60000)} 分鐘前`}` : ''); };
const resume = () => { settle(); refit(true); paused = false; last = performance.now(); hit.clear(); $('pause').style.display = 'none'; document.body.style.cursor = 'none'; void au.ctx?.resume(); };
/** 鎖住滑鼠。剛按完 Esc 的一秒多瀏覽器會拒絕，所以失敗要再試；真的鎖不住就改用不鎖定的轉頭方式 */
const lock = () => { if (NOLOCK) return; clearTimeout(lockTm); tries = 0; tryLock(); };
const tryLock = () => { if (locked()) return; lockTm = window.setTimeout(lockFail, 600); try { const r = cv.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* 等下一次 */ } };
const lockFail = () => { if (locked()) return; if (++tries < 5) { tryLock(); return; } free = true; rounds.n++; if (paused && document.hasFocus()) resume(); };
document.addEventListener('pointerlockchange', () => { lockT = performance.now(); if (locked()) { clearTimeout(lockTm); free = padPlay = false; rounds.n = 0; edge = 0; if (paused) resume(); document.body.style.cursor = 'none'; } else if (playing && !NOLOCK) pause(); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && playing && !paused && (free || padPlay) && !locked()) pause(); });
addEventListener('blur', () => { if (playing && !NOLOCK && !paused) pause(); });
// 沒鎖到滑鼠（備用方式）的時候：講清楚，按任何按鍵也會再試一次；一直鎖不住就建議全螢幕
let relock = 0, lkT = ''; addEventListener('keydown', (e) => { if (!free || !playing || paused || NOLOCK || e.code === 'Escape' || performance.now() - relock < 3200) return; relock = performance.now(); lock(); });
const full = () => !!document.fullscreenElement, canFull = !touch && !!document.fullscreenEnabled, rounds = { n: 0 };
const lockHint = () => { const t = !free || !playing || paused || locked() || NOLOCK || padPlay ? '' : rounds.n < 2 ? '滑鼠沒有鎖住，點一下畫面' : window !== window.top ? '這裡鎖不住滑鼠。請用 Chrome 或 Edge 直接開遊戲網址' : full() ? '' : canFull ? '這個瀏覽器鎖不住滑鼠。按 Esc 暫停，選「全螢幕」' : '這個瀏覽器鎖不住滑鼠。建議改用 Chrome 或 Edge'; if (t !== lkT) { lkT = t; $('lk').textContent = t; $('lk').style.display = t ? 'block' : 'none'; } }; setInterval(lockHint, 200);
document.querySelectorAll<HTMLButtonElement>('.fsb').forEach((b) => { if (!canFull) return; b.style.display = ''; const name = () => { b.textContent = full() ? '離開全螢幕' : '全螢幕'; }; document.addEventListener('fullscreenchange', name); b.onclick = () => { void (full() ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => { $('pmsg').textContent = '這個瀏覽器不能全螢幕。'; }); }; });
document.addEventListener('fullscreenchange', () => { if (!full() && canFull && playing && !paused && free) pause(); });   // 沒鎖住時按 Esc 只會離開全螢幕，順便暫停
$('pgo').onclick = () => { if (NOLOCK || inp.dev === 'pad') { padPlay = inp.dev === 'pad'; resume(); } else lock(); };
{ // 設定：馬上生效、馬上記住
  const use = () => { fin.uniforms.expo.value = 5.8 * (set.bright / 100); au.volume(set.vol / 100, set.voice / 100); saveSet(); };
  document.querySelectorAll<HTMLInputElement>('#sets input').forEach((e) => { const k = e.dataset.k as keyof typeof set, num = e.type === 'range', out = e.parentElement!.querySelector('output'), show = () => { if (num) { e.value = String(set[k]); out!.textContent = `${set[k]}%`; } else e.checked = !!set[k]; }; show(); e.addEventListener('input', () => { (set as Record<string, unknown>)[k] = num ? +e.value : e.checked; show(); use(); }); });
  const off = () => { $('sets').style.display = 'none'; }, on = () => { $('sets').style.display = 'flex'; }; $('pset').onclick = $('mset').onclick = on; $('sback').onclick = off; $('skeys').onclick = keys; addEventListener('keydown', (e) => { if (e.code === 'Escape' && $('sets').style.display === 'flex') { e.stopImmediatePropagation(); off(); } }, true); queueMicrotask(use);
}
$('psave').onclick = () => panel('save', { make: () => (noSave() ? null : snap()), back: () => {} });
$('pload').onclick = () => panel('load', { load: (d) => { $('pmsg').textContent = '載入中'; (d.phase >= 100 ? loadFloor(floorOf(d.phase)) : Promise.resolve()).then(() => { applySave(d); $('pmsg').textContent = ''; $('pgo').click(); }, () => { $('pmsg').textContent = '這層載入失敗，請檢查網路再試一次。'; }); }, back: () => {} });
$('pquit').onclick = () => { playing = false; location.reload(); };
setup({
  hit, key, jx, look: (x, y) => { mdx += x; mdy += y; }, rate: () => 0.0021 * (set.sens / 100) * (1 - ads * 0.4), playing: () => playing, paused: () => paused, pause: () => pause(), crouch: (on) => { if (!doc.open) crouchTog = on ?? !crouchTog; }, fire: (on) => { fireOn = on; }, ads: () => ads, auto: () => { set.auto = !set.auto; saveSet(); au.play('latch', { v: 0.5, r: set.auto ? 1.3 : 1 }); toast(set.auto ? '自動開槍：開。準心對到敵人就會開槍' : '自動開槍：關', 2); }, aiming: () => !!key.ads,
  paper: () => (!doc.open ? 0 : doc.check ? 2 : doc.ask ? 3 : 1), asked: () => !!askT, opt: () => set,
}, cv, touch);

// ───────────── 介面 ─────────────
const au = new Sound(); let subT = 0;
const say = (who: string, t: string, d = 3) => { $('sub').innerHTML = (who ? `<b>${who}</b>` : '') + kt(t); $('sub').style.opacity = '1'; subT = d; };
/** 左側任務欄：做完的打勾留一下，下面接新的。done=false 代表是換掉，不算完成 */
const HINT: Record<string, string> = { '拿下自己的紙卡': '老鐘旁邊的卡架上', '躲到柱子後面': '紅光照到就死，員工也一樣', '穿過會議廳，把卡插進去': '別吵到他們', '跑！': '追上打卡鐘，不要回頭', '找出阿昱的開關': '隔一下才敲一聲、影子背著包包站著的，才是他', '回答問題，離開面談室': '{yn}。題目會反著問，聽清楚', '回答最後三題': '{yn}', '按住 {use} 拉下拉桿': '過一格就不會退回。有怪先放手打', '把東西收進紙箱': '馬克杯、合照、手電筒', '用電腦寄出交接文件': '', '拿手機': '', '抱起紙箱': '', '搭電梯下樓': '走出辦公室，右轉', '在走廊的打卡鐘打卡': '打了卡，辦公室的門才會開', '蹲著穿過座位區，找到總開關': '別跑，別用手電筒照他們', '在附近找能防身的東西': '施工區在總開關旁邊', '推上總開關': '電梯要有電才會動', '回到電梯': '', '側門開了，回到電梯': '跟著綠色箭頭走', '跟著蘇經理': '他往講台走了', '把離職單拿給蘇經理簽': '他癱坐在講台旁邊', '再打一次卡，回辦公室': '組長辦公室在進門左手邊', '去組長辦公室簽名': '門鎖密碼的線索在牆上', '找桓組長簽名': '看看他桌上有什麼', '打倒桓組長': '躲到柱子後面，等他撞上去卡住，再開槍', '打倒站起來的桓組長': '他會閃。等他舉手要丟東西，再開槍', '和桓組長對決': '滴答聲一停，他就會衝過來。一槍定勝負', '把離職單拿給桓組長簽': '', '穿過走廊，找蘇經理簽名': '他們不動的時候，也別背對他們', '找東西劈開門': '消防箱裡有斧頭', '回走廊，劈開盡頭的門': '看著他們，他們就不會動', '找到蘇經理': '', '聽秒針，找到真的那扇門': '三個時鐘，只有一個在走', '打壞投影機': '他只看得到光裡的東西，也聽得到槍聲', '走右邊那扇門': '出電梯往右', '只剩檔案室那條路': '從一排排鐵櫃中間穿過去', '穿過機房': '', '把離職單拿給阿昱': '', '撐到備用電力恢復': '用手電筒照著他們，他們會走得很慢', '找到人資長室，蓋章': '接待員聽得到腳步聲，蹲著走', '躲起來，別讓他看到': '躲進置物櫃，或蹲在桌子後面', '把手機留在別的房間': '他會到處走動，聽到皮鞋聲就躲進置物櫃', '趁他離開，去人資長室蓋章': '等他走過去再進去', '回電梯，快跑': '{run}快跑', '找執行長簽名': '茶几上有彈藥，先拿', '撐過去': '哪一面螢幕黑掉，人就從那一面爬出來', '打斷他身上的三條線': '打柱子上的紅圈；地上發亮就快閃開', '聽腳步聲，開槍': '開槍的火光會照亮四周', '把離職單拿給執行長': '', '離開公司': '', '聽人資長說話': '他講完，閘門才會開', '決定怎麼離開': '打卡下班、簽同意書，或跟人資長談。集滿 5 張紙卡，可以拿給他看', '決定怎麼離開（紙卡 5／5）': '打卡下班、簽同意書，或把紙卡拿給人資長', '下去 B1': '人資長旁邊的門開了', '把紙卡一張一張打下去': '', '最後是自己的卡': '', '打斷觸手上發光的接頭': '印章也會壓到員工，可以引他們過去', '上樓，離開公司': '', '走出去': '' };
let task = '', doneT = 0; const goal = (t: string, done = true) => {
  if (t === task) return; if (task && done) { $('tdone').innerHTML = '✓　' + kt(task); $('tdone').style.display = 'block'; doneT = 3.5; } else if (!done) { $('tdone').style.display = 'none'; doneT = 0; }
  task = t; $('tnow').innerHTML = kt(t); $('thint').innerHTML = kt(HINT[t] ?? HINT[t.replace(/（.*$/, '')] ?? ''); $('tnow').style.display = $('thint').style.display = t ? 'block' : 'none'; $('goal').style.opacity = t || doneT > 0 ? '1' : '0'; if (t) { $('tnow').classList.remove('new'); void $('tnow').offsetWidth; $('tnow').classList.add('new'); } };
let bigT = 0; const banner = (t: string, sub: string) => { $('big').innerHTML = `<b>${t}</b><span>${kt(sub)}</span>`; $('big').style.opacity = '1'; bigT = 4; };
const HOW = { touch: '戴上耳機，把燈關掉。<br>左邊拖曳走路，推到底是快跑。右邊拖曳轉頭。<br>走到重要的地方會自動存檔', pad: '戴上耳機，把燈關掉。<br>左搖桿走路　右搖桿轉頭　{use} 互動　{fire} 開槍<br>全部按鍵和自訂在「設定」的「手把按鍵」' }; const how = (): void => { $('how').innerHTML = inp.dev !== 'kb' ? kt(HOW[inp.dev]) : kt(HOW0); }; onDev.push(how); const HOW0 = touch ? '戴上耳機，把燈關掉。<br>左邊拖曳移動，右邊拖曳轉頭。請把手機橫放。' : '戴上耳機，把燈關掉。<br>WASD 移動　C 或 Ctrl 蹲下　Shift 快走　E 互動<br>F 手電筒　左鍵開槍　右鍵瞄準　R 裝彈<br>Esc 暫停、存檔、讀檔。也可以用 Xbox 類手把玩'; how();

// ───────────── 人 ─────────────
const STAND = P({ handL: [0.27, 0.80, 0.05], handR: [-0.27, 0.80, 0.05] });
const SIT = P({ hip: [0, -0.36, -0.03], torso: [0.20, 0, 0], head: [0.24, 0, 0], thigh: [1.5, 1.46], open: [0.13, 0.13], knee: [1.42, 1.5], handL: [0.13, 0.815, 0.37], handR: [-0.13, 0.815, 0.37], tip: 1, curl: 0.42 });
const SLUMP = P({ torso: [0.42, 0.06, 0.10], head: [0.35, 0.05, 0.42], hip: [0, -0.05, 0], thigh: [0.12, 0.05], knee: [0.2, 0.12], handL: [0.24, 0.70, 0.22], handR: [-0.22, 0.66, 0.26], curl: 0.5 });
const REACH = P({ torso: [0.30, 0, 0], head: [-0.10, 0, 0.22], hip: [0, -0.06, 0.05], thigh: [0.5, -0.25], knee: [0.45, 0.3], handL: [0.16, 1.38, 0.72], handR: [-0.14, 1.32, 0.76], curl: 0.55, tip: 0 });
const FALL = P({ hip: [0, -0.86, -0.12], pelvis: [1.35, 0, 0.1], torso: [0.15, 0.2, 0.05], head: [-0.15, 0.7, 0.2], thigh: [-1.35, -1.15], knee: [0.1, 0.5], handL: [0.34, 0.07, 0.88], handR: [-0.30, 0.07, 0.62], curl: 0.6 });
class Coworker {
  rig: Rig; pos: THREE.Vector3; face: number; look = 0; susp = 0; typing: { stop(t?: number): void; gain: GainNode } | null = null; headY = 0; t = Math.random() * 9; turned = false; gone = false;
  constructor(readonly s: Seat, src: THREE.Object3D) { this.rig = new Rig(src); this.pos = new V(s.x, 0, -s.y); this.face = Math.PI + s.rz; this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.face; only12.add(this.rig.root); this.rig.apply(SIT); }
  head(): THREE.Vector3 { return new V(this.pos.x, 1.18, this.pos.z); }
  update(dt: number, pl: THREE.Vector3, on = true): void {
    this.t += dt; const work = !this.turned && this.look < 0.05;
    this.typing?.gain.gain.setTargetAtTime(work && power !== 'off' ? 0.42 : 0, au.ctx.currentTime, 0.05);
    if (!on) return;
    let a = Math.atan2(pl.x - this.pos.x, pl.z - this.pos.z) - this.face; a = Math.atan2(Math.sin(a), Math.cos(a));
    const p = P({ ...SIT }); const w = this.turned ? 1 : this.look, tw = clamp(a, -2.75, 2.75) * w;
    p.torso = [0.2 - 0.1 * w, tw * 0.36, 0]; p.head = [0.24 * (1 - w) + 0.02, tw * 0.62, tw * 0.05]; if (work) { p.head[1] += Math.sin(this.t * 0.4) * 0.03; p.handL = [0.13 + Math.sin(this.t * 3.1) * 0.018, 0.815, 0.37]; p.handR = [-0.13 + Math.sin(this.t * 2.7) * 0.022, 0.815, 0.37]; }
    this.rig.apply(p, work ? this.t * 2.2 : 0);
  }
}
const tmpH = new V(), TIPS = ['Head', ...['Left', 'Right'].flatMap((s) => ['Index3', 'Middle3', 'Ring3', 'Pinky3', 'Thumb3'].map((f) => s + 'Hand' + f)), 'LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg', 'LeftToeBase', 'RightToeBase'];
type HM = 'off' | 'idle' | 'walk' | 'search' | 'lunge' | 'hit' | 'fall' | 'down' | 'grab' | 'gap' | 'jam' | 'glass';
class Hunter {
  rig: Rig; x = 0; z = 0; face = 0; mode: HM = 'off'; t = 0; hp = 4; ph = 0; from: Pose = STAND; cur: Pose = STAND; lost = 0; seen = new V(); dir: THREE.Vector3 | null = null; navT = 0; groan = 2; hitSide = 1; /** 衝電梯：想跑多快、現在多快、中彈慢下來多久、手能伸過門板多少 */ top = 0; run = 0; stun = 0; reach = 0;
  constructor(src: THREE.Object3D) { this.rig = new Rig(src); this.rig.root.visible = false; scene.add(this.rig.root); }
  set(m: HM): void { this.mode = m; this.t = 0; this.from = this.cur; }
  place(x: number, z: number, f: number): void { this.rig.clean(); this.x = x; this.z = z; this.face = f; this.rig.root.visible = true; this.cur = SLUMP; this.set('idle'); }
  hurt(part: number): void { if (this.mode === 'fall' || this.mode === 'down' || this.mode === 'off') return; if (this.mode === 'gap' || this.mode === 'jam') { this.stun = 0.22; const at = stickTo(this, 1.2); au.play('soft' + Math.floor(rnd(0, 3)), { at, v: 1 }); au.play('groan' + (3 + Math.floor(rnd(0, 3))), { at, v: 0.8, r: 0.72 }); return; }   /* 衝電梯的時候打不倒，只會頓一下 */ this.hp -= part; this.hitSide = Math.random() < 0.5 ? -1 : 1; const at = stickTo(this, 1.2); au.play('soft' + Math.floor(rnd(0, 3)), { at, v: 1 }); au.play('groan' + (3 + Math.floor(rnd(0, 3))), { at, v: 0.7, r: 0.72 }); if (this.hp <= 0) { this.set('fall'); au.play('soft0', { at: stickTo(this, 0.2), v: 1.3, r: 0.7, delay: 0.95 }); } else this.set('hit'); }
  update(dt: number): void {
    if (this.mode === 'off') return; this.t += dt; const T = this.t, P0 = player.p; let sp = 0; const dx = P0.x - this.x, dz = P0.z - this.z, d = Math.hypot(dx, dz);
    const vis = d < 14 && sees({ x: this.x, y: 1.5, z: this.z }, { x: P0.x, y: player.eye, z: P0.z });
    const turn = (a: number, k: number) => { let e = a - this.face; e = Math.atan2(Math.sin(e), Math.cos(e)); this.face += clamp(e, -k * dt, k * dt); };
    let tgt: Pose = SLUMP;
    if (this.mode === 'idle') { if (d < 3.2 || T > 5.5) { this.set('walk'); this.seen.copy(P0); } turn(Math.atan2(dx, dz), 0.5); }
    if (this.mode === 'walk' || this.mode === 'search') {
      if (vis || (d < 2 && !player.crouch) || player.noise > 6) { this.lost = 0; this.seen.copy(P0); player.noise = 0; if (this.mode === 'search') this.set('walk'); } else this.lost += dt;
      if (this.lost > 5 && Math.hypot(this.seen.x - this.x, this.seen.z - this.z) < 0.7 && this.mode === 'walk') this.set('search');
      if (this.mode === 'search' && T > 4) { this.seen.set(rnd(2, 10), 0, -rnd(3.9, 5.1)); this.set('walk'); this.lost = 0; }
      if (this.mode === 'walk') { this.navT -= dt; if (this.navT < 0) { this.navT = 0.25; this.dir = vis && d < 2.5 ? new V(dx, 0, dz).normalize() : route(this, this.seen); } sp = vis ? 1.15 : 0.95; if (this.dir) { turn(Math.atan2(this.dir.x, this.dir.z), 2.6); } if (d < 1.75 && vis) { this.set('lunge'); au.play('groan1', { at: stickTo(this, 1.5), v: 1.1, r: 0.85 }); } }
      this.ph += sp * dt * 3.1; const s = Math.sin(this.ph), c = Math.cos(this.ph); const w = sp > 0 ? 1 : 0;
      tgt = P({ ...SLUMP, hip: [s * 0.035 * w, -0.05 + Math.abs(c) * 0.025 * w, 0], pelvis: [0, s * 0.10 * w, s * 0.05 * w], torso: [0.42, -s * 0.12 * w, 0.10 - s * 0.05], head: [0.30 - 0.3 * (vis ? 1 : 0), 0.05 + (this.mode === 'search' ? Math.sin(T * 1.3) * 0.8 : 0), 0.42], thigh: [s * 0.42 * w + 0.06, -s * 0.26 * w], knee: [0.12 + Math.max(0, c) * 0.55 * w, 0.10 + Math.max(0, -c) * 0.22 * w], foot: [0.1 * w * Math.max(0, c), 0.22 * w], handL: [0.24, 0.70, 0.22 - s * 0.10], handR: [-0.22, 0.66, 0.26 + s * 0.06] });
      if (Math.sign(c) !== Math.sign(Math.cos(this.ph - sp * dt * 3.1)) && w) au.play('step' + Math.floor(rnd(0, 5)), { ref: 3.2, at: stickTo(this, 0.1), v: c > 0 ? 0.9 : 0.6, r: 0.72 });
      this.groan -= dt; if (this.groan < 0) { this.groan = rnd(3, 6); au.play(Math.random() < 0.5 ? 'breath3' : 'groan2', { at: stickTo(this, 1.5), v: 0.65, r: 0.66 }); }
    }
    if (this.mode === 'lunge') { tgt = REACH; sp = T > 0.35 ? 2.7 : 0; turn(Math.atan2(dx, dz), 3); this.dir = new V(Math.sin(this.face), 0, Math.cos(this.face)); if (d < 0.72 && T > 0.35 && !gone) caught(); else if (T > 1.35) this.set('walk'); }
    if (this.mode === 'hit') { tgt = P({ ...SLUMP, torso: [0.10, 0, 0.05], head: [0.05, 0, 0.3], thigh: [-0.1, 0.35], knee: [0.3, 0.4], hip: [0, -0.08, -0.06] }); if (T > 0.75) this.set('walk'); }
    if (this.mode === 'fall') { const k = P({ hip: [0, -0.46, 0], torso: [0.5, 0.2, 0], head: [0.5, 0, 0.2], thigh: [0.25, 0.1], knee: [1.65, 1.5], foot: [1, 1], handL: [0.3, 0.45, 0.2], handR: [-0.25, 0.4, 0.25] }); tgt = this.rig.back ? FALLB : T < 0.6 ? k : FALL; if (T > 1.7) this.set('down'); }
    if (this.mode === 'down') tgt = this.rig.back ? P({ ...FALLB, handL: [0.52 + Math.sin(T * 2.6) * 0.015, 0.08, -0.38] }) : P({ ...FALL, handL: [0.34 + Math.sin(T * 2.6) * 0.015, 0.07, 0.88] });
    if (this.mode === 'grab') { tgt = P({ ...REACH, handL: [0.12, 1.42, 0.42], handR: [-0.12, 1.40, 0.42], torso: [0.16, 0, 0], head: [-0.42, 0, 0.16 + Math.sin(T * 30) * 0.025] }); }
    if (this.mode === 'gap') { const g = route(this, { x: 19.0, z: -3.2 }); if (this.x < 18.98 && g) { this.stun -= dt; this.run = this.stun > 0 ? Math.min(this.run, this.top * 0.45) : Math.min(this.top, this.run + 7 * dt); sp = this.run; const w = clamp(sp / 4.5, 0.38, 1); this.dir = g; if (this.x > 15) this.dir = new V(1, 0, clamp((-3.2 - this.z) * 2, -1, 1)).normalize(); turn(Math.atan2(this.dir.x, this.dir.z), 8); this.ph += sp * dt * 2.3; const s = Math.sin(this.ph), c = Math.cos(this.ph); tgt = P({ ...REACH, handL: [0.16, 1.32, 0.60 + s * 0.12], handR: [-0.14, 1.28, 0.60 - s * 0.12], pelvis: [0, s * 0.15 * w, 0], thigh: [s * 0.75 * w, -s * 0.75 * w], knee: [0.3 + Math.max(0, c) * 0.9 * w, 0.3 + Math.max(0, -c) * 0.9 * w] }); if (w < 0.6) tgt = mix(tgt, SLUMP, 0.6); if (Math.sign(s) !== Math.sign(Math.sin(this.ph - sp * dt * 2.3))) au.play('step' + Math.floor(rnd(0, 5)), { ref: 4.5, at: stickTo(this, 0.1), v: 1.1 + w * 0.8, r: 0.75 }); } else { turn(Math.PI / 2, 9); const k = Math.sin(T * 13) * 0.12; tgt = P({ ...REACH, torso: [0.12, 0, 0], handL: [0.22, 1.50, 0.42 + k], handR: [-0.20, 1.42, 0.42 - k], head: [-0.05, 0, 0.2] }); } }
    if (this.mode === 'jam') {   // 一隻手和臉卡在門縫裡，往裡面撈
      this.x = lerp(this.x, 19.5, 1 - Math.exp(-dt * 14)); this.z = lerp(this.z, -3.2, 1 - Math.exp(-dt * 14)); turn(Math.PI / 2, 9); this.stun -= dt; const k = Math.sin(T * 9), q = Math.sin(T * 23) * 0.03;
      tgt = P({ ...REACH, torso: [0.34, -0.25, 0], head: [-0.30, 0.1, 0.12 + Math.sin(T * 31) * 0.05], handL: [0.02 + k * 0.05, 1.36 + Math.cos(T * 7) * 0.09, (this.stun > 0 ? 0.55 : 0.92) + q], handR: [-0.24, 1.46, 0.36 + q] });
    }
    if (this.mode === 'glass') { tgt = REACH; if (this.x < 10.5) { this.dir = new V(10.6 - this.x, 0, -4.5 - this.z).normalize(); sp = 4.6; this.ph += sp * dt * 2.6; const s = Math.sin(this.ph), c = Math.cos(this.ph); tgt = P({ ...REACH, thigh: [s * 0.7, -s * 0.7], knee: [0.3 + Math.max(0, c) * 0.8, 0.3 + Math.max(0, -c) * 0.8] }); } else tgt = P({ ...REACH, handL: [0.24, 1.5, 0.44], handR: [-0.22, 1.42, 0.44], head: [-0.1, Math.sin(T * 9) * 0.1, 0.25] }); turn(Math.PI / 2, 7); }
    if (sp && this.dir) { this.x += this.dir.x * sp * dt; this.z += this.dir.z * sp * dt; push(this as { x: number; z: number }, 0.22); }
    if (this.mode === 'hit' || this.mode === 'fall') slide(this, this.rig, dt);
    const k = this.mode === 'walk' || this.mode === 'search' || this.mode === 'down' || this.mode === 'idle' || this.mode === 'gap' || this.mode === 'jam' || this.mode === 'glass' ? 1 - Math.exp(-dt * (this.mode === 'jam' ? 16 : 9)) : 1 - Math.exp(-dt * (this.mode === 'fall' ? 5.5 : 12)); this.cur = mix(this.cur, tgt, k);
    this.rig.apply(this.cur, this.mode === 'down' ? T * 2.2 : 0); this.rig.root.position.set(this.x, 0, this.z); this.rig.root.rotation.y = this.face; huntAt.x = this.x; huntAt.z = this.z;
    if (this.mode === 'glass' || this.mode === 'gap' || this.mode === 'jam') {   // 量實際的指尖和頭，超過門板就整個人往後退，不會穿過去
      this.reach = lerp(this.reach, this.mode === 'jam' ? 0.55 : 0, 1 - Math.exp(-dt * (this.mode === 'jam' ? 12 : 22))); const wall = this.mode === 'glass' ? 11.0 : 19.97 + this.reach; this.rig.root.updateMatrixWorld(true); let far = -99; for (const b of TIPS) far = Math.max(far, this.rig.bone(b).getWorldPosition(tmpH).x + (b === 'Head' ? 0.14 : 0.035)); if (far > wall) { this.rig.root.position.x -= far - wall; }
    }
  }
}

// ───────────── 玩家 ─────────────
const player = { p: new V(21.0, 0, -3.2), v: new V(), eye: 1.6, crouch: false, bob: 0, noise: 0, step: 0 };
let chief: Chief, cdoor: THREE.Group, cdT = 0, solved = false, hasForm = false, wound = 0, safe = 0, cp = 0, amb = 0, roomGoal = 1, guide = false, tipT = 0, dry = false, missed = 0; const boxes: { m: THREE.Object3D; n: number; from: number; on: boolean; fall: number }[] = [];
/** 試玩網址：不動存檔、也不留紀錄 */
/** 測試網址 ?3f：從 4F 逃進電梯開始，看三樓和新的 2F */
const L3 = /[?&]3f\b/.test(location.search);
/** 測試網址 ?proj：從 9F 大會議廳門口開始 */
const PJT = /[?&]proj\b/.test(location.search);
/** 試玩桓組長：從他辦公室開始，拿著 18 根釘子 */
const HUT = /[?&]huan\b/.test(location.search);
const SOLO = /[?&]meet\b/.test(location.search) ? 'meet' : null, TRY = !!SOLO || L3 || PJT || HUT || /[?&](b2|boss|end)\b/.test(location.search), CF = [12, 9, 7, 4, 2];
/** 曾經拿過的紙卡（樓層）：跨場次保留，重新玩也算數。以前的存檔、上次結局的紀錄也一起算進來 */
const ever = ((): Set<number> => {
  const o = new Set<number>(), add = (a: unknown) => { if (Array.isArray(a)) for (const n of a) if (CF.includes(n as number)) o.add(n as number); }; const js = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
  add(js('xy_real_cards')); const b = read(); for (const s of [b.auto, ...b.slots]) if (s) { add(s.got); if (s.cards >= 5) add(CF); } const m = js('xy_real_miss'); if (Array.isArray(m) && m.length < 5) add(CF.filter((n) => !m.includes(n))); return o;
})();
const keep5 = () => { if (!TRY) try { localStorage.setItem('xy_real_cards', JSON.stringify([...ever])); } catch { /* 沒關係 */ } }; keep5();
/** 這一場和以前拿過的合起來幾張（cardB、cardU：舊存檔只記張數，讀進來時先記著） */
const union = () => CF.filter((n) => got.has(n) || ever.has(n)).length, cardsN = () => Math.min(5, Math.max(union(), cardB + union() - cardU)), take5 = (n: number) => { got.add(n); ever.add(n); keep5(); };
let heavy: number | null = null, wep: 0 | 1 | 2 = 0, rapid: number | null = null, magC = 40, fireOn = false, taps = 0; let gunB: THREE.Object3D, gunC: THREE.Object3D, drumC: THREE.Object3D; const own = (k: number) => (k === 0 ? hasGun : k === 1 ? heavy !== null : rapid !== null), swap = (k: 0 | 1 | 2) => { if (!own(k) || k === wep || gone || cool > 0.2) return; wep = k; drawT = 0.15; au.play('latch', { v: 0.6, r: k ? 0.8 : 1.2 }); }, nextW = (d = 1) => { for (const i of d > 0 ? [1, 2] : [2, 1]) { const k = ((wep + i) % 3) as 0 | 1 | 2; if (own(k)) { swap(k); return; } } };
/** 火藥擊釘器：獨立的模型，握把位置和釘槍一樣 */
/** 連發釘槍：黃黑色、粗槍管、下面一個圓的釘匣 */
const rapidModel = (): THREE.Object3D => {
  const g = new THREE.Group(), b = gunA.clone(), yel = new THREE.MeshStandardMaterial({ color: 0xc08a12, roughness: 0.55, envMapIntensity: 0.5 }), blk = new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.5, metalness: 0.3 }), stl = new THREE.MeshStandardMaterial({ color: 0x8d9094, roughness: 0.3, metalness: 0.9 }); b.visible = true;
  b.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const s = (m.material as THREE.MeshStandardMaterial).clone(), k = s.color; if (k.r > k.g * 1.8 && k.r > 0.15) s.color.set(0xb98210); m.material = s; }); b.getObjectByName('strip')?.removeFromParent(); g.add(b);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
  const d = new THREE.Group(); d.name = 'drum'; add(new THREE.CylinderGeometry(0.056, 0.056, 0.058, 36).rotateZ(Math.PI / 2), blk, 0, 0, 0, d); for (const q of [-1, 1]) { add(new THREE.CylinderGeometry(0.044, 0.044, 0.004, 36).rotateZ(Math.PI / 2), yel, q * 0.031, 0, 0, d); for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.007, 0.007, 0.005, 10).rotateZ(Math.PI / 2), blk, q * 0.0325, Math.sin(i * 1.047) * 0.028, Math.cos(i * 1.047) * 0.028, d); } d.position.set(0, -0.052, 0.135); g.add(d);
  add(new THREE.CylinderGeometry(0.021, 0.021, 0.10, 24).rotateX(Math.PI / 2), blk, 0, 0.022, 0.245); for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.008, 24).rotateX(Math.PI / 2), stl, 0, 0.022, 0.212 + i * 0.022); add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.05, 16).rotateX(Math.PI / 2), stl, 0, 0.022, 0.315);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(0.03, 0.055, 0.02), new V(0.052, 0.075, 0.09), new V(0.046, 0.055, 0.17), new V(0.022, 0.030, 0.205)]), 24, 0.0065, 8), blk, 0, 0, 0); return g;
};
/** 連發釘槍的火光：只有槍口一小朵，不照亮整個畫面 */
const spark = ((): THREE.Mesh => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.translate(64, 64); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) { g.save(); g.rotate((i / 7) * 6.283 + (i % 2) * 0.22); const l = 34 + (i * 37) % 26, q = g.createLinearGradient(0, 0, l, 0); q.addColorStop(0, 'rgba(255,214,140,.8)'); q.addColorStop(0.5, 'rgba(255,140,50,.4)'); q.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -7); g.quadraticCurveTo(l * 0.5, -6, l, 0); g.quadraticCurveTo(l * 0.5, 6, 0, 7); g.fill(); g.restore(); }
  const q = g.createRadialGradient(0, 0, 2, 0, 0, 30); q.addColorStop(0, 'rgba(255,240,205,1)'); q.addColorStop(0.4, 'rgba(255,170,80,.55)'); q.addColorStop(1, 'rgba(255,110,30,0)'); g.fillStyle = q; g.fillRect(-64, -64, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), new THREE.MeshBasicMaterial({ map: t, color: 0x8a7a66, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide })); m.visible = false; return m;
})(); let sparkT = 0, burst = 0;
const heavyModel = () => { const g = new THREE.Group(); g.add(gunSrc.clone()); return g; }; let gunSrc: THREE.Object3D;
let gunA: THREE.Object3D;
let myGlow: Glow | null = null; let body: Rig, gun: THREE.Object3D, tor: THREE.Object3D, lv: Level, hunter: Hunter; const crew: Coworker[] = [];
let cine: { p: THREE.Vector3; t: THREE.Vector3; fov: number } | null = null, ground = 0, sunV = 0, bare = 0, carry = false, got = new Set<number>(), cardB = 0, cardU = 0, proOn = false, hide: Hide | null = null, hideT = 0, torchLock = false, glow = 8, lampK = 1, lie = false, grip: Grip | null = null, mine = false, mineK = 0, dash = false, dashK = 0; let officeT = 0, liftGone = false; let hasGun = false, nails = 0, cool = 0, recoil = 0, ads = 0, sway = new THREE.Vector2(), torchOn = true, torchQ = new THREE.Quaternion(), gone = false, punched = false, drawT = 0;
let power: 'on' | 'off' = 'on', phase = 0, doorT = 0, doorGoal = 0, flick = 0, fear = 0, shake = 0; let hum: { set(v: number): void };
const nailsIn: THREE.Mesh[] = []; const nailGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 0.035, 6).rotateX(Math.PI / 2), nailMat = new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 0.9, roughness: 0.35 });
const dust = (() => { const n = 260, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = rnd(-3, 3); a[i * 3 + 1] = rnd(-1.6, 1.4); a[i * 3 + 2] = rnd(-5, 0); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!, r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(1, '#0000'); x.fillStyle = r; x.fillRect(0, 0, 32, 32); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.011, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffeccf, opacity: 0.35 })); m.frustumCulled = false; scene.add(m); return m; })();

// ───────────── 樓層 ─────────────
type FN = 12 | 9 | 7 | 4 | 2 | 1 | 3;   // 3＝地牢（舊廠房）
 const floors: Partial<Record<FN, Floor>> = {}, loading: Partial<Record<FN, Promise<Floor>>> = {}; let fn: FN = 12, fx: Floor | null = null, lastAuto: Save | null = null;   // fx：12F 以外的目前樓層
const floorOf = (ph: number): FN => (ph >= 600 ? 3 : ph < 100 ? 12 : ph < 200 ? 9 : ph < 300 ? 7 : ph < 400 ? 4 : ph < 500 ? 2 : 1), NEXT: Partial<Record<FN, FN>> = { 12: 9, 9: 7, 7: 4, 4: 2, 2: 1, 1: 3 }, FIRST: Record<number, number> = { 9: 101, 7: 201, 4: 301, 2: 401, 1: 501, 3: 601 };
const sent = new WeakSet<THREE.Texture>();
/** 先把材質編譯好、貼圖送進顯示卡，走進去才不會頓一下。要指定跟遊戲一樣的畫布，不然編出來的是另一個版本，等於白做 */
async function ready(): Promise<void> {
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(rt); const done = renderer.compileAsync(scene, cam); renderer.setRenderTarget(was); await done;
  const L: THREE.Texture[] = []; scene.traverse((o) => { const m = (o as THREE.Mesh).material; for (const q of m ? (Array.isArray(m) ? m : [m]) : []) for (const t of Object.values(q)) if (t instanceof THREE.Texture && !sent.has(t) && t.image && !(t as THREE.DataTexture).isDataTexture && !(t as unknown as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) { sent.add(t); L.push(t); } });
  for (let i = 0; i < L.length; i++) { renderer.initTexture(L[i]); if (i % 3 === 2) await new Promise((f) => setTimeout(f, 12)); }
}
/** 下一層在背景先載好，換樓層時才不會停頓 */
const loadFloor = (n: FN): Promise<Floor> => (loading[n] ??= (async () => {
  const sc = n === 3 ? scale3 : n === 9 ? scale9 : n === 7 ? scale7 : n === 4 ? scale4 : n === 2 ? scale2 : scale1, ms = n === 3 ? ['yu', 'qu', 'hr0', 'ceo', 'c_suit', 'c_woman', 'c_worker', 'x_suit', 'x_woman', 'x_worker'] : n === 9 ? ['lin', 'hr'] : n === 7 ? ['yu'] : n === 4 ? ['hr', 'guide'] : n === 2 ? ['ceo'] : ['hr', 'hr0']; const [l, ...m] = await Promise.all([loadLevel(sc.lm, sc.v, n, 0, (sc as { lmb?: number }).lmb ?? 0), ...ms.map((x) => load(`./m/${x}.glb`))]) as [Level, ...{ scene: THREE.Group }[]]; const src: Record<string, THREE.Object3D> = { ...people }; ms.forEach((x, i) => { src[x] = m[i].scene; });
  const box = touch ? gather(n, [l.root, ...m.map((x) => x.scene)]) : null, had = new Set(scene.children), u0 = uses9.length; const f = n === 3 ? new Floor3(host, l, src, rapidModel()) : n === 9 ? new Floor9(host, l, src) : n === 7 ? new Floor7(host, l, src, heavyModel()) : n === 4 ? new Floor4(host, l, src) : n === 1 ? new Floor1(host, l, src) : new Floor2(host, l, src, await new THREE.TextureLoader().loadAsync('./m/cctv.webp')); mats.set(n, l.mats); if (box) { box.o = scene.children.filter((o) => !had.has(o)); box.u = uses9.slice(u0); } await ready(); floors[n] = f; return f;
})().catch((e) => { delete loading[n]; throw e; }));
const mats = new Map<FN, THREE.MeshStandardMaterial[]>();
/** 手機：離開的樓層整層放掉，再去的時候重新載入。B2 的怪物共用材質，1F 打完王會馬上回來，這兩層留著 */
interface Own { o: THREE.Object3D[]; u: Use[]; g: THREE.BufferGeometry[]; t: Set<THREE.Texture> }
const kept = new Map<FN, Own>();
function gather(n: FN, L: THREE.Object3D[]): Own { const w: Own = { o: [], u: [], g: [], t: new Set() }; for (const r of L) r.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; w.g.push(m.geometry); for (const v of Object.values(m.material)) if (v instanceof THREE.Texture) w.t.add(v); }); kept.set(n, w); return w; }
function forget(): void {
  for (const n of [9, 7, 4, 2] as FN[]) { const w = kept.get(n); if (!w || n === fn || n === NEXT[fn] || !floors[n]) continue; delete floors[n]; delete loading[n]; kept.delete(n); mats.delete(n); for (const o of w.o) o.removeFromParent(); for (const u of w.u) { const i = uses9.indexOf(u); if (i >= 0) uses9.splice(i, 1); } for (const g of w.g) g.dispose(); for (const t of w.t) { t.dispose(); (t.source.data as ImageBitmap | null)?.close?.(); } }
}
let people: Record<string, THREE.Object3D> = {};
function setFloor(n: FN): void {
  if (fx && fx !== floors[n]) fx.off(); if (fn !== n) for (const [k, ms] of mats) if (k !== n) for (const m of ms) for (const t of [m.map, m.normalMap, m.roughnessMap, m.emissiveMap, m.lightMap]) t?.dispose();   // 離開的樓層把貼圖從顯示卡放掉，回來會自己再傳
  if (touch) setTimeout(forget, 5000); fn = n; fx = n === 12 ? null : floors[n]!; setCol(n); only12.visible = !fx; lv.root.traverse((o) => { if (o.parent === lv.root && !/^(car|doorA|doorB)$/.test(o.name)) o.visible = !fx; }); clearNails(); hunter.set('off'); hunter.rig.root.visible = false; chief.set('off'); scene.environmentIntensity = 0.55; lift.position.set(21.2, 2.3, -3.2); lift.target.position.set(18, 0, -3.2); lift.angle = 1.05; lift.distance = 9;
  PL.forEach((l, i) => { const h = fx ? fx.pl[i] ?? [0, -9, 0, 0] : (l.userData.home as number[]); l.position.set(h[0], h[1], h[2]); l.intensity = h[3]; l.distance = (fx && h[4]) || (l.userData.dist as number); l.color.setHex(l.userData.hex as number); }); cam.far = n === 3 || n === 1 ? 75 : 40; cam.updateProjectionMatrix(); const nx = NEXT[n]; if (nx && (nx !== 3 || cardsN() >= 5)) setTimeout(() => void loadFloor(nx).catch(() => {}), 9000);
}
/** 黑畫面裡直接換到另一層的某個位置 */
function* warp(n: number, ph: number, x: number, z: number, y: number): Generator<number> {
  const k = n as FN; while (!floors[k]) { void loadFloor(k).catch(() => {}); yield 0.4; } setFloor(k); phase = ph; ground = 0; player.p.set(x, 0, z); player.v.set(0, 0, 0); yaw = y; pitch = 0; crouchTog = false; fear = wound = shake = 0; doorT = doorGoal = 0; gate.shut = true; clearNails(); fx!.set(ph); hum.set(n === 3 ? 0.12 : 0); player.eye = 0.35; if (n !== 3) wep = 0; yield 0.4; if (ph !== 503) $('black').style.background = '#000'; $('black').style.transition = 'opacity 1.6s'; $('black').style.opacity = '0'; yield 0.6;
}
/** 電梯裡換樓層：門關著，等下一層載好就換掉外面 */
function* goFloor(n: number): Generator<number> {
  const k = n as FN; while (!floors[k]) { void loadFloor(k).catch(() => {}); yield 0.4; } const r = au.play('rumble', { v: 0.5, r: 1.3, loop: true }); yield 1.4; setFloor(k); fx!.set(FIRST[k]); hum.set(k === 7 ? 0.05 : k === 4 ? 0.22 : k === 2 ? 0.42 : k === 1 ? 0.14 : 0.35); liftLv = 1; yield 2.2; r.stop(0.15); au.play('thud', { v: 1.1, r: 0.6 }); shake = 0.35; yield* fx!.arrive();
}
const host: Host = {
  scene, cam, get au() { return au; }, beam: lift, get player() { return player; }, get phase() { return phase; }, set phase(v) { phase = v; }, get nails() { return nails; }, set nails(v) { nails = v; }, get cards() { return cardsN(); }, set cards(v) { if (v > cardsN()) take5(fn); }, trial: TRY, solo: SOLO, get under() { return tabU >= 0; }, get dash() { return dash; }, set dash(v) { dash = v; if (v) crouchTog = false; }, get shake() { return shake; }, set shake(v) { shake = v; }, get doorGoal() { return doorGoal; }, set doorGoal(v) { doorGoal = v; }, get gone() { return gone; }, get answered() { return answered; }, get busy() { return ringing || phone.st !== 'away' || doc.open; }, get gunUp() { return hasGun; },
  mono: (v) => mono(v), speak, line: (a, b, c, d) => line(a, b, c, d), say: (a, b, c) => say(a, b, c), ring: () => ring(), hang: () => hang(), goal: (t, d) => goal(t, d), banner: (a, b) => banner(a, b), run: (g) => run(g), auto: () => auto(), flash: (a, b) => flash(a, b), hurt: (x, z) => hitFrom(x, z), kill: () => { if (gone) return; gone = true; fear = 1; shake = 1; au.play('metal', { v: 0.9, r: 0.45 }); au.play('thud', { v: 1.6, r: 0.5 }); run(death); }, gateShut: (b) => { gate.shut = b; }, hum: (v) => hum.set(v), use: (u) => { uses9.push(u); },
  get heavy() { return heavy; }, set heavy(v) { if (heavy === null && v !== null) wep = 1; heavy = v; }, get rapid() { return rapid; }, set rapid(v) { if (rapid === null && v !== null) { wep = 2; drawT = 0.15; magC = Math.min(MAGC, v); } if (v === null && wep === 2) wep = 0; rapid = v; }, warp: (n, ph, x, z, y) => warp(n, ph, x, z, y), floorArrive: () => fx!.arrive(), get taps() { return taps; }, get eHeld() { return !!key.KeyE; }, get aim() { return aimId; }, yn: () => ynK, ask: (t, k) => { const e = $('ask'); if (!t) { if (askT) { askT = ''; e.classList.remove('on'); } return; } if (t !== askT) { askT = t; e.querySelector('b')!.textContent = t; e.classList.add('on'); } (e.querySelector('u') as HTMLElement).style.width = Math.max(0, k * 100).toFixed(1) + '%'; e.classList.toggle('late', k < 0.35); }, look: (y, p) => { yaw = y; pitch = p; }, lamp: (k) => { lampK = k; }, car: (k) => { liftLv = k; }, soul: (k) => { if (!k && !myGlow) return; myGlow ??= new Glow(body.root); myGlow.set(k); }, get lie() { return lie; }, set lie(v) { lie = v; }, get mine() { return mine; }, set mine(v) { mine = v; if (!v) mineK = 0; }, get mineAt() { return mineC; }, get grip() { return grip; }, set grip(v) { grip = v; }, torch, get torchOn() { return torchOn; }, pl: (i, v, c) => { PL[i].intensity = v; if (c !== undefined) PL[i].color.setHex(c); }, env: (v) => { scene.environmentIntensity = v; }, get noise() { return player.noise; }, unring: () => { if (!ringing) return; ringing = false; ringer?.stop(0.2); phone.set('end'); }, hemi: (v) => { hemi0.intensity = v; }, lockTorch: (b) => { if (torchLock && !b) torchOn = true; torchLock = b; }, plAt: (i, x, y, z) => { PL[i].position.set(x, y, z); }, hide: (o) => { hide = o; hideT = o ? 0.6 : 0; if (o) crouchTog = false; }, get hidden() { return hide !== null; }, cine: (p, t, f) => { cine = p && t ? { p: new V(...(p as [number, number, number])), t: new V(...(t as [number, number, number])), fov: f ?? 50 } : null; document.body.classList.toggle('cine', !!cine); }, ground: (y) => { ground = y; }, missing: () => (cardsN() >= 5 ? [] : CF.filter((n) => !got.has(n) && !ever.has(n))), desk: (on) => pro.epilogue(on), bare: (n) => { if (n !== bare) { bare = n; document.body.classList.toggle('bare', n > 0); } }, sun: (v) => { sunV = v; }, fade: (v, sec, w) => { const b = $('black'); b.style.background = w ? '#f4efe6' : '#000'; b.style.transition = `opacity ${sec}s`; b.style.opacity = String(v); }, stage12: (on) => { if (!fx) return; fx.root.visible = !on; only12.visible = on; for (const c of crew) c.rig.root.visible = false; lv.root.traverse((o) => { if (o.parent === lv.root && !/^(car|doorA|doorB)$/.test(o.name)) o.visible = on; }); if (on) { lv.room.value = 1.5; lv.flash.value = 0.12; } else lv.flash.value = 0; }, force: () => { if (!ringing) return; ringing = false; answered = true; ringer?.stop(); phone.set('talk'); au.play('static', { v: 0.3, wet: 0.03, pan: 0.5 }); }, go: (n) => goFloor(n),
  mail: (k) => { if (k === 1) { mail = true; buzz = 0; } else { phone.read = true; au.play('vibe', { v: 0.35, r: 1.5 }); au.play('tick', { v: 0.5, r: 1.8, wet: 0.05 }); } }, get mailUp() { return phone.st === 'chat'; },
  finish: (html, more) => { mail = false; $('after').style.display = more ? '' : 'none'; $('endt').innerHTML = html; $('end').style.display = 'flex'; playing = false; document.body.style.cursor = ''; if (document.pointerLockElement) document.exitPointerLock(); },
} as Host;

// ───────────── 劇本 ─────────────
interface Use { id: string; at: THREE.Vector3; r: number; label: () => string | null; go: () => void }
let aimId: string | null = null, askT = '', ynK: 'Y' | 'N' | null = null; const uses: Use[] = [], uses9: Use[] = []; let pro: Prologue;
let co: Generator<number> | null = null, wait = 0; const cuts: string[] = []; const run = (g: () => Generator<number>) => { if (co) { if (DBG) cuts.push(`${fn}/${phase} ${String(g).slice(0, 60)}`); pend.length = 0; dropCall(); } co = g(); wait = 0; };
/** 前一段劇情還在講電話就被下一段接手：把手機收好，不要一直響或卡在耳邊 */
function dropCall(): void { if (ringing) { ringing = false; ringer?.stop(); phone.set('away'); } else if (phone.st === 'talk' || phone.st === 'ear') { talk?.stop(); if (vox && vox === talk) voxT = 0; phone.set('end'); } }
const A = '阿昱', Y = '小穎'; let carLight = 0, talk: { stop(t?: number): void } | null = null, ringer: { stop(t?: number): void } | null = null, answered = false, ringing = false;
const phone = new Phone(), carAd = new CarScreen((n, at) => au.play(n, { at, v: 1.15, ref: 1.4, wet: 0.12 }), (at) => au.play('tick', { at, v: 0.9, r: 1.3, ref: 1.2 }));
const ring = () => { ringing = true; answered = false; phone.set('buzz'); ringer = au.play('ring', { v: 0.42, loop: true, wet: 0.2, pan: 0.35 }); buzz = 0; };
let buzz = 9, /** 口袋裡的手機在震，等著拿出來看 */ mail = false; const pick = () => {                       // 第一下：拿出來看是誰；第二下：接
  if (phone.st === 'buzz') { phone.set('look'); au.play('cloth', { v: 0.55, r: 1.25, pan: 0.3 }); return; } if (phone.st !== 'look' || phone.t < 0.45) return;
  ringing = false; answered = true; ringer?.stop(); phone.set('talk'); au.play('torch', { v: 0.35, r: 1.5 }); au.play('static', { v: 0.2, wet: 0.03, pan: 0.5 }); };
const hang = () => { phone.set('end'); au.play('torch', { v: 0.3, r: 1.2 }); au.play('static', { v: 0.12, r: 1.3, wet: 0.03, pan: 0.4 }); };
/** 播一句配音＋字幕，回傳要等多久 */
/** 一次只有一個人講話：後面的開始，前面的就收掉，不會疊在一起 */
let vox: { stop(t?: number): void } | null = null, voxId = '', voxT = 0, restT = 0; const said = new Map<string, number>();
/** 一次只有一個人講話。直接換人講（演出用）：上一個淡掉 */
const mono = <T extends { stop(t?: number): void }>(v: T): T => { vox?.stop(0.12); vox = v; voxId = ''; voxT = 0; return v; };
type PlayO = NonNullable<Parameters<Sound['play']>[1]>; interface Speech { id: string; who: string; t: string; d: number; o: PlayO; phone: boolean }
const pend: Speech[] = []; const GAP = 0.15;
/** 打鬥時隨口講的話：有人正在講話就不講了，不排隊 */
const BARK = new Set(['m5', 'm7', 'h3', 'c2', 'c3', 'c7', 'c9', 'c10', 'c11', 'c12', 'c13', 'c15']);
function utter(s: Speech): void { say(s.who, s.t, s.d + 0.5); const v = mono(au.play('v_' + s.id, s.o)); voxId = s.id; voxT = s.d; if (s.phone) { talk = v; au.play('static', { v: 0.045, r: 0.8, wet: 0.01, pan: 0.5 }); } }
/** 講一句話，回傳幾秒後講完。同一句還在講、剛講完就不重播（連按 E）；別人還在講就排在後面，不切斷。地牢和 BOSS 戰的提醒不能等，照樣直接講 */
function speak(id: string, who: string, t: string, o: PlayO, gap = 0.45, phone = false): number {
  const d = (au.len('v_' + id) || t.length * 0.24) + (o.delay ?? 0); if (id === voxId && voxT > 0) return voxT + gap; if ((said.get(id) ?? 0) > 0) return gap;
  let w = voxT > 0.12 ? voxT + GAP : pend.length ? Math.max(0, restT) : 0; for (const p of pend) { w += p.d + GAP; if (p.id === id) return w + gap; }
  if (w && fn !== 3 && !gone) { if (BARK.has(id) && w > 1) return gap; if (w < 7) { pend.push({ id, who, t, d, o, phone }); return w + d + gap; } }
  pend.length = 0; utter({ id, who, t, d, o, phone }); return d + gap;
}
function voices(dt: number): void {
  for (const [k, v] of said) if (v <= dt) said.delete(k); else said.set(k, v - dt);
  if (voxT > 0) { if ((voxT -= dt) <= 0) { if (voxId) said.set(voxId, 2.2); voxId = ''; restT = GAP; } } else if (pend.length && (restT -= dt) <= 0) utter(pend.shift()!);
}
function hush(): void { pend.length = 0; vox?.stop(0.1); vox = null; voxId = ''; voxT = 0; said.clear(); }
const line = (id: string, who: string, t: string, gap = 0.45): number => { const ph = who === A || who === '？？？' || who === '小創'; return speak(id, who, t, ph ? { v: 1.0, wet: 0.03, pan: 0.5 } : { v: 0.62, wet: 0.16 }, gap, ph); };
/** 開場在電梯裡：門關著，玩家哪裡都去不了，電話講完門才開 */
function* intro(): Generator<number> {
  carLight = proOn ? 0.7 : 1; torchOn = false; if (!proOn) $('black').style.opacity = '0'; const run1 = au.play('rumble', { v: 0.5, r: 1.3, loop: true }); yield 2.6;
  run1.stop(0.15); carAd.set('stop'); au.play('thud', { v: 1.2, r: 0.6 }); au.play('metal', { v: 0.45, r: 0.6 }); shake = 0.55; yield 0.12; carLight = 0.35; yield 0.1; carLight = 1; yield 0.16; carLight = 0; if (proOn) pro.dark(); au.play('pdown', { v: 0.7 }); hum.set(0.12); yield 1.5;
  ring(); while (!answered) yield 0.1; yield 0.9; yield line('a1', A, '小穎？先別出聲。', 0.4); yield line('a2', A, '電梯斷電了。總開關在辦公室最裡面。', 0.35); yield line('a3', A, '外面有打卡鐘，先打卡。它們才會當你還是員工。', 0.3); hang();
  torchLock = false; proOn = false; if (!torchOn) { torchOn = true; au.play('torch', { v: 0.5 }); } yield 0.5; au.play('metal', { v: 0.3, r: 0.8 }); au.play('slide', { v: 1, r: 0.6 }); doorGoal = 1; hum.set(0.5); yield 0.9; gate.shut = false; phase = 1; auto(); goal('在走廊的打卡鐘打卡'); line('y1', Y, '……又是十二樓。');
}
/** 打卡 → 門禁解鎖。提醒邊走邊聽，不用站著等 */
$('tip').innerHTML = kt('{crouch}');
function* afterPunch(): Generator<number> {
  yield Math.max(0.9, au.len('v_k1') - 0.8) /* 打卡鐘講完再響 */; ring(); while (!answered) yield 0.1; yield 0.6; const w = line('a4', A, '門要開了。蹲低，慢慢走。', 0.25); yield 0.7; openOffice(); phase = 2; guide = true; goal('蹲著穿過座位區，找到總開關'); yield Math.max(0.1, w - 0.7); yield line('a5', A, '別用燈照他們。他們，只是在加班。', 0.4); hang(); if (phase === 2) auto();
}
const openOffice = () => { gate.office = false; au.play('latch', { v: 0.8, at: { x: 11, y: 2.2, z: -4.5 } }); au.play('slide', { v: 1, r: 0.8, at: { x: 11, y: 1.2, z: -4.5 }, delay: 0.15 }); };
function* onGun(): Generator<number> { yield 0.7; line('y2', Y, '裝潢用的釘槍……只剩六發。'); goal('推上總開關'); if (phase === 2) auto(); yield 0; }
function* onPower(): Generator<number> {
  phase = 4; goal(''); au.play('lever', { v: 1.2 }); au.play('thud', { v: 1, delay: 0.05 }); au.play('metal', { v: 0.55, r: 0.7, delay: 0.1 }); leverUp = true; hold = { x: 6.6, z: -4.5, t: 0 }; yield 0.9;
  power = 'off'; hum.set(0.02); yield 0.5; hold = { x: 6.6, z: -4.5, t: 1.8 }; yield 1.7;                                           // 所有鍵盤聲同時停了
  flash(0.16, 0.5); yield 1.3; for (const c of crew) c.turned = true; yield 0.25; flash(0.24, 0.8); shake = 0.25; au.play('interf', { v: 0.4, r: 0.5 }); yield 1.4;
  const h = crew.find((c) => c.s.seat === 11)!; h.gone = true; h.rig.root.visible = false; h.typing?.stop(); au.play('creak1', { at: h.head(), v: 1.2, r: 0.8 }); au.play('cloth', { at: h.head(), v: 0.9, r: 0.7 }); yield 1.7;
  hunter.hp = 4; hunter.place(7.4, -4.05, -Math.PI / 2); hold = { x: 7.4, z: -4.05, t: 0.9 };   /* 站偏一點，才不會剛好被同事的頭擋住 */ flash(0.3, 1); fear = 0.8; au.play('metal', { v: 0.8, r: 0.55 }); au.play('rumble', { v: 0.7 }); yield 1.2; hum.set(0.5); goal('回到電梯'); hold = null; phase = 5; yield 1.4; say(Y, '……', 1.2);
}
/** 跑出辦公室：玻璃門在身後關上，它撞了上來 */
function* sealed(): Generator<number> {
  phase = 20; goal(''); gate.office = true; au.play('slide', { v: 1.3, r: 1.5, at: { x: 11, y: 1.2, z: -4.5 } }); au.play('thud', { v: 1.3, r: 0.9, at: { x: 11, y: 1.2, z: -4.5 }, delay: 0.3 });
  if (hunter.mode !== 'down' && hunter.mode !== 'fall' && hunter.mode !== 'off') {
    if (hunter.x > 10.6) { hunter.x = 10.55; hunter.z = -4.5; } hunter.set('glass'); let w = 0; while (hunter.x < 10.45 && w++ < 40) yield 0.1;
    for (const [n, g] of [['glass0', 0.8], ['glass1', 0.55], ['glass0', 1.1]] as [string, number][]) { au.play(n, { v: 1.5, r: 0.7, at: { x: 10.95, y: 1.4, z: -4.5 } }); au.play('soft0', { v: 1.2, r: 0.6, at: { x: 10.95, y: 1.4, z: -4.5 } }); shake = Math.max(shake, 0.22); yield g; }
    flash(0.14, 0.8); yield 0.2; hunter.set('off'); hunter.rig.root.visible = false; au.play('groan2', { v: 0.7, r: 0.5, at: { x: 9, y: 1.4, z: -4.5 } });
  } else yield 1; yield 0.8; goal('按電梯'); liftAsk = true; auto();
}
let liftAsk = false, entered = false;
function* refused(): Generator<number> {
  liftAsk = false; goal(''); yield 0.5; au.play('wrong', { v: 0.4 }); yield 0.3; yield line('k2', '電梯', '離職手續未完成。缺少「工作交接」簽名。', 0.9);
  ring(); while (!answered) yield 0.1; yield 0.8; yield line('a9', A, '電梯要離職單簽完才會動。你還缺「工作交接」的簽名。', 0.4); yield line('a10', A, '組長的辦公室，進門左手邊。去找他簽。', 0.4); hang(); phase = 21; auto(); goal('再打一次卡，回辦公室');
}
function* emptied(): Generator<number> {            // 再進去的時候，人全部不見了，螢幕還亮著
  for (const c of crew) { c.gone = true; c.rig.root.visible = false; c.typing?.stop(); } hunter.set('off'); hunter.rig.root.visible = false; yield 2.6; openOffice(); phase = 22; auto(); goal('去組長辦公室簽名'); hum.set(0.25); while (player.p.x > 10.4) yield 0.1; yield 0.5; line('y5', Y, '人呢……？'); yield 1;
}
const unlock = () => { solved = true; phase = 23; auto(); gate.chief = false; au.play('lock', { v: 0.9, at: { x: 11, y: 1.1, z: -1.4 } }); au.play('door', { v: 0.8, r: 0.8, at: { x: 11, y: 1.1, z: -1 }, delay: 0.35 }); goal('找桓組長簽名'); };
/** 打桓組長的時候，玻璃感應門鎖著，打贏才開 */
let lockTold = false; const lockOffice = () => { gate.office = true; lockTold = false; au.play('slide', { v: 1, r: 1.3, at: { x: 11, y: 1.2, z: -4.5 } }); au.play('latch', { v: 1, r: 0.7, at: { x: 11, y: 2.2, z: -4.5 }, delay: 0.35 }); };
/** 看完慰留紀錄：檯燈熄了，外面有椅輪聲 */
function* rolling(): Generator<number> {
  phase = 24; goal(''); cp = 1; lockOffice(); yield 0.6; yield line('y6', Y, '阿昱……？', 0.8); ring(); while (!answered) yield 0.1; yield 0.7; yield line('a11', A, '別看那個。拿了就走。', 0.5); hang(); yield 0.9;
  au.play('spark', { v: 0.6 }).stop(0.4); roomGoal = 0.05; amb = 1; hum.set(0.03); yield 1.2; bossAt = 1; chief.place(2.4, -4.5, Math.PI / 2, 'prowl'); goal('離開組長辦公室'); auto(); yield* meet();
}
function* meet(): Generator<number> { let t = 0; while (player.p.x > 10.75) { if (chief.mode !== 'prowl') chief.set('prowl'); yield 0.1; } while (t < 7 && !(sees({ x: chief.x, y: 1.2, z: chief.z }, cam.position) && Math.hypot(chief.x - player.p.x, chief.z - player.p.z) < 6.5)) { t += 0.1; yield 0.1; } if (bossAt > 1) { goal(bossAt > 2 ? '和桓組長對決' : '打倒站起來的桓組長'); banner(...BANNER[bossAt]); if (bossAt > 2) { yield 0.4; yield* lineUp(); yield 0.6; } else yield 1.5; hold = null; if (chief.mode === 'prowl') chief.begin(); return; } goal('打倒桓組長'); banner('打倒桓組長', '讓他撞上柱子，趁他卡住的時候開槍'); chief.begin(); au.play('creak1', { v: 1.3, r: 0.6, at: stickTo(chief, 1) }); yield 0.8; line('c1', '桓組長', '你走了……誰來做？'); yield 1; }
function* beaten(): Generator<number> { phase = 25; amb = 1; goal(''); yield 4.3; openOffice(); yield line('c16', '桓組長', '……你比我敢走。', 0.6); goal('把離職單拿給桓組長簽'); auto(); }
function* signed(): Generator<number> {
  goal(''); au.play('paper', { v: 0.8 }); yield 0.9; for (let i = 0; i < 3; i++) { au.play('pen', { v: 0.9, r: 0.8 + i * 0.05, at: stickTo(chief, 0.9) }); yield 0.55; } line('c4', '桓組長', '交接……完成。'); yield 1.9; chief.set('done'); hasForm = true; phase = 26; signature(); show(FORM(1), '', () => { goal('回到電梯'); auto(); }); au.play('page', { v: 0.7 });
}
/** 桓組長打到第幾段：死掉、讀檔都從這一段開始 */
let bossAt = 1, slowT = 0, tipL = ''; /** 每一段房間的亮度：他站起來以後，燈會亮回來一點 */ const ROOM = [0, 0.05, 0.20, 0.14];
function bossStage(n: number): void {
  bossAt = n; roomGoal = ROOM[n]; flash(0.25, 1); shake = Math.max(shake, 0.3); dropT = Math.min(dropT, 1.5); auto(); run(n === 3 ? faceOff : standUp);
}
const BANNER: [string, string][] = [['', ''], ['', ''], ['他站起來了', '他會躲、會閃。等他舉手要丟東西的時候開槍'], ['對決', '滴答聲停、他衝過來再開槍。一槍定勝負']];
function* standUp(): Generator<number> { goal(''); hold = { x: chief.x, z: chief.z, t: 1.3 }; yield 1.7; flash(0.12, 0.6); yield 2.1; hold = null; yield 0.3; goal('打倒站起來的桓組長'); banner(...BANNER[2]); }
function* faceOff(): Generator<number> { goal(''); hold = { x: chief.x, z: chief.z, t: 1.2 }; yield 1.2; flash(0.12, 0.6); yield 1.3; yield* lineUp(); goal('和桓組長對決'); banner(...BANNER[3]); yield 0.5; hold = null; }
/** 對決：畫面黑一下，兩個人面對面站在走道兩頭。之後只能在原地附近左右移動（見 tick） */
function* lineUp(): Generator<number> {
  hold = { x: HOME.x, z: HOME.z, t: 0 }; const b = $('black'); b.style.transition = 'opacity .3s'; b.style.opacity = '1'; yield 0.38; chief.mark(HOME.x, HOME.z, Math.PI / 2); player.p.set(MARK.x, 0, MARK.z); player.v.set(0, 0, 0); crouchTog = false; yaw = Math.PI / 2; pitch = -0.03; if (nails < 6) nails = 6; fillMag(); rl = 0; yield 0.25; b.style.transition = 'opacity .5s'; b.style.opacity = '0'; yield 0.3;
}
/** 頭頂的燈：借電梯廳那盞過來用。站起來的時候閃、對決的時候亮在他頭上（衝出來就跑進黑暗裡）、倒下以後照著他 */
let topI = 0, topOn = false, topT = 0;
function topLamp(dt: number): void {
  const l = PL[0]; if (fx || !l) { topOn = false; topI = 0; return; } const m = chief.mode, st = chief.stage; let w = 0, at = true; if (!dream && !gone) { if (m === 'rise') w = chief.t > 1.5 ? 3.4 : 0; else if (st === 3 && ['post', 'watch', 'miss'].includes(m)) w = m === 'watch' ? 6.5 : 1.6; else if (st === 3 && m === 'dash') { w = 6.5; at = false; } else if (phase === 25 && (m === 'out' || m === 'fall')) w = 2.6; }
  if (!w && topI < 0.02) { if (topOn) { topOn = false; const h = l.userData.home as number[]; l.position.set(h[0], h[1], h[2]); l.intensity = h[3]; l.color.setHex(l.userData.hex as number); l.distance = l.userData.dist as number; } topI = 0; return; }
  if (!topOn || (w > 3 && topI < 2)) topT = 0.5; topT -= dt; topOn = true; topI = lerp(topI, w, 1 - Math.exp(-dt * 9)); if (at && w) l.position.set(chief.x, 2.42, chief.z); l.color.setHex(0xffe9c4); l.distance = 5.5; l.intensity = topI * (topT > 0 && Math.random() < 0.45 ? 0.15 : 1);
}
/** 一小團灰：撞到柱子、煞車 */
function puffAt(x: number, y: number, z: number, n: number): void { for (let i = 0; i < n; i++) { const k = puffI = (puffI + 1) % PUFF; puffA[k * 3] = x + rnd(-0.25, 0.25); puffA[k * 3 + 1] = Math.max(0.05, y + rnd(-0.6, 0.7)); puffA[k * 3 + 2] = z + rnd(-0.25, 0.25); puffV[k].set(rnd(-1.1, 1.1), rnd(-0.1, 0.9), rnd(-1.1, 1.1)); puffL[k] = rnd(0.4, 1.1); } puff.visible = true; }
/** 小穎被打到，悶哼一聲；同一聲不連著用。k：音高，越低越重 */
let owN = 0; const ow = (v: number, k = 1) => { owN = (owN + 1 + Math.floor(rnd(0, 2))) % 3; au.play('ow' + owN, { v, r: k * rnd(0.96, 1.05), delay: 0.07, wet: 0.18 }); };
/** 被丟到的東西打中：比較輕，但是連續中三下也會倒 */
function hitLight(x: number, z: number): void {
  if (safe > 0 || gone) return; const dx = player.p.x - x, dz = player.p.z - z, l = Math.hypot(dx, dz) || 1; au.play('soft1', { v: 1.3, r: 0.9 }); au.play('thud', { v: 0.8, r: 1.2 }); shake = Math.max(shake, 0.45); ow(wound > 8 ? 1.3 : 0.95, wound > 8 ? 0.84 : 1.04);
  if (wound > 8) { gone = true; fear = 1; au.play('metal', { v: 0.7, r: 0.5 }); run(death); return; } wound = Math.min(12, wound + 5); safe = 0.8; player.v.set((dx / l) * 2.2, 0, (dz / l) * 2.2); au.play('breath1', { v: 0.6, delay: 0.2 });
}
let shk = 0;
function hitFrom(x: number, z: number): void {
  if (Math.hypot(x - player.p.x, z - player.p.z) < 1.7 && !sees({ x, y: 1.0, z }, { x: player.p.x, y: 1.0, z: player.p.z })) return;   // 中間隔著牆就打不到
  if (safe > 0 || gone) return; const dx = player.p.x - x, dz = player.p.z - z, l = Math.hypot(dx, dz) || 1; rumble(1, 0.8, 320); au.play('thud', { v: 1.5, r: 0.7 }); au.play('soft1', { v: 1.4, r: 0.7 }); shake = 0.8;
  const tough = fn === 3;   // 地牢怪多：短時間內挨到第五下才會倒
  if (tough ? wound > 34 : wound > (phase === 24 && chief.stage === 2 ? 6 : 0) /* 他站著推人比較輕：剛被丟中一下，不會一推就倒 */) { ow(1.3, 0.84); gone = true; fear = 1; au.play('metal', { v: 0.7, r: 0.5 }); run(death); return; } ow(1.15); wound = tough ? wound + 10 : 12; safe = tough ? 1.3 : 1.4; player.v.set((dx / l) * (tough ? 4 : 7), 0, (dz / l) * (tough ? 4 : 7)); au.play('breath1', { v: 0.8, delay: 0.3 });
}
function* ending(): Generator<number> {
  phase = 7; sig?.stop(1); goal(''); gate.shut = true; amb = 0; hunter.set('off'); hunter.rig.root.visible = false;
  const facing = () => { const f = new V(0, 0, -1).applyQuaternion(cam.quaternion), t = new V(19.9 - cam.position.x, 0, -3.2 - cam.position.z).normalize(); return f.x * t.x + f.z * t.z > 0.8; };
  yield 1.1; let w = 0; while (!facing() && w < 9) { if (w % 3 < 0.1) au.play(w < 0.1 ? 'metal' : 'groan2', { v: 0.6, r: 0.6, at: { x: 13, y: 1.4, z: -4.5 } }); w += 0.1; yield 0.1; }
  yield 0.7; say(Y, '……？', 1.7); yield 2.0;                       // 看著空空的走廊，覺得不對，停一下，人才衝出來
  for (const [v, g] of [[0.2, 0.09], [0.9, 0.14], [0.12, 0.1], [0.6, 0.08]]) { liftLv = v; yield g; } liftLv = 0.05; torchOn = true; au.play('pdown', { v: 0.6 }); au.play('spark', { v: 0.5 }).stop(0.4); yield 0.8;
  hunter.place(11.6, -4.45, Math.PI / 2); flash(0.22, 1); au.play('glass0', { v: 0.8, r: 0.6, at: { x: 11, y: 1.4, z: -4.5 } }); fear = 0.7; yield 1.15;
  // 門先慢慢關 → 他拖著腳走過來 → 突然衝刺 → 門卡住 → 手伸進來 → 關上
  const D = { x: 20, y: 1.3, z: -3.2 }; hunter.reach = hunter.run = hunter.stun = 0; hunter.top = 1.5; hunter.set('gap'); au.play('groan2', { v: 1.2, r: 0.6, at: huntAt });
  doorSec = 6; doorGoal = 0.34; const grind = au.play('slide', { v: 0.9, r: 0.42, at: D }); yield 1.25;
  liftLv = 0.3; yield 0.07; liftLv = 0.05; hunter.top = 6.2; au.play('scream', { v: 0.9, r: 0.8, at: huntAt }); au.play('groan1', { v: 1.6, r: 0.7, at: huntAt }); flash(0.14, 0.9); shake = Math.max(shake, 0.3); doorSec = 2.3;
  w = 0; let near = 5.2; while (hunter.x < 18.95 && w < 5) { if (19.0 - hunter.x < near) { near -= 2.2; flash(0.08, 0.75); shake = Math.max(shake, 0.22); } w += 0.03; yield 0.03; }
  grind.stop(0.1); doorGoal = 0.34; doorSec = 0.8; hunter.set('jam'); fear = 1; const bang = (v: number) => { doorHit = v; shake = Math.max(shake, v * 0.4); au.play('thud', { v, r: 0.75, at: D }); au.play('metal', { v: v * 0.6, r: 0.7, at: D }); };
  bang(1.5); flash(0.16, 1); au.play('groan1', { v: 1.6, r: 0.85, at: huntAt }); if (player.p.x < 21.1) player.v.x += 3.5; yield 0.45;   // 嚇得往後退一步
  for (const [v, o, g] of [[1.1, 0.46, 0.5], [0.9, 0.36, 0.45], [1.3, 0.5, 0.5]]) { doorGoal = o; bang(v); if (v > 1) flash(0.07, 0.7); yield g; }
  au.play('groan4', { v: 1.3, r: 0.7, at: huntAt }); hunter.set('gap'); yield 0.12; doorSec = 0.7; doorGoal = 0; au.play('slide', { v: 1.2, r: 1.3, at: D }); w = 0; while (doorT > 0 && w < 2) { w += 0.03; yield 0.03; }
  for (const [v, g] of [[1.5, 0.3], [1.1, 0.38], [1.2, 0.55], [0.9, 0.8]]) { doorHit = v; shake = Math.max(shake, v * 0.35); au.play('thud', { v, r: 0.75, at: { x: 20, y: 1.3, z: -3.2 } }); au.play('metal', { v: v * 0.6, r: 0.7, at: { x: 20, y: 1.3, z: -3.2 } }); yield g; }
  yield 1.3; liftLv = 0.7; au.play('rumble', { v: 0.5, r: 1.2 }); yield 2.2; hunter.set('off'); hunter.rig.root.visible = false;
  ring(); while (!answered) yield 0.1; yield 1.1; yield line('a6', A, '做得很好。', 1.5); yield line('a7', A, '你剛才，有打卡吧？', 1.4); yield line('a8', A, '那就好。', 0.8); yield line('a12', A, '九樓是會議室。主管核准，要找蘇經理簽。', 0.4); hang();
  yield* goFloor(9);
}
let dream: { crew: boolean[]; env: number; hi: number; hc: number; room: number; amb: number; key?: { stop(t?: number): void } } | null = null, days = (() => { try { return Number(localStorage.getItem('xy_real_days')) || 0; } catch { return 0; } })(), died = 0; const DESK3 = { x: 7.04, z: -1.18 };
/** 12F 打卡鐘的螢幕：時間跟手機、電梯、每一層的鐘都一樣，停在 18:00 */
const pcv = document.createElement('canvas'), pct = new THREE.CanvasTexture(pcv); pcv.width = 448; pcv.height = 240; pct.colorSpace = THREE.SRGBColorSpace; pct.anisotropy = 4; let pcs = '';
const pcm = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.126), new THREE.MeshBasicMaterial({ map: pct, color: 0xb8b8b8 })); pcm.position.set(14, 1.452, -5.2738); only12.add(pcm);
function punchScreen(): void {
  if (fx && !dream) return; const s = dream ? '09:00|打卡成功' : phase < -1 ? '17:46|上班中' : phase < 0 ? '17:58|上班中' : (phase >= 1 && !punched) || phase === 21 ? '18:00|請打卡' : punched ? '18:00|加班中' : '18:00|'; if (s === pcs) return; pcs = s;
  const g = pcv.getContext('2d')!, [t, l] = s.split('|'), F = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif'; g.fillStyle = '#06140f'; g.fillRect(0, 0, 448, 240); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#8ff0bd'; g.font = `600 108px ${F}`; g.fillText(t, 224, 98); g.fillStyle = '#4fae82'; g.font = `500 42px ${F}`; g.fillText(l, 224, 192); pct.needsUpdate = true;
}
/** 死掉以後那段：早上九點、燈亮著的 12F，坐在自己的位子上打字 */
function dreamOn(): void {
  dream = { crew: crew.map((c) => c.gone), env: scene.environmentIntensity, hi: hemi0.intensity, hc: hemi0.color.getHex(), room: roomGoal, amb }; days++; try { localStorage.setItem('xy_real_days', String(days)); } catch { /* 沒關係 */ }
  if (fx) { fx.root.visible = false; only12.visible = true; lv.root.traverse((o) => { if (o.parent === lv.root && !/^(car|doorA|doorB)$/.test(o.name)) o.visible = true; }); } PL.forEach((l) => { const h = l.userData.home as number[]; l.position.set(h[0], h[1], h[2]); l.intensity = h[3]; });
  for (const c of crew) { c.typing?.stop(); c.gone = false; c.look = c.susp = 0; c.turned = days > 2; c.rig.root.visible = true; c.rig.root.position.copy(c.pos); c.rig.root.rotation.y = c.face; if (days < 3) type(c); }
  [1, 0, 2].slice(0, clamp(days - 2, 0, 3)).forEach((k, i) => { const c = crew[k], [x, z] = [[6.15, -2.95], [7.72, -2.85], [8.45, -3.0]][i], f = Math.atan2(DESK3.x - x, DESK3.z - z); c.gone = true; c.rig.root.position.set(x, 0, z); c.rig.root.rotation.y = f; c.rig.apply(P({ torso: [0.10, 0, 0], head: [0.30, 0, 0.10 * (i - 1) || 0.07], handL: [0.05, 0.95, 0.17], handR: [-0.05, 0.94, 0.18], curl: 0.5 })); });   // 第三次開始，有人站到隔板後面看你
  gone = true; hide = null; ground = 0; bare = 0; sunV = 0; cine = null; document.body.classList.remove('bare'); document.body.classList.add('cine', 'dream'); player.p.set(DESK3.x, 0, DESK3.z); player.v.set(0, 0, 0); player.eye = 1.17; crouchTog = false; yaw = 0; pitch = -0.22; fear = wound = shake = safe = 0; flashes = []; amb = ambT = 0; roomGoal = lv.room.value = 1; torchOn = false; hum.set(0.3); phone.clock = '09:00'; phone.who = phase >= 402 ? '小創' : '阿昱'; phone.set('away'); phone.up = 0; pro.morning(days); dusk.material.map = skies[1]; dream.key = au.play('type1', { v: 0.42, loop: true, r: 0.96, wet: 0.2 });
}
function dreamOff(): void {
  if (!dream) return; const d = dream; d.key?.stop(); pro.morning(0); daylight(0); dream = null; dusk.material.map = skies[0]; dusk.visible = false; phone.clock = '18:00'; phone.who = '阿昱'; phone.set('away'); phone.up = 0; document.body.classList.remove('cine', 'dream'); roomGoal = d.room; lv.room.value = d.room; amb = d.amb; scene.environmentIntensity = d.env; hemi0.intensity = d.hi; hemi0.color.setHex(d.hc);
  for (const c of crew) { c.typing?.stop(); c.gone = true; c.turned = false; c.rig.root.visible = false; c.rig.root.position.copy(c.pos); c.rig.root.rotation.y = c.face; }   // 不是重新開始那一段的話，辦公室本來就是空的
  if (fx) { fx.root.visible = true; only12.visible = false; lv.root.traverse((o) => { if (o.parent === lv.root && !/^(car|doorA|doorB)$/.test(o.name)) o.visible = false; }); }
}
function* death(): Generator<number> {
  pend.length = 0;
  yield 1.15; $('black').style.transition = 'none'; $('black').style.opacity = '1'; au.muffle(true); hunter.set('off'); hunter.rig.root.visible = false; chief.set('off'); closeDoc(); yield 0.5; const first = !died++;
  say('', fx ? (fn === 9 ? '「還沒有結論。」' : fn === 7 ? '「資料不會離職。」' : '「歡迎回來。」') : cp ? '「再談談。」' : '「還沒下班。」', 1.5); yield first ? 1.5 : 0.7; dreamOn(); yield 0.25; au.muffle(false); $('black').style.transition = 'opacity .7s'; $('black').style.opacity = '0';
  yield first ? 1.5 : 0.7; if (first) { say('', '早上九點。你坐在自己的位子上，正在打字。', 2.4); yield 1.9; } ring(); while (!answered) yield 0.1; dream?.key?.stop(); yield 0.75; const known = phase >= 402, v = [['d1', '小穎，醒醒。'], ['d2', '你還沒下班。'], ['d4', '再試一次。你可以的。']][(died - 1) % 3]; if (known) yield line(['d5', 'd6', 'd7'][(died - 1) % 3], '小創', ['小穎。醒醒。', '你還沒下班。', '再試一次。'][(died - 1) % 3], 0.1); else yield line(v[0], A, v[1], 0.1);
  $('black').style.transition = 'none'; $('black').style.opacity = '1'; au.play('pdown', { v: 0.8 }); hum.set(0); yield 0.45; dreamOff();
  if (fx) { reload9(); return; } restore(); if (!cp) auto(); $('black').style.transition = ''; yield 0.15; $('black').style.opacity = '0'; if (cp) { yield 0.6; yield* meet(); }
}
/** 演出的時候把人固定在原地，前幾秒把視線帶過去，之後可以自己轉頭看 */
let hold: { x: number; z: number; t: number } | null = null;
let leverUp = false, flashes: { t: number; k: number }[] = []; const flash = (d: number, k: number) => { flashes.push({ t: d, k }); au.play('spark', { v: 0.5 * k, r: 1.2, offset: rnd(0, 3) }).stop(d + 0.1); };
function caught(): void { gone = true; hunter.set('grab'); shake = 0.7; fear = 1; au.play('thud', { v: 1.3, r: 0.6 }); au.play('groan1', { v: 1.4, r: 0.6 }); au.play('metal', { v: 0.7, r: 0.5 }); run(death); }
/** 9F 死掉：回到最近的自動存檔，釘子至少給 8 發 */
function reload9(): void { const d = lastAuto; if (!d || d.phase < 100) return; applySave({ ...d, mag: MAG, shell: 1, nails: Math.max(d.nails, 8), cards: cardsN(), got: [...got], time: playT, heavy: d.heavy === undefined ? undefined : Math.max(d.heavy, 4), f9: d.f9 && { ...d.f9, card: d.f9.card || fx!.extra().card } }); }
function restore(): void {
  wound = safe = 0; if (cp) { tipL = ''; slowT = 0; gone = false; player.p.set(12.0, 0, -1.0); player.v.set(0, 0, 0); yaw = Math.PI / 2; pitch = 0; fear = 0; phase = 24; gate.office = true; nails = Math.max(nails, 12); fillMag(); for (const b of boxes) if (b.from === 24) { b.on = b.n > 4; b.fall = 0; } dropT = 12; clearNails(); chief.place(2.4, -4.5, Math.PI / 2, 'prowl', bossAt); roomGoal = ROOM[bossAt]; goal('離開組長辦公室', false); torchOn = true; return; }                                   // 回到打卡鐘
  gone = false; player.p.set(punched ? 14 : 18.4, 0, -4.6); yaw = Math.PI / 2; pitch = 0; fear = 0; hunter.set('off'); hunter.rig.root.visible = false; leverUp = false; power = 'on'; doorGoal = 0; gate.shut = true; hum.set(0.5); torchOn = true;
  for (const c of crew) { c.turned = false; c.look = c.susp = 0; if (c.gone) { c.gone = false; c.rig.root.visible = true; type(c); } } /* 釘槍沒收，放回木箱上，要重新去拿 */ hasGun = false; nails = 0; fillMag(); pickGun.visible = true; hold = null; phase = punched ? 2 : 1; guide = punched; goal(punched ? '蹲著穿過座位區，找到總開關' : '在走廊的打卡鐘打卡', false); clearNails();
}
const clearNails = () => { while (shells.length) scene.remove(shells.pop()!.m); while (nailsIn.length) { const n = nailsIn.pop()!; n.parent?.remove(n); } };
const type = (c: Coworker) => { c.typing = au.play(c.s.seat % 2 ? 'type1' : 'type2', { at: { x: c.pos.x, y: 0.8, z: c.pos.z - Math.cos(c.face) * -0.35 }, v: 0.42, loop: true, r: rnd(0.86, 1.05), offset: rnd(0, 2) }); };
/** 隨機小驚嚇：平靜的時候才會發生，除錯模式不會自己發生 */
const scares = new Scares({ scene, cam, au, player, crew, type: (i) => type(crew[i]), get fn() { return fn; }, get phase() { return phase; }, get yaw() { return yaw; }, get torchOn() { return torchOn; }, get gone() { return gone; }, src: () => people.worker ?? null, dim: (k) => { fin.uniforms.dim.value = k; }, flick: (t) => { flick = Math.max(flick, t); },
  clear: (x, z) => !(fx?.near(x, 1, z) ?? false) && !(fx?.targets() ?? []).some((q) => Math.hypot(q.x - x, q.z - z) < 1.2),
  calm: () => !gone && !dream && !proOn && !doc.open && !ringing && !co && !hide && !cine && !bare && !carry && fear < 0.15 && wound <= 0 && phone.st === 'away' && player.p.x < 19.6 && !fx?.busy && (fx ? fx.hp() === null : ['off', 'down'].includes(hunter.mode)) }, !DBG || /scare/.test(location.search));

// ───────────── 存檔 ─────────────
let playT = 0, wantAuto = false, noteT = 0, pickGun: THREE.Object3D, card: THREE.Object3D;
/** 現在不能存的原因；空字串＝可以存 */
function noSave(): string {
  if (gone) return '現在不能存檔。'; if (ringing || (phone.st !== 'away' && phone.st !== 'end')) return '講電話的時候不能存檔。';
  if (!['off', 'down', 'fall'].includes(hunter.mode) || phase === 24 || phase === 3 || phase === 4 || crew.some((c) => !c.gone && !c.turned && c.susp > 0.3)) return '危險的時候不能存檔。會從最近的自動存檔重來。';
  if (fx) return fx.noSave() || (co !== null ? '等這段演完才能存檔。' : '');
  return (phase === 1 && !punched) || (phase === 2 && gate.office === false) || (phase === 20 && liftAsk) || [21, 22, 23, 26].includes(phase) || (phase === 25 && chief.mode === 'out' && co === null) ? '' : '等這段演完才能存檔。';
}
const PLACE: Record<number, string> = { 601: 'B2 舊廠房', 602: 'B2 母鐘', 603: 'B2 母鐘醒了', 604: 'B2 最後一張卡', 1: '12F 電梯廳', 2: '12F 加班的人', 20: '12F 電梯不動了', 21: '12F 還缺一個簽名', 22: '12F 空的辦公室', 23: '12F 組長辦公室', 24: '12F 桓組長', 25: '12F 請他簽名', 26: '12F 工作交接完成', 101: '9F 玻璃走廊', 102: '9F 拿到消防斧', 103: '9F 走不出去的會議室', 104: '9F 蘇經理', 105: '9F 請他簽名', 106: '9F 主管核准完成', 201: '7F 停電', 202: '7F 檔案室', 203: '7F 機房', 204: '7F 阿昱', 205: '7F 撐到來電', 206: '7F 設備歸還完成', 301: '4F 人資部', 302: '4F 它在告訴他', 303: '4F 手機留在那裡', 304: '4F 蓋完章了', 401: '2F 執行長室', 402: '2F 螢幕一面一面暗掉', 403: '2F 他站起來了', 404: '2F 全黑', 405: '2F 現在幾點了', 406: '2F 最終核准完成', 501: '1F 大廳', 502: 'B1 設備層', 503: '1F 天亮了' };
const thumb = (fresh = false) => { try { if (!fresh) { renderer.shadowMap.needsUpdate = true; comp.render(0.001); } const c = document.createElement('canvas'); c.width = 224; c.height = 126; const s = cv as HTMLCanvasElement, w = Math.min(s.width, (s.height * 16) / 9), h = (w * 9) / 16; c.getContext('2d')!.drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, 224, 126); return c.toDataURL('image/jpeg', 0.7); } catch { return ''; } };
const snap = (fresh = false): Save => { const p = player.p, boss = phase === 24, b9 = fx?.spot() ?? null; return { v: 1, phase, x: boss ? 12 : b9 ? b9[0] : p.x, z: boss ? -1 : b9 ? b9[1] : p.z, yaw: boss ? Math.PI / 2 : b9 ? b9[2] : yaw, pitch: boss ? 0 : pitch, crouch: crouchTog, torch: torchOn, gun: hasGun, nails, boxes: boxes.map((b) => b.on), cards: cardsN(), f9: fx ? fx.extra() : undefined, heavy: heavy ?? undefined, chief: phase >= 25 && phase < 100 ? [chief.x, chief.z, chief.face] : undefined, stage: boss ? bossAt : undefined, mag, shell, got: [...got], place: PLACE[phase] ?? '12F', at: Date.now(), time: playT, img: thumb(fresh) }; };
/** 記一下，等這一格畫完再存 */
const auto = () => { wantAuto = true; };
/** 每 90 秒，安全的時候再存一次。只給讀檔用，死掉還是回到走到重要地方的那筆 */
const EACH = 90; let autoT = 0, autoP = '';
function tickAuto(dt: number): void {
  if (TRY || paused || proOn || dream || (autoT += dt) < EACH || co || carry || cine || hide || doc.open || fear > 0.15 || wound > 0 || noSave()) return; const k = `${phase} ${player.p.x.toFixed(0)} ${player.p.z.toFixed(0)}`; if (k === autoP) return;
  autoT = 0; autoP = k; const s = snap(true); s.tick = true; note(saveAuto(s));
}
const note = (ok: boolean) => { savedAt = ok && !TRY ? Date.now() : savedAt; $('note').innerHTML = TRY ? '<i></i>已記住進度（測試版不存檔）' : ok ? '<i></i>已自動存檔' : '自動存檔失敗'; $('note').style.opacity = '1'; noteT = 2.6; }; let savedAt = 0;
function applySave(d: Save): void { scares.reset();
  dreamOff();  pro.reset(false); proOn = false; torchLock = false; got = new Set(d.got ?? []); cardU = union(); cardB = d.cards; grip = null; lie = false; mine = false; mineK = 0; dash = false; dashK = 0; co = null; wait = 0; gone = false; hide = null; hold = null; cine = null; ground = 0; sunV = 0; bare = 0; document.body.classList.remove('bare'); document.body.classList.remove('cine'); $('black').style.background = '#000'; doc.onClose = null; closeDoc(); ringing = false; answered = false; ringer?.stop(); talk?.stop(); hush(); phone.set('away'); phone.up = 0; mail = false; subT = 0; $('sub').style.opacity = '0'; bigT = 0; $('big').style.opacity = '0'; flashes = []; shake = recoil = wound = safe = fear = ads = flick = 0; guide = dry = wantAuto = false; missed = 0; bossAt = d.stage ?? 1; slowT = 0; tipL = ''; hit.clear(); au.muffle(false); sig?.stop(); sig = null;
  hunter.set('off'); hunter.rig.root.visible = false; chief.set('off'); clearNails();
  const up = d.phase >= 100; setFloor(floorOf(d.phase)); heavy = d.heavy ?? null; wep = 0;
  rl = 0; mag = Math.min(MAG, d.mag ?? MAG, d.nails); shell = Math.min(1, d.shell ?? 1, d.heavy ?? 0); if (up) {
    phase = d.phase; punched = true; hasGun = d.gun; nails = d.nails; drawT = 1; cp = 0; amb = ambT = 0; carLight = 0; liftLv = 1; lower = 0; lv.room.value = 1; power = 'off'; hum.set(phase > 600 ? 0.12 : phase > 500 ? (phase === 501 ? 0.14 : 0) : phase > 400 ? (phase === 404 || phase === 405 ? 0.04 : 0.42) : phase > 300 ? 0.22 : phase > 200 ? (phase === 206 ? 0.5 : 0.05) : 0.35); for (const c of crew) { c.typing?.stop(); c.gone = true; } const inCar = (phase === 101 || phase === 201 || phase === 301 || phase === 401 || phase === 501) && d.x > 19.2; doorT = doorGoal = inCar ? 1 : 0; gate.shut = !inCar;
    player.p.set(d.x, 0, d.z); player.v.set(0, 0, 0); player.noise = 0; yaw = d.yaw; pitch = d.pitch; crouchTog = d.crouch; player.eye = crouchTog ? 0.98 : 1.58; torchOn = d.torch; playT = d.time; lastAuto = d;
    goal(({ 101: '穿過走廊，找蘇經理簽名', 102: '回走廊，劈開盡頭的門', 103: '找到蘇經理', 104: '', 105: '把離職單拿給蘇經理簽', 106: '側門開了，回到電梯', 201: '走右邊那扇門', 202: '只剩檔案室那條路', 203: '穿過機房', 204: '把離職單拿給阿昱', 205: '', 206: '回到電梯', 301: '找到人資長室，蓋章', 302: '把手機留在別的房間', 303: '趁他離開，去人資長室蓋章', 304: '', 401: '找執行長簽名', 402: '', 403: '', 404: '', 405: '把離職單拿給執行長', 406: '回到電梯', 501: '離開公司', 502: '下去 B1', 503: '上樓，離開公司', 601: '', 602: '把自己的卡，打在母鐘上', 603: '打斷觸手上發光的接頭', 604: '' } as Record<number, string>)[phase], false); fx!.set(phase, d.f9); if (rapid !== null) { wep = 2; magC = Math.min(MAGC, rapid); drawT = 1; } $('black').style.transition = 'none'; $('black').style.opacity = '0'; setTimeout(() => ($('black').style.transition = ''), 50); return;
  }
  lastAuto = d; phase = d.phase; const after = phase >= 20, empty = phase >= 22; punched = phase >= 2; hasGun = d.gun; nails = d.nails; drawT = 1; pickGun.visible = !hasGun; card.visible = d.got ? !d.got.includes(12) : !d.cards; boxes.forEach((b, i) => (b.on = d.boxes[i] ?? b.n > 4, b.fall = 0));
  liftAsk = phase === 20; solved = phase >= 23; hasForm = phase === 26; leverUp = after; power = after ? 'off' : 'on'; cp = phase >= 24 ? 1 : 0; amb = ambT = phase >= 24 ? 1 : 0; roomGoal = lv.room.value = phase >= 24 ? 0.05 : 1; carLight = 0; liftLv = 1; lower = 0; hum.set(phase >= 24 ? 0.03 : empty ? 0.25 : 0.5);
  const inCar = phase === 1 && d.x > 19.2; liftGone = !inCar; doorT = doorGoal = inCar ? 1 : 0; gate.shut = !inCar; gate.office = phase === 1 || phase === 20 || phase === 21 || phase === 24; officeT = gate.office ? 0 : 1; gate.chief = phase < 23; cdT = gate.chief ? 0 : 1;
  for (const c of crew) { c.typing?.stop(); c.look = c.susp = 0; c.turned = after; c.gone = empty || (after && c.s.seat === 11); c.rig.root.visible = !c.gone; if (!after) type(c); }
  player.p.set(d.x, 0, d.z); if (phase === 24 && d.x > 10.75 && d.z < -3) player.p.set(12.0, 0, -1.0); /* 舊存檔可能停在門外 */ player.v.set(0, 0, 0); player.noise = 0; yaw = d.yaw; pitch = d.pitch; crouchTog = d.crouch; player.eye = crouchTog ? 0.98 : 1.58; torchOn = d.torch; playT = d.time;
  goal(({ 1: '在走廊的打卡鐘打卡', 2: hasGun ? '推上總開關' : '蹲著穿過座位區，找到總開關', 20: '按電梯', 21: '再打一次卡，回辦公室', 22: '去組長辦公室簽名', 23: '找桓組長簽名', 24: '離開組長辦公室', 25: '把離職單拿給桓組長簽', 26: '回到電梯' } as Record<number, string>)[phase], false);
  if (phase === 2 && !hasGun) guide = !crouchTog; if (phase === 24) { nails = Math.max(nails, 12); chief.place(2.4, -4.5, Math.PI / 2, 'prowl', bossAt); roomGoal = lv.room.value = ROOM[bossAt]; run(meet); }
  if (phase >= 25 && d.chief) { chief.place(...d.chief, phase === 25 ? 'out' : 'done'); if (phase === 26) signature(); }
  $('black').style.transition = 'none'; $('black').style.opacity = '0'; setTimeout(() => ($('black').style.transition = ''), 50);
}
let sig: { stop(t?: number): void } | null = null; const signature = () => { sig = au.play('type2', { at: stickTo(chief, 0.8), v: 0.5, loop: true, r: 0.8 }); };

/** 看得到的命中：布料揚起的灰、釘子留在身上、一瞬間的停頓 */
let stopT = 0; const PUFF = 70, puffA = new Float32Array(PUFF * 3), puffV: THREE.Vector3[] = [], puffL = new Float32Array(PUFF); let puffI = 0;
const puff = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.55)'); q.addColorStop(0.5, 'rgba(255,255,255,.18)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(puffA, 3)); for (let i = 0; i < PUFF; i++) { puffV.push(new V()); puffA[i * 3 + 1] = -50; } const m = new THREE.Points(G, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.075, transparent: true, depthWrite: false, color: 0x8d857a, opacity: 0.5 })); m.frustumCulled = false; m.visible = false; m.renderOrder = 6; scene.add(m); return m; })();
onHit.f = (r, at, d, part, wide) => {
  stopT = Math.max(stopT, wide ? 0.07 : part === 'head' ? 0.05 : 0.025); const R = part === 'head' ? 0.09 : part === 'body' ? 0.125 : 0.075, face = at.clone().addScaledVector(d, -R);
  for (let i = 0; i < (wide ? 22 : 9); i++) { const k = puffI = (puffI + 1) % PUFF; puffA[k * 3] = face.x + rnd(-0.05, 0.05); puffA[k * 3 + 1] = face.y + rnd(-0.05, 0.05); puffA[k * 3 + 2] = face.z + rnd(-0.05, 0.05); puffV[k].set(-d.x * rnd(0.2, 1.1) + rnd(-0.6, 0.6), rnd(-0.1, 0.8), -d.z * rnd(0.2, 1.1) + rnd(-0.6, 0.6)); puffL[k] = rnd(0.35, 0.8); } puff.visible = true;
  const bn = part === 'head' ? 'Head' : part === 'body' ? (at.y > r.bone('Spine2').getWorldPosition(new V()).y - 0.06 ? 'Spine2' : 'Spine') : 'Hips', b = r.bone(bn); for (let i = 0; i < (wide ? 4 : 1); i++) { const n = new THREE.Mesh(nailGeo, nailMat), off = wide ? new V(rnd(-0.09, 0.09), rnd(-0.12, 0.12), rnd(-0.09, 0.09)) : new V(); n.position.copy(face).add(off).addScaledVector(d, 0.006); n.lookAt(n.position.clone().add(d)); scene.add(n); b.attach(n); r.pins.push(n); while (r.pins.length > 10) r.pins.shift()!.removeFromParent(); }
};
/** 掉在地上的東西：打空的火藥彈、空的釘排 */
interface Shell { m: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; n: number; r: number; snd: string } const shells: Shell[] = [];
function eject(kind: 0 | 1): void {
  const g = new THREE.Group(); if (kind) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.046, 14), new THREE.MeshStandardMaterial({ color: 0x9c2018, roughness: 0.5 })), b = new THREE.Mesh(new THREE.CylinderGeometry(0.0122, 0.0122, 0.016, 14), new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.9, roughness: 0.3 })); b.position.y = -0.028; g.add(a, b); } else { g.add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.125, 0.007), new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.7, roughness: 0.4 }))); }
  const R = new V(1, 0, 0).applyQuaternion(cam.quaternion), p = gun.getWorldPosition(new V()); g.position.copy(p).addScaledVector(R, kind ? 0.05 : -0.01).add(new V(0, kind ? 0.03 : -0.04, 0)); g.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); scene.add(g); shells.push({ m: g, v: player.v.clone().multiplyScalar(0.7).addScaledVector(R, kind ? rnd(0.9, 1.5) : -0.2).add(new V(0, kind ? rnd(1.2, 1.8) : -0.3, 0)), w: new V(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14)), n: 0, r: kind ? 0.012 : 0.006, snd: kind ? 'metal' : 'latch' }); if (shells.length > 16) scene.remove(shells.shift()!.m);
}
function tickHits(dt: number): void {
  if (puff.visible) { let a = 0; for (let i = 0; i < PUFF; i++) { if (puffL[i] <= 0) continue; puffL[i] -= dt; if (puffL[i] <= 0) { puffA[i * 3 + 1] = -50; continue; } a++; const v = puffV[i]; v.multiplyScalar(Math.exp(-dt * 5)); v.y -= dt * 0.25; puffA[i * 3] += v.x * dt; puffA[i * 3 + 1] += v.y * dt; puffA[i * 3 + 2] += v.z * dt; } puff.geometry.attributes.position.needsUpdate = true; (puff.material as THREE.PointsMaterial).color.setScalar(torchOn ? 0.34 : 0.05 + lv.room.value * 0.03); if (!a) puff.visible = false; }
  for (const s of shells) { if (s.n > 4) continue; s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt; push(s.m.position as { x: number; z: number }, 0.03); if (s.m.position.y < ground + s.r && s.v.y < 0) { s.m.position.y = ground + s.r; if (++s.n < 4) au.play(s.snd, { at: { x: s.m.position.x, y: 0.05, z: s.m.position.z }, v: 0.30 / s.n, r: s.snd === 'metal' ? 2.6 + rnd(0, 0.4) : 2.3 }); s.v.y *= -0.38; s.v.x *= 0.55; s.v.z *= 0.55; s.w.multiplyScalar(0.5); if (Math.abs(s.v.y) < 0.25) { s.n = 9; s.m.rotation.x = Math.PI / 2; s.m.rotation.y = 0; } } }   // 停下來就平躺
}
/** 裝彈：釘槍一個彈夾 6 發；火藥擊釘器一次只能裝一發 */
const MAG = 6, MAGC = 40; let mag = MAG, shell = 1, rl = 0, rlD = 1, rlK: 0 | 1 | 2 = 0, rlS = 0, rlTip = false; let strip: THREE.Group, slug: THREE.Mesh; const pins: THREE.Mesh[] = [];
const phoneBusy = () => phone.up > 0.3 || phone.st === 'talk' || phone.st === 'ear';
const fillMag = () => { mag = Math.min(MAG, nails); shell = Math.min(1, heavy ?? 0); rl = 0; };
function reload(): void {
  if (rl > 0 || !hasGun || gone || hide || cine || bare || dream || phoneBusy() || drawT < 0.9 || cool > 0.25 || fx?.busy) return;
  if (wep === 2 ? magC >= MAGC || magC >= (rapid ?? 0) : wep ? shell > 0 || !(heavy ?? 0) : mag >= MAG || mag >= nails) return; rlK = wep; rlD = rl = wep === 2 ? 1.7 : wep ? 1.35 : 1.45; rlS = 0;
}
function tickMag(dt: number): void {
  mag = Math.min(mag, nails); shell = Math.min(shell, heavy ?? 0); magC = Math.min(magC, rapid ?? 0); if (rl > 0 && (wep !== rlK || gone || hide || bare || phoneBusy() || !hasGun)) rl = 0;   // 被打斷就要重裝
  if (rl > 0) { rl -= dt; const u = 1 - rl / rlD, S: [number, string, number, number][] = rlK === 2 ? [[0.05, 'latch', 0.7, 0.9], [0.25, 'metal', 0.45, 1.2], [0.62, 'lock', 0.7, 1.2], [0.84, 'latch', 0.8, 0.7]] : rlK ? [[0.02, 'drawer', 0.7, 1.5], [0.52, 'metal', 0.35, 1.9], [0.78, 'latch', 0.8, 0.75]] : [[0.06, 'latch', 0.6, 1.5], [0.22, 'cloth', 0.25, 1.4], [0.60, 'latch', 0.75, 1.1], [0.82, 'metal', 0.30, 2.2]];
    while (rlS < S.length && u >= S[rlS][0]) { if (rlK !== 2 && (rlK ? rlS === 0 : rlS === 1 && mag <= 0)) eject(rlK); const [, n, v, k] = S[rlS++]; au.play(n, { v, r: k }); } if (rl <= 0) { rl = 0; if (rlK === 2) magC = Math.min(MAGC, rapid ?? 0); else if (rlK) shell = Math.min(1, heavy ?? 0); else { mag = Math.min(MAG, nails); rlTip = true; } } }
  else if ((wep === 2 ? magC : wep ? shell : mag) <= 0) reload();   // 打空了自己會裝
}
/** 裝彈時的手和槍：槍斜過來，左手從下面把釘排（或火藥彈）送進去 */
let drumY = 0, wsN = '', wsW = -1;
/** 右上角：武器的側面剪影，下面是這把的子彈 */
function wsel(n: string): void {
  const e = $('wsel'), own3 = [0, 1, 2].filter(own).join(''), lo = rl <= 0 && (wep === 2 ? magC < 10 : wep ? shell < 1 : mag < 2), k = rl > 0 ? '裝彈中' : n, more = wep === 2 ? (rapid ?? 0) > magC : wep ? (heavy ?? 0) > shell : nails > mag, id = k + own3 + wep + lo + inp.dev; if (id === wsN) return; wsN = id; e.querySelector('b')!.innerHTML = k; e.querySelector('em')!.innerHTML = lo && more ? kt('{reload}') : ''; e.classList.toggle('lo', lo); e.querySelectorAll('s').forEach((s, i) => { s.className = (own(i) && own3.length > 1 ? 'own' : '') + (i === wep ? ' now' : ''); });
  if (wsW !== wep) { const up = (wep - wsW + 3) % 3 === 1; e.classList.remove('up', 'dw'); e.dataset.w = String(wep); void e.offsetWidth; if (wsW >= 0) e.classList.add(up ? 'up' : 'dw'); wsW = wep; }
}
function poseMag(): void {
  const u = rl > 0 ? 1 - rl / rlD : 0, S = (a: number, b: number) => smooth(clamp((u - a) / (b - a), 0, 1)), e = rl > 0 ? S(0, 0.18) * (1 - S(0.82, 1)) : 0, w = rl > 0 ? S(0.12, 0.34) * (1 - S(0.62, 0.86)) : 0, up = S(0.36, 0.60);
  gun.position.x -= e * 0.045; gun.position.y += e * 0.085; gun.position.z -= e * 0.03; gun.rotation.z += e * 0.55; gun.rotation.x -= e * 0.10; tor.position.x += w * 0.150; tor.position.y -= w * (0.075 - up * 0.065); tor.position.z -= w * 0.02; tor.rotation.y -= w * 0.75; tor.rotation.x -= w * 0.35;
  if (rl > 0 && rlK === 0) { const out = clamp((u - 0.06) / 0.2, 0, 1); strip.visible = u < 0.26 || u > 0.36; strip.position.y = u < 0.3 ? -0.30 * out * out : -0.17 * (1 - up); } else { strip.visible = true; strip.position.y = 0; }
  const n = rl > 0 && rlK === 0 && u > 0.3 ? Math.min(MAG, nails) : mag; pins.forEach((q, i) => (q.visible = i < n)); slug.visible = rl > 0 && rlK === 1 && u > 0.2 && u < 0.66; slug.position.set(0, -0.20 + up * 0.17, 0.10 + up * 0.03); { const k = rl > 0 && rlK === 2 ? (u < 0.25 ? S(0.05, 0.25) : 1 - S(0.36, 0.62)) : 0; drumC.position.y = drumY - k * 0.26; drumC.rotation.x = -(MAGC - magC) * 0.157; }
}
const stick = (at: THREE.Vector3, d: THREE.Vector3, snd: boolean) => { const n = new THREE.Mesh(nailGeo, nailMat); n.position.copy(at).addScaledVector(d, -0.012); n.lookAt(at.clone().add(d)); scene.add(n); nailsIn.push(n); if (nailsIn.length > 48) scene.remove(nailsIn.shift()!); if (snd) au.play('hit', { at: { x: at.x, y: at.y, z: at.z }, v: 0.8, r: rnd(1, 1.3) }); };
function shoot(): void {
  if (phoneBusy()) return;   // 右手拿著手機，不能開槍
  if (hide || cine || bare || cool > 0 || !hasGun || drawT < 0.9 || phase === 7 || phase === 107 || phase === 207 || phase === 305 || phase === 407 || fx?.busy) return; const big = wep === 1; if (rl > 0) return;
  if (wep === 2) {   // 連發：按住就一直打
    if ((rapid ?? 0) <= 0) { cool = 0.35; au.play('latch', { v: 0.6, r: 1.4 }); return; } if (magC <= 0) { reload(); return; } cool = 0.105; rapid!--; magC--; rumble(0.4, 0.55, 80, true); recoil = Math.min(0.75, recoil + 0.42); player.noise = 10; shake = Math.max(shake, 0.10); au.play('mg' + (burst++ % 4), { v: 0.42, r: rnd(0.97, 1.04), wet: 0.28 }); spark.rotation.z = rnd(0, 6.28); spark.scale.setScalar(rnd(0.8, 1.15) * (1 + ads * 0.3)); sparkT = 0.045;
    const o = cam.position.clone(), sp = 0.022 * (1 - ads * 0.6), d = new V(rnd(-1, 1) * sp, rnd(-1, 1) * sp, -1).normalize().applyQuaternion(cam.quaternion), w = trace(o, d, 40); if (fx?.shot(o, d, w ? w.distance : 40, 0.6)) return; if (w) stick(w.point, d, Math.random() < 0.5); return;
  } if ((big ? heavy ?? 0 : nails) > 0 && (big ? shell : mag) <= 0) { au.play('latch', { v: 0.5, r: 1.6 }); reload(); return; } cool = big ? 0.55 : 0.42; if ((big ? heavy ?? 0 : nails) <= 0) { cool = 0.42; au.play('latch', { v: 0.6, r: 1.4 }); if (!dry) { dry = true; line('y7', Y, '沒有釘子了。'); } return; } dry = false; chief.foe.shots++; if (big) { heavy!--; shell = 0; } else { nails--; mag--; } recoil = big ? 2.4 : 1; player.noise = 10; shake = Math.max(shake, big ? 0.4 : 0.12); if (big) { au.play('boom', { v: 1.1, r: 1.15 }); }
  rumble(big ? 1 : 0.35, big ? 0.9 : 0.6, big ? 260 : 110, true); au.play('shot', { v: 0.55, r: 1.5 }).stop(0.35); au.play('thud', { v: 0.8, r: 1.5 }); au.play('latch', { v: 0.7, delay: 0.06 }); muzzle.intensity = big ? 30 : 9;
  const o = cam.position.clone(), d = new V(0, 0, -1).applyQuaternion(cam.quaternion); d.x += rnd(-1, 1) * 0.012 * (1 - ads); d.y += rnd(-1, 1) * 0.012 * (1 - ads); d.normalize();
  const w = trace(o, d, 20), wd = w ? w.distance : 20;
  if (big) for (let i = 0; i < 9; i++) { const a = i * 2.4 + rnd(0, 0.6), k = Math.sqrt((i + 0.5) / 9) * 0.10, e = new V(Math.cos(a) * k, Math.sin(a) * k, -1).normalize().applyQuaternion(cam.quaternion), g = trace(o, e, 14); if (g) stick(g.point, e, i % 3 === 0); }   // 散開的釘子
  if (fx) { if (fx.shot(o, d, wd, big ? 4 : 1)) return; } else if (chief.fighting) {
    const b = aim(o, d, wd, false).body(chief.rig); if (b.k) { const ok = chief.hurt(b.k); if (ok) b.hit(); if (!ok && chief.stage === 1 && chief.mode !== 'rise' && ++missed === 2) say('', '他沒有停下來。讓他自己撞上柱子。', 3.5); return; }
    if (chief.stage === 3) au.play('dric', { v: 0.7, r: rnd(0.92, 1.1), at: w ? w.point : undefined, wet: 0.3 });   /* 決鬥時打偏：子彈彈開 */
  }
  if (hunter.mode !== 'off' && hunter.mode !== 'down' && hunter.mode !== 'fall') {
    const b = aim(o, d, wd, false).body(hunter.rig); if (b.k) { b.hit(); hunter.hurt(b.k); return; }
  }
  if (w && !big) stick(w.point, d, true);
}

const lampM: THREE.MeshStandardMaterial[] = []; let lampI = 1;
{ // 電梯門和車廂之間的門檻內側（蓋住牆體的縫）
  const m = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.1 }); for (const [y, h, z, d] of [[1.12, 2.3, -2.60, 0.1], [1.12, 2.3, -3.80, 0.1], [2.185, 0.12, -3.2, 1.33]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.115, h, d), m); b.position.set(20.11, y, z); b.castShadow = true; scene.add(b); }
}
// 辦公室的玻璃門禁：打卡才會開
const office = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 640; const g = c.getContext('2d')!; g.fillStyle = 'rgba(190,205,210,.10)'; g.fillRect(0, 0, 256, 640); g.fillStyle = 'rgba(205,216,220,.42)'; g.fillRect(0, 250, 256, 26); g.fillRect(0, 284, 256, 78); g.fillRect(0, 370, 256, 26); g.fillStyle = 'rgba(40,52,58,.85)'; g.textAlign = 'center'; g.font = '600 34px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; g.fillText('創造AI', 128, 318); g.font = '18px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; g.fillText('打卡後始得入內', 128, 348);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const gm = new THREE.MeshStandardMaterial({ map: tx, transparent: true, roughness: 0.38, side: THREE.DoubleSide, depthWrite: false }), fm = new THREE.MeshStandardMaterial({ color: 0x3a3d40, metalness: 0.6, roughness: 0.4 });
  const mk = (z: number, back: boolean) => { const o = new THREE.Group(); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 2.26), gm); p.rotation.y = Math.PI / 2; p.position.y = 1.16; o.add(p); for (const [w, h, y, x] of [[0.9, 0.05, 0.03, 0], [0.9, 0.05, 2.31, 0], [0.04, 2.33, 1.17, -0.43], [0.04, 2.33, 1.17, 0.43]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.035, h, w), fm); f.position.set(0, y, x); f.castShadow = true; o.add(f); } const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 10), fm); bar.position.set(0.04, 1.05, back ? 0.36 : -0.36); o.add(bar); o.position.set(11.06, 0, z); only12.add(o); return o; };
  const led = new THREE.MeshBasicMaterial({ color: 0x800804 }), l = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 0.16), led); l.position.set(11.135, 2.42, -4.5); only12.add(l); return { a: mk(-4.05, false), b: mk(-4.95, true), led };
})();

// ───────────── 互動提示：漂浮的綠色倒三角 ─────────────
const mkG = new THREE.ConeGeometry(0.075, 0.13, 3).rotateX(Math.PI), marks = [0, 1, 2, 3, 4].map(() => { const m = new THREE.Mesh(mkG, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.34, 0.10), transparent: true, fog: false })); m.visible = false; m.renderOrder = 5; scene.add(m); return m; });
/** 現在該去的地方（最多三個） */
function targets(): THREE.Vector3[] {
  const nt = noteM.visible && !noteR.has(fn) && noteM.position.distanceTo(cam.position) < 7 ? [noteM.position.clone().add(new V(-0.05, 0.28, 0))] : []; if (nt.length) return [...targets0(), ...nt]; return targets0();
}
const way = new Lead();
function targets0(): THREE.Vector3[] {
  if (phase < 0) return pro.targets();
  if (gone || !playing) return []; if (fx) return fx.targets().slice(0, 5); const o: THREE.Vector3[] = [];
  if (phase === 1 && !punched) o.push(new V(14, 1.72, -5.24)); if (phase === 2) { if (!hasGun) o.push(new V(0.55, 0.86, -8.32)); o.push(new V(0.2, 1.95, -6.55)); } if (phase === 6 || phase === 26) o.push(way.pick('26', cam.position, T, [new V(11.06, 1.95, -4.5), new V(19.75, 2.02, -3.2)])); if (phase === 20 && liftAsk) o.push(new V(19.75, 2.02, -3.2)); if (phase === 21) o.push(new V(14, 1.72, -5.24)); if (phase === 22) o.push(new V(10.9, 1.95, -1.62), new V(10.9, 2.02, -2.35)); if (phase === 23) o.push(new V(13.28, 1.05, -1.78)); if (phase === 25 && chief.mode === 'out') o.push(new V(chief.x, 1.62, chief.z));
  for (const b of boxes) if (b.on && phase >= b.from && phase < 26 && (nails < 9 || b.from === 23)) o.push(ammo(b.m.position)); return o;
}
/** 紙卡上面的黃色標記：10 公尺內、中間沒有牆擋住才看得到 */
const cardMk = cardMark(mkG), CARDP: Record<number, [number, number, number]> = { 12: [7.95, 0.30, -8.7], 9: [7.35, 1.02, -1.98], 7: [6.66, 1.02, -0.90], 4: [12.87, 1.32, -16.36], 2: [2.24, 1.06, -5.25] }; scene.add(cardMk);
function cardSpot(): THREE.Vector3 | null {
  const c = CARDP[fn]; if (!c || gone || dream || !playing || cine || hide) return null; if (!fx) { if (!card?.visible || phase < 1 || phase === 24) return null; }
  else { const e = fx.extra(); if (e.card || fx.hp() !== null || (fn === 9 && !e.axe) || (fn === 4 && (phase < 302 || phase > 304)) || (fn === 2 && phase < 405)) return null; }
  const v = new V(...c); return v.distanceTo(cam.position) < 10 && sees(cam.position, v) ? v : null;
}
function updateMarks(): void {
  cardMat().emissiveIntensity = 0.06 + 0.05 * Math.sin(T * 2.6); const cs = cardSpot(); cardMk.visible = !!cs; if (cs) { const d = cs.distanceTo(cam.position), k = clamp(d / 5, 0.7, 1.8); cardMk.position.set(cs.x, cs.y + 0.05 * k + Math.sin(T * 2.4) * 0.024 * k, cs.z); cardMk.scale.setScalar(k); cardMk.rotation.y = -T * 1.5; (cardMk.material as THREE.MeshBasicMaterial).opacity = clamp((d - 0.4) / 0.5, 0, 0.92); }
  const ts = targets(); marks.forEach((m, i) => { const t = ts[i]; m.visible = !!t; if (!t) return; const d = t.distanceTo(cam.position), k = clamp(d / 4.5, 0.8, 2.6); m.position.set(t.x, t.y + 0.05 * k + Math.sin(T * 2.4 + i) * 0.028 * k, t.z); m.scale.setScalar(k); m.rotation.y = T * 1.5; if ('ammo' in t) (m.material as THREE.MeshBasicMaterial).color.setRGB(0.66, 0.09, 0.008); else (m.material as THREE.MeshBasicMaterial).color.setRGB(0.02, 0.34, 0.10); const th = 'thru' in t; (m.material as THREE.MeshBasicMaterial).depthTest = !th; (m.material as THREE.MeshBasicMaterial).opacity = clamp((d - 0.45) / 0.5, 0, th ? 0.5 : 0.92); }); }

// ───────────── 每一格 ─────────────
/** 在第幾張桌子底下（-1＝沒有）、正要鑽進去 */
let useK = '', useGap = 9, useOld = 9;
let tabU = -1, dip = false;
/** 9F 桌子底下的手電筒：桌子不算擋到光（不然會以為貼著牆，暗到看不見）；桌底很窄，光圈放大一點，兩邊的桌布和地上也看得到 */
let tabK = 0;
function tableLamp(f: THREE.Vector3): number { const h = Math.hypot(f.x, f.z) || 1, c = Math.min(cloth(tabU, player.p.x, player.p.z, f.x / h, f.z / h), 3.6); return 5 * c ** 1.2; }
function tableGlow(dt: number): void { const want = tabU >= 0 ? 1 : 0; if (tabK === want) return; tabK = Math.abs(tabK - want) < 0.01 ? want : lerp(tabK, want, 1 - Math.exp(-dt * 7)); torch.angle = lerp(0.50, 0.9, tabK); }
let last = performance.now(), T = 0, fps = 60, qT = 0, heart = 0;
/** 上次沒集滿的樓層：電梯按鈕上面貼一張紙條 */
const noteM = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8cf62, roughness: 0.9, side: THREE.DoubleSide, emissive: 0xe8cf62, emissiveIntensity: 0.06 })), noteR = new Set<number>(); noteM.position.set(19.93, 1.46, -4.5); noteM.rotation.x = 0.05; noteM.visible = false; scene.add(noteM); scene.add(carAd.m);
const noteU: Use[] = [{ id: 'note', at: noteM.position, r: 1.9, label: () => (noteM.visible && phase > 0 ? '看紙條' : null), go: () => { const first = !noteR.size && !lost.size && (fn === 12 || fn === 9); noteR.add(fn); au.play('paper', { v: 0.6, r: 1.2 }); show(NOTE(fn, lost.has(fn)), 'note', () => { if (first) spied = 1.2; }); } }];
/** 第一次看完紙條，電話裡的「阿昱」問你在看什麼：它看不到紙上寫的字 */
let spied = 0; function* spy(): Generator<number> { ring(); while (!answered) yield 0.1; yield 0.8; yield line('a32', A, '你剛剛在看什麼？', 1.7); yield line('a33', A, '……沒事。快走。', 0.6); hang(); }
const lost = ((): Set<number> => { try { const m = localStorage.getItem('xy_real_miss'), e = JSON.parse(localStorage.getItem('xy_real_end') ?? '[]') as string[]; return new Set(m ? (JSON.parse(m) as number[]) : e.length && !e.includes('C') ? [12, 9, 7, 4, 2] : []); } catch { return new Set(); } })();
let dayOn = false, offM: THREE.MeshStandardMaterial[] = [];
/** 燈亮著的 12F ↔ 停電後的 12F */
function daylight(dt: number): void {
  if (carAd.mode !== 'ad' && carAd.mode !== 'stop') carAd.set(phase >= 402 && fn !== 3 && phase !== 503 ? 'watch' : 'off'); if (carAd.mode === 'stop' && phase > 0) { carAd.out = true; if (carAd.t > 30) carAd.set('off'); } if (carAd.mode === 'ad' && phase !== 0) carAd.set('off'); carAd.tick(dt, cam.position);
  pro.tick(dt); noteM.visible = !cine && phase > 0 && fn !== 1 && fn !== 3 && !got.has(fn) && !ever.has(fn); if (spied > 0 && !co && !gone && !doc.open && !ringing && !fx?.busy && phone.st === 'away' && fear < 0.15 && (spied -= dt) <= 0) run(spy); const d = pro.day; if ((fx && !dream) || (d === 0 && !dayOn)) return; dayOn = d > 0; lv.day.value = d; hemi0.intensity = 0.045 + d * 0.34; hemi0.color.setHex(d > 0.3 ? 0xe8ecf0 : 0x5d7488); scene.environmentIntensity = 0.55 + d * 0.15; for (const m of offM) { m.emissive.setRGB(0.95, 0.98, 1); m.emissiveIntensity = d * 3.4; } dusk.material.color.setScalar(d * 0.55); dusk.visible = d > 0;
}
const skies: THREE.CanvasTexture[] = []; const dusk = (() => { for (const S of [['#3d4a6b', '#c9775a', '#f0a765', '#5a4038', '#3a2c30', '#4b3536', '#ffd793'], ['#8fb4d6', '#bcd3e4', '#e6ecec', '#b9bdbd', '#8d99a3', '#9da8b0', '#c3ced6']]) { const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 256; const s = g.createLinearGradient(0, 0, 0, 256); s.addColorStop(0, S[0]); s.addColorStop(0.45, S[1]); s.addColorStop(0.72, S[2]); s.addColorStop(1, S[3]); g.fillStyle = s; g.fillRect(0, 0, 512, 256); for (let i = 0; i < 26; i++) { const x = i * 20 + rnd(-6, 6), h = rnd(30, 120); g.fillStyle = S[4 + (i % 2)]; g.fillRect(x, 256 - h, rnd(14, 26), h); g.fillStyle = S[6]; for (let k = 0; k < 5; k++) if (Math.random() < 0.6) g.fillRect(x + rnd(2, 12), 256 - rnd(6, h - 4), 2, 3); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; skies.push(t); } const m = new THREE.Mesh(new THREE.PlaneGeometry(15, 5), new THREE.MeshBasicMaterial({ map: skies[0], fog: false })); m.position.set(5.5, 1.9, -10.6); m.visible = false; only12.add(m); return m; })();
/** 輔助瞄準（觸控、手把才有）：準心靠近敵人時轉得慢一點，正在瞄準或開槍時輕輕帶過去。隔著牆的不算 */
const aA = new V(), aB = new V(), aC = new V(), aR = new THREE.Ray();
function helpAim(dt: number): void {
  ease(1); if (!set.assist || inp.dev === 'kb' || !hasGun || gone || hide || bare || cine || doc.open || rl > 0 || drawT < 0.9) return; const c = cam.position; aR.origin.copy(c); aR.direction.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const L: (Rig | THREE.Vector3)[] = fx ? fx.foes?.() ?? [] : chief.fighting && chief.stage > 0 ? [chief.rig] : hunter.mode !== 'off' && hunter.mode !== 'down' && hunter.mode !== 'fall' ? [hunter.rig] : []; let bs = 1, by = 0, bp = 0;
  for (const f of L) {
    if (f instanceof Rig) { if (!f.root.visible) continue; headAt(f, aA); f.bone('Hips').getWorldPosition(aB); aB.y += 0.12; if (f === chief.rig && chief.stage === 1 && sees(c, aA)) aC.copy(aA); /* 坐輪椅的桓組長：直接帶到頭 */ else aR.distanceSqToSegment(aA, aB, undefined, aC); } else aC.copy(f);
    const dx = aC.x - c.x, dy = aC.y - c.y, dz = aC.z - c.z, d = Math.hypot(dx, dy, dz); if (d < 0.6 || d > 18 || !sees(c, aC)) continue;
    const y = Math.atan2(-dx, -dz) - yaw, ey = Math.atan2(Math.sin(y), Math.cos(y)), ep = Math.atan2(dy, Math.hypot(dx, dz)) - pitch, q = Math.hypot(ey, ep) / (0.055 + 0.30 / d); if (q < bs) { bs = q; by = ey; bp = ep; }
  }
  if (bs >= 1) return; ease(0.5 + 0.5 * bs * bs); if ((ads > 0.5 || fireOn || (set.auto && inp.dev === 'touch')) && (mdx || mdy || jx.x || jx.y || inp.mx || inp.my)) { const k = Math.min(1, dt * 2.6) * (1 - bs * 0.6); yaw += by * k; pitch += bp * k; }
}
/** 手機自動開槍：準心對到打得到的敵人才開。打了沒用的時候（刀槍不入、還沒發現你）不開，才不會浪費釘子 */
let onT = 0;
function autoFire(dt: number): boolean {
  if (!set.auto || inp.dev !== 'touch' || !hasGun || gone || hide || bare || cine || doc.open || rl > 0 || drawT < 0.9 || (wep === 2 ? magC : wep ? shell : mag) <= 0) { onT = 0; return false; }
  const m = chief.mode, L: (Rig | THREE.Vector3)[] = fx ? (fx.autos ?? fx.foes)?.call(fx) ?? [] : chief.fighting && chief.stage > 0 ? ((chief.stage === 1 ? m === 'stuck' : chief.stage === 3 ? m === 'dash' : m !== 'rise' && m !== 'drop') ? [chief.rig] : []) : ['idle', 'walk', 'search', 'lunge', 'hit'].includes(hunter.mode) ? [hunter.rig] : [];
  const far = wep === 1 ? 6 : 15, d = new V(0, 0, -1).applyQuaternion(cam.quaternion), w = L.length ? trace(cam.position, d, far) : null, A = L.length ? aim(cam.position, d, w ? w.distance : far, false) : null;
  if (!A || !L.some((f) => (f instanceof Rig ? f.root.visible && A.body(f).k : A.point(f, 0.2).k))) { onT = 0; return false; } return (onT += dt) > 0.07;   // 掃過去的不算，要停在他身上一下下
}
/** 手機自動撿彈藥：走到旁邊就撿，隔著牆或桌子的不算 */
function autoAmmo(): void {
  if (!set.autoAmmo || inp.dev !== 'touch' || phase < 0 || gone || dream || doc.open || hide || cine || ringing || fx?.busy) return; const c = cam.position;
  for (const u of fx ? uses9 : uses) {
    const big = u.id.startsWith('amm'); if (!big && !u.id.startsWith('box')) continue; if (Math.hypot(u.at.x - c.x, u.at.z - c.z) > (big ? 1.5 : 1.25) || Math.abs(u.at.y - ground) > 2 || (big && (rapid ?? 0) > 300) /* 快滿了先留著 */) continue;
    const l = u.label(); if (!l || !sees(c, { x: u.at.x, y: u.at.y + 0.15, z: u.at.z })) continue; u.go(); toast(l.replace('拿', '撿到'), 1.6); return;
  }
}
function tick(dt: number): void {
  if (stopT > 0) { stopT -= dt; dt *= 0.15; } else if (slowT > 0) { slowT -= dt; dt *= 0.28; } clock.t += dt; tickHits(dt); scares.tick(dt); T += dt; playT += dt; if (doneT > 0 && (doneT -= dt) <= 0) { $('tdone').style.display = 'none'; if (!task) $('goal').style.opacity = '0'; } if (bigT > 0 && (bigT -= dt) <= 0) $('big').style.opacity = '0';
  daylight(dt); { const h9 = fx ? fx.hp() : null, on = h9 !== null || (phase === 24 && chief.fighting), w = `${Math.max(0, (h9 ?? chief.frac) * 100).toFixed(0)}%`; if (on !== hpOn) { hpOn = on; $('thp').style.display = on ? 'block' : 'none'; } $('thp').classList.toggle('seg', on && phase >= 603); $('thp').classList.toggle('six', on && phase === 601 && task.startsWith('按住 {use} 拉下拉桿')); if (on && ($('thp').firstChild as HTMLElement).style.width !== w) ($('thp').firstChild as HTMLElement).style.width = w; } if (noteT > 0 && (noteT -= dt) <= 0) $('note').style.opacity = '0'; if (subT > 0 && (subT -= dt) <= 0) $('sub').style.opacity = '0';
  if (co) { wait -= dt; let g = 0; while (co && wait <= 0 && g++ < 5) { const c: Generator<number> = co, r: IteratorResult<number> = c.next(); if (co !== c) continue; if (r.done) co = null; else wait += r.value; }   /* 劇情自己又開了新劇情時，不能把新的清掉 */ }
  voices(dt); useGap += dt; useOld += dt; if (hit.has('KeyE')) taps++; ynK = hit.has('KeyY') ? 'Y' : hit.has('KeyN') ? 'N' : null;
  if (doc.open) { mdx = mdy = 0; doc.t += dt; if (doc.ask) { if (doc.t > 0.6 && (hit.has('KeyY') || hit.has('KeyN'))) { const y = hit.has('KeyY'); answerDoc(y); au.play(y ? 'pen' : 'paper', { v: 0.7 }); } } else if (doc.check && [...hit].some((k) => /^n[\d<]$/.test(k))) { for (const k of hit) if (/^n[\d<]$/.test(k)) typeKey(k[1]); } else if (hit.has('KeyE') && doc.t > Math.max(doc.hold, DBG ? -1 : 0.18)) { useGap = 0; closeDoc(); au.play('paper', { v: 0.5 }); } hit.clear(); }
  helpAim(dt); const sens = 0.0021 * (set.sens / 100) * (1 - ads * 0.4); if (dream) { yaw = clamp(yaw - mdx * sens, -1.5, 1.5); pitch = clamp(pitch - mdy * sens * (set.invert ? -1 : 1), -0.75, 0.4); } if (!gone) { yaw -= mdx * sens; pitch = clamp(pitch - mdy * sens * (set.invert ? -1 : 1), -1.45, 1.4); } sway.x = lerp(sway.x, clamp(mdx * 0.0009, -0.05, 0.05), 0.15); sway.y = lerp(sway.y, clamp(mdy * 0.0009, -0.05, 0.05), 0.15); mdx = mdy = 0;
  const p = player, black = phase === 0 && T < 2.5; { const t = under(p.p.x, p.p.z); if (t >= 0) crouchTog = true; if (t !== tabU) { if (playing && !gone && (t >= 0) !== (tabU >= 0)) au.play('cloth', { v: 0.9, r: rnd(0.7, 0.85) }); tabU = t; } } p.crouch = crouchTog; p.eye = lerp(p.eye, dream ? 1.17 : p.crouch ? (tabU >= 0 || dip ? 0.47 : 0.98) : 1.58, 1 - Math.exp(-dt * 8));
  let mx = (key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) + jx.x + inp.mx, mz = (key.KeyS ? 1 : 0) - (key.KeyW ? 1 : 0) + jx.y + inp.my; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; } if (gone || black || doc.open || hide || hold) mx = mz = 0; if (hold && !gone) { crouchTog = false; if ((hold.t -= dt) > 0) { const w = Math.atan2(-(hold.x - p.p.x), -(hold.z - p.p.z)), k = 1 - Math.exp(-dt * 4.5); yaw += Math.atan2(Math.sin(w - yaw), Math.cos(w - yaw)) * k; pitch = lerp(pitch, -0.03, k); } } if (hide) { p.v.set(0, 0, 0); p.p.x = lerp(p.p.x, hide.x, 1 - Math.exp(-dt * 9)); p.p.z = lerp(p.p.z, hide.z, 1 - Math.exp(-dt * 9)); const q = Math.atan2(Math.sin(yaw - hide.yaw), Math.cos(yaw - hide.yaw)); hideT -= dt; if (hideT > 0) pitch = lerp(pitch, 0, 1 - Math.exp(-dt * 9)); yaw = hide.yaw + (hideT > 0 ? q * Math.exp(-dt * 9) : Math.abs(q) > 0.5 ? lerp(q, Math.sign(q) * 0.5, 1 - Math.exp(-dt * 10)) : q); pitch = clamp(pitch, -0.35, 0.25); }
  const fast = (key.ShiftLeft || inp.run || (inp.dev === 'touch' && ml > 0.96)) && !p.crouch && ads < 0.3, top = tabU >= 0 ? 0.95 : p.crouch ? 1.05 : dash ? (fast ? 3.75 : 3.0) : fast ? 3.3 : 1.9; dashK = lerp(dashK, dash && Math.hypot(p.v.x, p.v.z) > 2 ? 1 : 0, 1 - Math.exp(-dt * 6)); const sn = Math.sin(yaw), cs = Math.cos(yaw);
  p.v.lerp(new V((mx * cs + mz * sn) * top, 0, (-mx * sn + mz * cs) * top), 1 - Math.exp(-dt * 9)); { const n = Math.max(1, Math.ceil((p.v.length() * dt) / 0.05)); if (!hide && !dream && !grip) for (let i = 0; i < n; i++) { p.p.addScaledVector(p.v, dt / n); push(p.p, 0.24, p.crouch && p.eye < 0.62); } } if (phase === 24 && chief.stage === 3 && chief.fighting && !gone && !dream) {   // 對決：只能在走道中間這一小塊移動；被撞開會走回來
    const k = 1 - Math.exp(-dt * (safe > 0.3 ? 1.2 : 9)); p.p.x = lerp(p.p.x, clamp(p.p.x, MARK.x - 0.5, MARK.x + 0.7), k); p.p.z = lerp(p.p.z, clamp(p.p.z, MARK.z - 0.8, MARK.z + 0.8), k); if (nails < 1) { nails = 4; toast('腳邊還有幾根釘子', 1.6); } dropT = 9;
  }
  dip = p.crouch && !gone && tabU < 0 && ml > 0.1 && [0.3, 0.55].some((k) => under(p.p.x + (mx * cs + mz * sn) * k, p.p.z + (-mx * sn + mz * cs) * k, 0.14) >= 0);   /* 蹲著往桌子走：先壓低，再鑽進去 */   /* 被撞飛時分小步走，才不會穿牆 */ const spd = Math.hypot(p.v.x, p.v.z); p.noise = Math.max(0, p.noise - dt * 12); if (fast && spd > 2.4) p.noise = Math.max(p.noise, 7);
  p.bob += spd * dt * (p.crouch ? 4.4 : 3.9); if (spd > 0.35 && Math.floor(p.bob / Math.PI) !== p.step) { p.step = Math.floor(p.bob / Math.PI); au.play('step' + Math.floor(rnd(0, 5)), { v: p.crouch ? 0.13 : fast ? 0.75 : 0.36, r: rnd(0.9, 1.1), wet: 0.35 }); }
  // 鏡頭
  if (shake > shk + 0.08 && cool < 0.3) rumble(Math.min(1, shake * 1.5), 0.5, 140 + shake * 260, true); shk = Math.max(0, shake - dt * 1.1); shake = Math.max(0, shake - dt * 1.1); if (!set.shake) shake = 0; const am = Math.min(1, spd / 2) * (p.crouch ? 0.6 : 1) * (1 - ads * 0.7) * (1 + dashK * 1.3), br = Math.sin(T * 1.25) * 0.004;
  cam.position.set(p.p.x + Math.cos(p.bob) * 0.011 * am * cs, ground + p.eye + Math.abs(Math.sin(p.bob)) * 0.028 * am - 0.014 * am + br, p.p.z - Math.cos(p.bob) * 0.011 * am * sn); cam.rotation.set(pitch + recoil * 0.018 + (Math.random() - 0.5) * shake * 0.05, yaw + (Math.random() - 0.5) * shake * 0.05, Math.cos(p.bob) * (0.0035 + dashK * 0.005) * am + (Math.random() - 0.5) * shake * 0.03);
  if (gone && hunter.mode === 'grab') { const h = hunter; const f = new V(h.x - p.p.x, 0, h.z - p.p.z).normalize(); h.x = p.p.x + f.x * 0.47; h.z = p.p.z + f.z * 0.47; h.face = Math.atan2(-f.x, -f.z); const hd = h.rig.bone('Head').getWorldPosition(new V()); hd.y += 0.05; const m = new THREE.Matrix4().lookAt(cam.position, hd, new V(0, 1, 0)); cam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), Math.min(1, h.t * 6)); p.eye = lerp(p.eye, 1.46, dt * 5); faceL.position.copy(cam.position).add(new V(0.12, -0.28, 0.02)); faceL.distance = 2.2; faceL.intensity = 0.55 * (Math.random() < 0.12 ? 0.3 : 1); } else { faceL.distance = 0.95; faceL.intensity = cine || dream ? 0 : 0.045; faceL.position.set(0.02, 0.10, 0.06).applyQuaternion(cam.quaternion).add(cam.position); }   /* 平常：很弱的一點光，只照得到自己的手和槍，背光時才不會整隻變黑 */
  if (cine) { cam.position.copy(cine.p); cam.lookAt(cine.t); cam.position.y += Math.sin(T * 0.7) * 0.004; if (shake > 0.02) { cam.position.x += rnd(-1, 1) * shake * 0.05; cam.position.y += rnd(-1, 1) * shake * 0.05; cam.rotation.z += rnd(-1, 1) * shake * 0.02; } } const zf = cine ? cine.fov : lerp(72, 56, ads); if (Math.abs(cam.fov - zf) > 0.05) { cam.fov = zf; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  // 互動
  if (ringing && hit.has('KeyE')) { pick(); hit.delete('KeyE'); }
  if (mail && (buzz -= dt) < 0) { buzz = 3.0; rumble(0.15, 0.5, 700, true); au.play('vibe', { v: 0.8, pan: 0.3 }); } if (ringing && (buzz -= dt) < 0) { buzz = 2.1; rumble(0.15, 0.5, 900, true); au.play('vibe', { v: 0.75, pan: 0.35 }); } phone.update(dt, T);
  autoAmmo(); let best: Use | null = null, bl = ''; if (!gone && !ringing && !doc.open && !hide) { const f = new V(0, 0, -1).applyQuaternion(cam.quaternion); const car = inCar(p.p.x, p.p.z); let bs = 0.72; for (const u of [...(fx ? uses9 : phase < 0 ? pro.uses : uses), ...noteU]) { if (car && !inCar(u.at.x, u.at.z)) continue; /* 人在電梯裡：隔著牆的按鈕、紙條都碰不到 */ const to = u.at.clone().sub(cam.position), d = to.length(); if (d > u.r) continue; const s = to.normalize().dot(f) - (u.id === 'note' ? (noteR.has(fn) ? 0.16 : -0.008) : 0); if (s > bs) { const l = u.label(); if (l) { bs = s; best = u; bl = l; } } } }
  if (hide && !ringing) { bl = '出來'; if (hit.has('KeyE')) { hit.delete('KeyE'); hide.out(); } } if (ringing) { bl = phone.st === 'buzz' ? '拿出手機' : phone.t > 0.45 ? '接聽' : ''; } if (mail) { best = null; bl = '拿出手機'; if (hit.has('KeyE')) { hit.delete('KeyE'); mail = false; bl = ''; phone.set('chat'); au.play('cloth', { v: 0.6, r: 1.25, pan: 0.3 }); } }
  $('act').innerHTML = bl ? (inp.dev === 'touch' ? '' : kt('{use}')) + bl : ''; if (touch) { const c = $('touch').classList; c.toggle('can', !!bl || task.includes('{use}')); c.toggle('gun', hasGun && !proOn && !carry); if (key.ads && (!hasGun || bare || carry || proOn || gone || hide || cine || doc.open || phone.up > 0.3)) key.ads = false; /* 不能開槍的時候自動取消瞄準，才走得動 */ c.toggle('ads', !!key.ads); c.toggle('auto', set.auto); c.toggle('low', crouchTog); c.toggle('lit', torchOn); c.toggle('gone', (gone && !bl) || doc.open);   /* 死掉後在座位上醒來要接電話，互動鈕得留著 */ } $('act').style.opacity = bl ? '1' : '0'; aimId = best ? (best as Use).id : null; if (best && hit.has('KeyE')) { /* 對著同一個東西一直連按，只算第一下；停一下再按才算 */ const u = best as Use, k = u.id + bl; if (k !== useK || useGap > 0.35 || useOld > 1.5) { useK = k; useOld = 0; u.go(); } useGap = 0; }
  if (torchLock) { torchOn = false; if (hit.has('KeyF')) au.play('latch', { v: 0.4, r: 1.5 }); } else if (hit.has('KeyF') && !gone) { torchOn = !torchOn; au.play('torch', { v: 0.5, r: torchOn ? 1 : 0.85 }); } if (hit.has('Digit1') || hit.has('Numpad1')) swap(0); if (hit.has('Digit2') || hit.has('Numpad2')) swap(1); if (hit.has('Digit3') || hit.has('Numpad3')) swap(2); if (hit.has('KeyQ') || hit.has('wheel')) nextW(); else if (hit.has('prevW')) nextW(-1); if (hit.has('KeyR')) reload(); if ((hit.has('fire') || (wep === 2 && fireOn) || autoFire(dt)) && !gone) shoot(); tickMag(dt); hit.clear();
  // 蹲下的引導：第一次蹲之前一直顯示；之後站起來被注意到才再提醒
  if (p.crouch && phase === 2) guide = false; tipT = clamp(tipT + (phase === 2 && !p.crouch && !gone && (guide || crew.some((c) => c.susp > 0.2)) ? dt : -dt) * 4, 0, 1); $('tip').style.opacity = String(tipT);
  wound = Math.max(0, wound - dt); safe = Math.max(0, safe - dt);
  // 手上的東西
  cool -= dt; sparkT -= dt; spark.visible = sparkT > 0; if (burst && cool < -0.07) { if (burst > 2) au.play('mgtail', { v: 0.34, wet: 0.7 }); burst = 0; } recoil *= Math.exp(-dt * 11); muzzle.intensity *= Math.exp(-dt * 34); ads = lerp(ads, hasGun && key.ads && !gone && phone.up < 0.3 && rl <= 0 ? 1 : 0, 1 - Math.exp(-dt * 11)); if (hasGun) drawT = Math.min(1, drawT + dt * 1.4);
  const near = (() => { const f = { x: -sn, z: -cs }; for (let d = 0.25; d < 0.75; d += 0.1) { const o = { x: p.p.x + f.x * d, z: p.p.z + f.z * d }, r = { ...o }; push(r, 0.04, tabU >= 0); if (Math.hypot(r.x - o.x, r.z - o.z) > 0.01) return 1 - (d - 0.25) / 0.5; } return 0; })();
  const bx = Math.cos(p.bob) * 0.009 * am, by = -Math.abs(Math.sin(p.bob)) * 0.012 * am; const axe = fx?.hold ?? null, axeOn = !!axe, dn = Math.max(1 - smooth(drawT), phone.up, lower, axeOn ? 1 : 0);
  const seen = !hide && !cine, arms = seen && (bare < 2 || bare === 3) && (!proOn || carry); tor.visible = seen && bare < 2 && !proOn && !dream && !grip; gun.visible = hasGun && seen && !bare && !dream && !grip; body.root.visible = arms; for (const c of cuffs) c.visible = arms; if (carry) { const q = pro.crate; q.position.set(0, -0.40, -0.44).applyAxisAngle(new V(0, 1, 0), yaw).add(cam.position); q.position.y += Math.sin(T * 1.2) * 0.003; q.rotation.set(0, yaw, 0); q.updateMatrixWorld(true); } gunA.visible = wep === 0; gunB.visible = wep === 1; gunC.visible = wep === 2; gun.position.set(lerp(0.135, 0, ads) + bx - sway.x * 0.6, lerp(-0.175, wep ? -0.162 : -0.1315, ads) + by + sway.y * 0.6 - dn * 0.35 - near * 0.10, lerp(-0.41, wep ? -0.36 : -0.42, ads) + recoil * 0.055 + near * 0.12); gun.rotation.set(recoil * 0.16 - dn * 0.8 + near * 0.55, Math.PI + 0.03 * (1 - ads) + sway.x, sway.x * 0.8);
  mineK = lerp(mineK, mine && !grip ? 1 : 0, 1 - Math.exp(-dt * 5)); mineC.visible = seen && mine && mineK > 0.02; mineC.position.set(0.185 + bx * 0.6 - sway.x * 0.4 + (1 - mineK) * 0.10, -0.135 + by * 0.8 + sway.y * 0.4 - (1 - mineK) * 0.42 + Math.sin(T * 1.1) * 0.002, -0.37 + (1 - mineK) * 0.10); mineC.rotation.set(-0.30 - (1 - mineK) * 1.0, -0.20, -0.07 + Math.sin(T * 0.9) * 0.006); tor.position.set(-0.155 + bx * 0.7 - sway.x * 0.5, -0.158 + by - ads * 0.06 + dashK * 0.045 * Math.sin(p.bob), -0.37 - dashK * 0.05 * Math.sin(p.bob)); tor.rotation.set(0.02 + dashK * 0.20 * Math.sin(p.bob), Math.PI - 0.05 + dashK * 0.10 * Math.cos(p.bob), 0); poseMag(); cam.updateMatrixWorld(true);
  // 身體：低頭看得到自己，手握著槍和手電筒
  const by0 = yaw + Math.PI, back = 0.13 + Math.max(0, -pitch) * 0.10; body.root.position.set(p.p.x + sn * back, ground - (tabU >= 0 || dip || (p.crouch && p.eye < 0.97 && fn === 9) ? Math.max(0, 0.98 - p.eye) : 0), p.p.z + cs * back); body.root.rotation.y = by0; if (dream) { body.root.position.set(DESK3.x, 0, DESK3.z + 0.13); body.root.rotation.y = Math.PI; } if (lie) { const q = body.root.quaternion.setFromAxisAngle(new V(0, 1, 0), by0).multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), -clamp(pitch, 0.9, 1.5))); body.root.position.copy(cam.position).sub(new V(0, 1.58, 0.13).applyQuaternion(q)); } else body.root.rotation.set(0, body.root.rotation.y, 0); body.root.updateMatrixWorld(); const inv = body.root.matrixWorld.clone().invert(); const loc = (o: THREE.Object3D, x: number, y: number, z: number) => o.localToWorld(new V(x, y, z)).applyMatrix4(inv), dirL = (o: THREE.Object3D, x: number, y: number, z: number) => new V(x, y, z).transformDirection(o.matrixWorld).transformDirection(inv);
  const cr = lie ? 0 : clamp((1.58 - p.eye) / 0.6, 0, 1), sB = Math.sin(p.bob) * Math.min(1, spd / 1.2) * 0.42; const armed = hasGun && !bare, card = mineC.visible, sw0 = Math.sin(p.bob + 0.4) * Math.min(1, spd / 1.6) * 0.11; const hR = axeOn ? loc(axe!, 0.055, -0.10, 0.03) : phone.up > (armed ? 0.35 : 0.02) ? loc(phone.obj, 0.054, -0.098, -0.036) : card ? loc(mineC, 0.056, -0.145, -0.046) : armed ? loc(gun, -0.034, -0.006, -0.082) : new V(-0.225 - cr * 0.02, 0.76 - cr * 0.16, 0.03 + sw0 + cr * 0.24).lerp(new V(-0.155, 1.235 - 0.13 * Math.sin(p.bob), 0.40 - 0.10 * Math.sin(p.bob)), dashK), hL = bare === 3 ? new V(0.225, 0.76, 0.03 - sw0) : loc(tor, 0.075, -0.035, -0.035); if (carry) { hR.copy(loc(pro.crate, 0.208, 0.05, 0.20)); hL.copy(loc(pro.crate, -0.208, 0.05, 0.20)); }
  if (grip) { hR.copy(grip.r).addScaledVector(grip.rf, -0.095).addScaledVector(grip.rn, -0.03).applyMatrix4(inv); hL.copy(grip.l).addScaledVector(grip.lf, -0.09).addScaledVector(grip.ln, -0.03).applyMatrix4(inv); }
  const bp = P({ hip: [0, -0.02 - cr * 0.50, -0.05 * cr], pelvis: [0.05 + cr * 0.12, 0, 0], torso: [cr * 0.22 + (grip ? grip.lean : 0), 0, 0], thigh: [sB + cr * 1.42, -sB + cr * 1.12], knee: [0.08 + Math.max(0, Math.cos(p.bob)) * 0.5 * Math.min(1, spd) + cr * 2.0, 0.08 + Math.max(0, -Math.cos(p.bob)) * 0.5 * Math.min(1, spd) + cr * 1.9], handL: hL.toArray(), handR: hR.toArray(), pole: 0.1, curl: 0.3 }); if (dream) Object.assign(bp, P({ ...SIT, torso: [0.06, 0, 0], handL: [0.105 + Math.sin(T * 3.1) * 0.012, 0.815 + Math.max(0, Math.sin(T * 9)) * 0.004, 0.425 + Math.sin(T * 2.3) * 0.006], handR: phone.up > 0.02 ? loc(phone.obj, 0.054, -0.098, -0.036).toArray() : [-0.105 + Math.sin(T * 2.7 + 1) * 0.014, 0.815 + Math.max(0, Math.sin(T * 8 + 2)) * 0.004, 0.425 + Math.sin(T * 3.7) * 0.006], tip: 0 }));
  const gd = (v: THREE.Vector3) => v.clone().transformDirection(inv);
  body.apply(bp); if (grip) { body.hand('Right', gd(grip.rf), gd(grip.rn)); body.curl('Right', grip.rc, grip.rc); } else if (axeOn) { body.hand('Right', dirL(axe!, -0.2, 0.25, -1), dirL(axe!, -1, 0, 0.2)); body.curl('Right', 1.15, 1.1); } else if (dream) { body.hand('Left', new V(-0.10, -0.16, 1).normalize(), new V(0, -1, -0.16).normalize()); body.curl('Left', 0.42 + Math.sin(T * 17) * 0.10, 0.3); if (phone.up <= 0.02) { body.hand('Right', new V(0.10, -0.16, 1).normalize(), new V(0, -1, -0.16).normalize()); body.curl('Right', 0.42 + Math.sin(T * 19 + 1) * 0.10, 0.3); } if (phone.up > 0.02) { body.hand('Right', dirL(phone.obj, -0.62, 0.78, -0.1), dirL(phone.obj, -0.25, -0.1, 1)); body.curl('Right', 0.60, -0.08); } } else if (card && phone.up <= 0.02) { body.hand('Right', dirL(mineC, -0.55, 0.83, -0.1), dirL(mineC, -0.22, -0.1, 1)); body.curl('Right', 0.62, -0.02); } else if (armed && phone.up < 0.35) { body.hand('Right', dirL(gun, 0.10, 0.02, 1), dirL(gun, 1, 0, -0.08)); body.curl('Right', 1.02, 0.62); } else if (phone.up > 0.02) { body.hand('Right', dirL(phone.obj, -0.62, 0.78, -0.1), dirL(phone.obj, -0.25, -0.1, 1)); body.curl('Right', 0.60, -0.08); } else { body.hand('Right', new V(0.06, -1, 0.22 + sw0 * 1.5).lerp(new V(0.24, 0.40, 0.95), dashK).normalize(), new V(1, 0.05, -0.25).normalize()); body.curl('Right', 0.66 + dashK * 0.75, 0.50 + dashK * 0.9); } if (carry) { for (const [n, q] of [['Right', 1], ['Left', -1]] as const) { body.hand(n, dirL(pro.crate, -q * 0.10, 0.12, -1), dirL(pro.crate, -q, 0, 0.1)); body.curl(n, 0.35, 0.2); } } else if (grip) { body.hand('Left', gd(grip.lf), gd(grip.ln)); body.curl('Left', grip.lc, grip.lc); } else if (bare === 3) { body.hand('Left', new V(-0.06, -1, 0.22).normalize(), new V(-1, 0.05, -0.25).normalize()); body.curl('Left', 0.66, 0.50); } else if (!dream) { body.hand('Left', dirL(tor, -1, 0.05, 0.32), dirL(tor, 0.05, 1, 0.05)); body.curl('Left', 1.12, 1.12); } body.bone('Neck').scale.setScalar(0.001); body.root.updateMatrixWorld(true); cuffs.forEach((c, i) => { { const w = c.children[1], o = bare === 3; w.scale.set(o ? 0.94 : 1, o ? 1.75 : 1, o ? 0.94 : 1); w.position.y = o ? 0.004 : -0.016; } /* 白天看得到手腕的切口，補長一點 */ const n = i ? 'Right' : 'Left', a = body.bone(n + 'ForeArm').getWorldPosition(cA), b = body.bone(n + 'Hand').getWorldPosition(cB); c.position.copy(b); c.quaternion.setFromUnitVectors(cUp, cD.copy(b).sub(a).normalize()); });
  // 照到的東西越近，光收得越小（像眼睛適應），近看才不會一片死白
  { const f = new V(0, 0, -1).applyQuaternion(cam.quaternion); let d = 0.3; for (; d < 9; d += 0.3) { const x = cam.position.x + f.x * d, y = cam.position.y + f.y * d, z = cam.position.z + f.z * d; if (y < ground + 0.05 || y > ground + (fn === 3 ? 8 : fn === 2 || fn === 1 ? 3.3 : 2.65) || (fx && fx.near(x, y, z)) || (hunter.mode !== 'off' && y < 1.75 && Math.hypot(x - hunter.x, z - hunter.z) < 0.35) || !sees(cam.position, { x, y, z })) break; } glow = lerp(glow, tabU >= 0 ? tableLamp(f) : 1.1 + 2.0 * d, 1 - Math.exp(-dt * 7)); }
  // 手電筒：光比手慢一點點才跟上
  torchQ.slerp(cam.quaternion, 1 - Math.exp(-dt * 13)); const tp = rl > 0 ? cam.localToWorld(new V(-0.16, -0.16, -0.48)) : tor.localToWorld(new V(0, 0, 0.12)); torch.position.copy(tp); torch.target.position.copy(cam.position).add(new V(dashK * 0.75 * Math.cos(p.bob), -0.02 + dashK * 0.95 * Math.sin(p.bob), -6).applyQuaternion(torchQ)); const fl = flick > 0 ? (Math.random() < 0.5 ? 0.15 : 1) : 1; flick -= dt; torch.intensity = torchOn && !hide && !cine && bare < 2 ? glow * fl * lampK : 0; muzzle.position.copy(cam.position); muzzle.target.position.copy(cam.position).add(new V(0, 0, -4).applyQuaternion(cam.quaternion));
  dust.visible = torchOn && !cine && bare < 2; dust.position.copy(cam.position); dust.quaternion.copy(torchQ); (dust.material as THREE.PointsMaterial).opacity = 0.28; { const a = dust.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * 0.018; if (y < -1.6) y = 1.4; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(T * 0.3 + i) * dt * 0.02); } a.needsUpdate = true; }
  // 同事們：靠太近、用燈照、走太快，就會停下來看你
  fru.setFromProjectionMatrix(pm4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert())); let danger = 0; if (!fx || dream) for (const c of crew) { if (c.gone) continue; const h = c.head(), d = h.distanceTo(cam.position); if (phase >= 2 && phase < 4 && !gone && !c.turned) { let k = 0; if (d < 4.5 && sees(h, cam.position)) { if (torchOn && torch.position.distanceTo(h) < 6) { const a = h.clone().sub(torch.position).normalize().dot(torch.target.position.clone().sub(torch.position).normalize()); if (a > 0.93) k += 0.55; } if (spd > 0.4 && !p.crouch) k += d < 3 ? (fast ? 1.3 : 0.5) : fast ? 0.7 : 0.15; if (d < 0.75) k += 0.6; } if (p.noise > 8 && d < 9) k += 3; c.susp = clamp(c.susp + (k > 0 ? k : -0.28) * dt, 0, 1); const was = c.look; c.look = lerp(c.look, c.susp > 0.35 ? 1 : 0, 1 - Math.exp(-dt * 2.2)); if (was < 0.05 && c.look >= 0.05) { au.play('creak2', { at: h, v: 0.8, r: 0.75 }); if (c.susp > 0.35) say('', '鍵盤聲停了。', 1.6); } danger = Math.max(danger, c.susp); if (c.susp >= 1) { c.gone = true; c.rig.root.visible = false; c.typing?.stop(); au.play('creak1', { at: h, v: 1.2 }); hunter.hp = 99; const f = { x: c.pos.x, z: c.pos.z - Math.cos(c.face) * 0.55 }; push(f, 0.24); hunter.place(f.x, f.z, Math.atan2(p.p.x - f.x, p.p.z - f.z)); hunter.set('lunge'); phase = 3; } }
    const on = fru.intersectsSphere(sph.set(tmp.set(c.pos.x, 0.8, c.pos.z), 1.15)); c.rig.root.visible = on; c.update(dt, p.p, on); }
  hunter.update(dt); if (tipL && subT <= 0 && !gone) { say('', tipL, 3.8); tipL = ''; } { const f = chief.foe; f.eye.copy(cam.position); f.dir.set(0, 0, -1).applyQuaternion(cam.quaternion); f.v.copy(p.v); f.load = rl > 0; } chief.update(doc.open ? 0 : dt, p.p); topLamp(dt); punchScreen(); tableGlow(dt); chAt.set(chief.x, 1.05, chief.z); if (!fx) for (const b of boxes) b.m.visible = b.on && phase >= b.from;
  for (const b of boxes) if (b.fall > 0) { b.fall = Math.max(0, b.fall - dt * (1.5 + (2.5 - b.fall) * 3)); b.m.position.y = 0.035 + b.fall; if (b.fall === 0) { au.play('thud', { v: 0.7, r: 1.7, at: b.m.position }); au.play('latch', { v: 0.8, r: 1.1, at: b.m.position }); } }
  if (phase === 24 && chief.fighting && !gone) {   // 場上最多三盒；釘子越少掉得越快
    const live = boxes.filter((b) => b.on && b.from === 24); dropT -= dt * (nails === 0 && !live.length ? 4 : nails < 4 ? 1.8 : 1); if (dropT < 0) { dropT = chief.stage > 1 ? 9 : 12; const free = boxes.filter((b) => !b.on && b.from === 24 && Math.hypot(b.m.position.x - p.p.x, b.m.position.z - p.p.z) > 2.2 && Math.hypot(b.m.position.x - chief.x, b.m.position.z - chief.z) > 0.9); if (live.length < 3 && free.length) { const b = free[Math.floor(rnd(0, free.length))]; b.on = true; b.fall = 2.5; au.play('metal', { v: 0.35, r: 1.3, at: b.m.position }); } }
  } if (chief.mode === 'off' || !chief.g.visible) { /* 沒出場 */ } else if (fru.intersectsSphere(sph.set(tmp.set(chief.x, 0.8, chief.z), 1.3))) chief.rig.root.visible = true; else chief.rig.root.visible = false;
  // 電梯
  if (phase === 5 && p.p.x > 12.3) run(sealed);
  if (phase === 26 && p.p.x > 12.5 && p.p.z < -3.3 /* 組長辦公室也在右邊 */) { phase = 6; doorGoal = 1; gate.shut = false; au.play('ding', { at: { x: 19.8, y: 2.2, z: -3.2 }, v: 1.1 }); au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1.2, r: 0.7, delay: 0.5 }); goal('進電梯'); }
  if (phase === 6 && riding(p.p) && !gone) run(ending); doorT = clamp(doorT + Math.sign(doorGoal - doorT) * dt / (phase === 7 ? doorSec : 1.5), 0, 1); if (Math.abs(doorT - doorGoal) < dt) doorT = doorGoal; const dk = smooth(doorT) * 0.53; lv.doorA.position.z = -(3.2 - 0.2775) + dk; lv.doorB.position.z = -(3.2 + 0.2775) - dk; doorHit *= Math.exp(-dt * 9); { const q = doorHit * 0.012 * (0.6 + 0.4 * Math.sin(T * 70)); lv.doorA.position.x = doorX + q; lv.doorB.position.x = doorX + q * 0.7; } lift.intensity = smooth(doorT) * (fn === 4 || fn === 1 ? 1.4 : fn === 2 ? 2 : fn === 12 ? 6 : 3); const cl = phase === 6 || phase === 7 || fx ? liftLv : carLight; lower = lerp(lower, (phase === 7 || phase === 107 || phase === 207 || phase === 305 || phase === 407) && phone.st === 'away' ? 1 : 0, 1 - Math.exp(-dt * 3)); liftIn.intensity = cl * 0.34; lift.intensity *= cl; if (sunV > 0.01 && fn === 1) { lift.position.set(-9.5, 7.5, -1.0); lift.target.position.set(6.5, 0, -6.2); lift.target.updateMatrixWorld(); lift.distance = 60; lift.angle = 0.62; lift.color.setHex(0xffd9a0); lift.intensity = sunV * 85; } else if (lift.distance > 20) { lift.position.set(21.2, 2.3, -3.2); lift.target.position.set(18, 0, -3.2); lift.distance = 9; lift.angle = 1.05; lift.color.setHex(0xfff1dc); } for (const m of lampM) m.emissiveIntensity = Math.min(lampI, 0.6) * cl;
  if (phase === 1 && !liftGone && p.p.x < 19.2) { liftGone = true; doorGoal = 0; gate.shut = true; au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1, r: 0.65 }); }
  if (phase === 24 && !fx && !lockTold && !gone && chief.fighting && Math.hypot(p.p.x - 10.7, p.p.z + 4.5) < 1.1) { lockTold = true; say('', '門禁鎖住了。先打倒他。', 2); }
  officeT = clamp(officeT + (gate.office ? -dt / 0.4 : dt / 2.1), 0, 1); { const k = smooth(officeT) * 0.86; office.a.position.z = -4.05 + k; office.b.position.z = -4.95 - k; office.led.color.setRGB(gate.office ? 0.5 : 0.02, gate.office ? 0.03 : 0.42, gate.office ? 0.02 : 0.12); }
  lv.lever.rotation.x = lerp(lv.lever.rotation.x, leverUp ? 0.35 : 2.7, 1 - Math.exp(-dt * 14));
  let fk = 0; flashes = flashes.filter((f) => { f.t -= dt; if (f.t > 0) fk = Math.max(fk, f.k * (Math.random() < 0.25 ? 0.35 : 1)); return f.t > 0; }); ambT = lerp(ambT, amb, 1 - Math.exp(-dt * 0.8)); lv.flash.value = fk * 0.30 + ambT * 0.02; hemi2.intensity = fk * 0.5 + ambT * 0.05; lv.room.value = lerp(lv.room.value, roomGoal, 1 - Math.exp(-dt * 9)); cdT = lerp(cdT, gate.chief ? 0 : 1, 1 - Math.exp(-dt * 1.7)); cdoor.rotation.y = -1.75 * cdT;
  if (fx && !dream && phase !== 104 && !(sunV > 0.01 && fn === 1)) { lift.position.set(21.2, 2.3, -3.2); lift.target.position.set(18, 0, -3.2); lift.angle = 1.05; lift.distance = 9; }
  if (fx && !dream) { fx.tick(dt); $('burn').style.opacity = String(Math.max(0, fx.burn) * 0.75); } else if (burnOn) $('burn').style.opacity = '0'; burnOn = !!fx;
  // 恐懼：它越近，心跳越快
  let fg = danger * 0.45; if (hunter.mode !== 'off' && hunter.mode !== 'down' && hunter.mode !== 'fall') { const d = Math.hypot(hunter.x - p.p.x, hunter.z - p.p.z); fg = Math.max(fg, clamp(1.1 - d / 9, 0.12, 0.85)); } if (chief.mode !== 'off' && chief.mode !== 'done' && chief.mode !== 'out') fg = Math.max(fg, clamp(0.95 - Math.hypot(chief.x - p.p.x, chief.z - p.p.z) / 12, 0.15, 0.7)); if (fx) fg = Math.max(fg, fx.fear); if (wound > 0) fg = Math.max(fg, 0.5 + wound / 24); if (gone) fg = 1; if (dream) fg = 0; fear = lerp(fear, fg, 1 - Math.exp(-dt * 1.6)); heart -= dt; if (fear > 0.22 && heart < 0) { heart = lerp(1.35, 0.55, fear); au.play('heart', { v: fear * 0.75, wet: 0 }); }
  $('hurt').style.opacity = String(fear * 0.7); fin.uniforms.fear.value = fear * 0.55; fin.uniforms.time.value = T % 60; const nt = `${mag}<small>／${nails - mag}</small>`, ht = `${shell}<small>／${(heavy ?? 0) - shell}</small>`; { const c = $('dot'), on = hasGun && !gone && !bare && !dream && phone.up < 0.3; c.classList.toggle('wide', on && wep === 1); c.classList.toggle('x', on && ads < 0.5); c.style.setProperty('--k', (1 + Math.min(1.2, recoil) * 0.45).toFixed(2)); } const ct = `${magC}<small>／${(rapid ?? 0) - magC}</small>`; $('wsel').classList.toggle('on', hasGun && !proOn && !carry && !gone && !doc.open); wsel(wep === 2 ? ct : wep ? ht : nt);
  updateMarks(); au.listen(cam.position, new V(0, 0, -1).applyQuaternion(cam.quaternion));
}
let doorHit = 0, doorX = 0, /** 十二樓最後那扇門：全開到全關要幾秒 */ doorSec = 1.5, liftLv = 1, lower = 0; const huntAt = { x: 0, y: 1.4, z: 0 };
let burnOn = false, ambT = 0, hpOn = false, dropT = 12; const cA = new V(), cB = new V(), cD = new V(), cUp = new V(0, 1, 0);
/** 襯衫袖口：兩手一樣，蓋住手腕，手怎麼轉都不會露出縫 */
const cuffs = [0, 1].map(() => {
  const g = new THREE.Group(), pr = [[0.043, -0.095], [0.043, -0.05], [0.0395, -0.004], [0.040, 0.002], [0.0395, 0.012], [0.0375, 0.014], [0.0355, 0.010], [0.033, -0.03]].map(([x, y]) => new THREE.Vector2(x, y));
  const c = new THREE.Mesh(new THREE.LatheGeometry(pr, 32), new THREE.MeshStandardMaterial({ color: 0xcfccc0, roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.4 })), a = new THREE.Mesh(new THREE.SphereGeometry(0.031, 20, 12).scale(1, 1.1, 1), new THREE.MeshStandardMaterial({ color: 0xdcc4b4, roughness: 0.6, envMapIntensity: 0.3 })); a.position.y = -0.016; g.add(c, a); g.traverse((o) => { o.frustumCulled = false; o.receiveShadow = true; }); scene.add(g); return g; });
const chAt = new V();
const fru = new THREE.Frustum(), sph = new THREE.Sphere(), tmp = new V(), pm4 = new THREE.Matrix4();
const hemi2 = new THREE.HemisphereLight(0xdfeeff, 0x445055, 0); scene.add(hemi2);
let stopLoop = false, odd = false, nF = 0, tF = 0, low = 999;
const fpsEl = Qs.has('fps') ? document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;left:50%;top:6px;transform:translateX(-50%);font:13px monospace;color:#9f9;pointer-events:none' })) : null;
{ // 畫質按鈕；順便檢查瀏覽器有沒有用到顯示卡
  const b = $('ql'), show = () => { b.textContent = QN[ql]; }; show(); b.onclick = () => { const k = Object.keys(QN) as Ql[]; ql = k[(k.indexOf(ql) + 1) % k.length]; try { localStorage.setItem('xy_real_q', ql); } catch { /* 不存也沒關係 */ } show(); resize(); }; 
  const gl = renderer.getContext(), ex = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(ex ? ex.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); const m = name.match(/ANGLE \([^,]+, ([^,(]+)/); const bad = /swiftshader|basic render|llvmpipe|software/i.test(name); if (bad) $('gpu').style.cssText += ';color:#ffd257;font-size:15px'; $('gpu').textContent = /swiftshader|basic render|llvmpipe|software/i.test(name) ? '⚠ 瀏覽器沒有用到顯示卡，會很卡。請到瀏覽器設定開啟「硬體加速」後重新啟動。' : `顯示卡：${(m ? m[1] : name).replace(/ Direct3D.*/, '').trim()}`;
}
function frame(now: number): void {
  if (stopLoop) return; requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; poll(Math.min(0.05, raw)); if (paused) return; const dt = Math.min(0.05, raw);
  if (playing && !NOLOCK && !free && !padPlay && !locked()) { pause(); return; }   /* 沒鎖到滑鼠就不要繼續跑 */
  if (edge && playing) mdx += edge * dt * 900;
  if (playing) { tick(dt); if (raw < 2) { nF++; tF += raw; if (tF > 0.5) { fps = nF / tF; nF = 0; tF = 0; low = Math.min(low, fps); } }   /* 真的數張數；慢的畫面不能略過 */ qT += raw; if (ql === 'auto' && !DBG && qT > 1.6) {   // 掉幀就降；降過的等級不會再升回去，避免一直跳
      if (fps < (touch ? 40 : 52) && budget > 0.26e6) { ceilB = budget * 0.9; budget = Math.max(0.25e6, budget * (fps < 30 ? 0.5 : 0.75)); resize(); qT = 0; nF = tF = 0; } else if (qT > 6) { if (low > 56 && budget < ceilB * 0.85) { budget = Math.min(ceilB, budget * 1.25); resize(); } qT = 0; low = 999; } } if (fpsEl) fpsEl.textContent = `${Math.round(fps)} fps　${Math.round(fin.uniforms.res.value.x)}×${Math.round(fin.uniforms.res.value.y)}　${QN[ql]}`; } else menuCam(now / 1000);
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = ql === 'high' || (odd = !odd);   // 影子隔一張更新一次就夠
  comp.render(dt); flushAuto(); tickAuto(dt);
}
/** 被抓到的那一刻不要存，等下一個安全的存檔點 */
/** 網址加 ?b2：直接試玩地牢，不會動到存檔 */
function flushAuto(): void { if (!wantAuto || !playing) return; wantAuto = false; if (gone) return; lastAuto = snap(); autoT = 0; note(TRY || saveAuto(lastAuto)); }
function menuCam(t: number): void { if (!lv) return; cam.position.set(1.0, 1.25, -4.7); cam.rotation.set(-0.02 + Math.sin(t * 0.3) * 0.004, -Math.PI / 2 + 0.03 + Math.sin(t * 0.17) * 0.03, 0); torch.intensity = 0; tor.visible = false; fin.uniforms.time.value = t % 60; for (const c of crew) { const p = P({ ...SIT }); p.handL = [0.13 + Math.sin(t * 3 + c.t) * 0.018, 0.815, 0.37]; c.rig.apply(p, t * 2 + c.t); } }

// ───────────── 開始 ─────────────
const SND = ['type1', 'type2', 'lcrowd', 'lburst', 'lnear0', 'lnear1', 'ljump', 'ring', 'vibe', 'lever', 'latch', 'slide', 'punch', 'thud', 'metal', 'static', 'cloth', 'ding', 'rumble', 'pdown', 'torch', 'interf', 'hit', 'heart', 'spark', 'shot', 'dwind', 'dbell', 'dtune', 'dtrem', 'dspur', 'dshot', 'dric', 'dend', 'mg0', 'mg1', 'mg2', 'mg3', 'mgtail', 'door', ...[0, 1, 2, 3, 4].map((i) => 'step' + i), ...[1, 2, 3].flatMap((i) => ['breath' + i, 'creak' + i]), ...[1, 2, 3, 4, 5].map((i) => 'groan' + i), 'soft0', 'soft1', 'soft2', 'ow0', 'ow1', 'ow2', 'key', 'wrong', 'lock', 'paper', 'page', 'pen', 'glass0', 'glass1', 'chop0', 'chop1', 'plank', 'tick', 'dopen', 'dclose', 'swing', 'burn', 'boom', 'drawer', 'gen', 'scream', ...[0, 1, 2, 3, 4].map((i) => 'shoe' + i), ...['r12', 'r13', 'r14', 'r15', 'w4', 'w5', 'p10', 'p11', 'h15', 'h16', 'e6', 'e7', 'z21', 'z22', 'z23', 'y41', 'y42', 'y43', 'r18', 'r19', 'r20', 'r21', 'r23', 'r24', 'r25', 'r26', 'r27', 'r28', 'r29', 'h17', 'h18', 'h19', 'h20', 'h21', 'h22', 'h23', 'h24', 'h25', 'h26', 'y40', 'r10', 'h14', 'e5', 'z20', 'r8', 'r9', 'w3', 'p9', 'h13', 'e4', 'z11', 'z12', 'z13', 'z14', 'z15', 'z16', 'z17', 'y37', 'y38', 'y39', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'y1', 'y2', 'y3', 'y4', 'k1', 'a9', 'a10', 'a11', 'y5', 'y6', 'y7', 'c1', 'c2', 'c3', 'c4', 'k2', 'k3', 'k4', 'k5', 'a12', 'a13', 'a14', 'a16', 'a17', 'a18', 'a19', 'a20', 'a21', 'a22', 'a23', 'a24', 'a25', 'y13', 'y14', 'y15', 'y16', 'y17', 'y18', 'k6', 'k7', 'h1', 'h2', 'h3', 'h4', 'h5', 'a26', 'a27', 'a28', 'y19', 'y20', 'y21', 'y22', 'y23', 'k8', 'k9', 'k10', 'k11', 'a29', 'a30', 'z1', 'z2', 'z3', 'z4', 'z5', 'y24', 'y25', 'y26', 'y27', 'y28', 'e1', 'e2', 'y33', 'y34', 'y35', 'c6', 'k0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'd1', 'd2', 'y36', 'y29', 'y30', 'y31', 'y32', 'z6', 'z7', 'z9', 'z10', 'c5', 'k12', 'w1', 'h6', 'h7', 'h8', 'h9', 'h11', 'y8', 'y9', 'y10', 'y11', 'y12', 'm1', 'm2', 'm3', 'm4', 'm5', 'r32', 'r34', 'r35', 'r36', 'r37', 'r38', 'r39', 'r40', 'h27', 'h28', 'h29', 'y46', 'y47', 'y48', 'y49', 'y50', 'y51', 'z25', 'z26', 'z27', 'z28', 'r43', 'y52', 'y53', 'a34', 'a35', 'm6', 'm7', 'm8', 'k13', 'k14', 'y54', 'z30', 'z31', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'x1', 'x2', 'x3', 'x4', 'a32', 'a33', 'd4', 'd5', 'd6', 'd7', 'r41', 'r42', 'c7', 'c8', 'c9', 'c10', 'c11', 'c12', 'c13', 'c14', 'c15', 'c16'].map((x) => 'v_' + x)];
async function boot(): Promise<void> {
  const go = $('go') as HTMLButtonElement; let n = 0; const tot = 10, st = <X>(p: Promise<X>) => p.then((x) => { go.textContent = `載入中 ${Math.round((++n / tot) * 100)}%`; return x; });
  const [l, wk, ht, su, wo, gu, bo, chr, g2] = await Promise.all([st(loadLevel(scale.lm, scale.v, 12, scale.d * 0.82)), ...['worker', 'hunter', 'suit', 'woman', 'gun', 'huan', 'chair', 'gun2'].map((m) => st(load(`./m/${m}.glb`))), st(au.preload(SND))]) as [Level, ...{ scene: THREE.Group }[]];
  lv = l; doorX = l.doorA.position.x; l.root.getObjectByName('car')!.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial && m.name !== 'tube') { const c = m.clone(); c.envMapIntensity = 0.22; (o as THREE.Mesh).material = c; } if (m?.name === 'tube') { const c = m.clone(); (o as THREE.Mesh).material = c; lampM.push(c); lampI = c.emissiveIntensity; } }); scene.add(l.root); l.root.traverse((o) => { o.renderOrder = o.parent?.name === 'shell' || o.name === 'shell' ? 2 : 1; }); const by: Record<string, THREE.Object3D> = { worker: wk.scene, suit: su.scene, woman: wo.scene }; people = { ...by }; for (const s of SEATS) crew.push(new Coworker(s, by[s.who])); hunter = new Hunter(ht.scene); chief = new Chief(bo.scene, chr.scene, au); chief.rig.crown = [0, 0.15, 0.03]; specs(chief.rig); scene.add(chief.g); chief.onHit = (big, at) => (big ? hitFrom : hitLight)(at.x, at.z); chief.onOut = () => run(beaten); chief.onStage = bossStage; chief.onLast = () => { slowT = 1.1; flash(0.35, 1); shake = 0.6; rumble(1, 1, 500); au.play('dshot', { v: 1.25, wet: 0.35 }); }; chief.tip = (t) => { tipL = t; }; chief.dust = puffAt; chief.say = (id, t) => { line(id, '桓組長', t); }; chief.onBlocked = () => { shake = Math.max(shake, 0.2); };
  cdoor = new THREE.Group(); cdoor.position.set(11.06, 0, -0.555); only12.add(cdoor); scene.updateMatrixWorld(true); cdoor.attach(l.cdoor);
  { const pm = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.5 }), k = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.10), pm); k.position.set(10.985, 1.2, -1.62); const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.03), new THREE.MeshBasicMaterial({ color: 0x0a3a1c })); sc.rotation.y = -Math.PI / 2; sc.position.set(-0.016, 0.05, 0); k.add(sc); for (let i = 0; i < 12; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.016, 0.018), new THREE.MeshStandardMaterial({ color: 0x8b8f92, roughness: 0.6 })); b.position.set(-0.017, 0.015 - Math.floor(i / 3) * 0.026, (i % 3 - 1) * 0.026); k.add(b); } only12.add(k); }
  const sheet = (x: number, y: number, z: number, a: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.002, 0.297), new THREE.MeshStandardMaterial({ color: 0xc9c2ae, roughness: 0.95, envMapIntensity: 0.3 })); m.position.set(x, y, z); m.rotation.y = a; m.receiveShadow = true; only12.add(m); return m; };
  const rec = sheet(13.28, 0.742, -1.78, 1.45), pc = cardFlat(0.18, 0.34); pc.position.set(7.95, 0.006, -8.7); pc.rotation.y = 0.6; only12.add(pc); card = pc;
  for (const [x, y, z, n, from] of [[13.42, 0.775, -2.2, 12, 23], [10.55, 0.035, -7.6, 6, 24], [8.35, 0.035, -0.75, 6, 24], [5.0, 0.035, -4.95, 6, 24], [10.4, 0.035, -3.1, 4, 24], [8.35, 0.035, -4.75, 4, 24], [8.3, 0.035, -7.9, 4, 24], [10.35, 0.035, -5.9, 4, 24], [6.6, 0.035, -4.2, 4, 24], [2.6, 0.035, -4.7, 4, 24]]) { const b = new THREE.Group(), c1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0xb5481c, roughness: 0.8, envMapIntensity: 0.3 })), c2 = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.028, 0.102), new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.9, envMapIntensity: 0.3 })); b.add(c1, c2); b.position.set(x, y, z); b.rotation.y = x * 3; b.traverse((o) => { o.castShadow = o.receiveShadow = true; }); only12.add(b); const bx = { m: b, n, from, on: n > 4, fall: 0 }; boxes.push(bx);
    uses.push({ id: 'box', at: b.position, r: 1.9, label: () => (bx.on && phase >= bx.from ? `拿釘子（${n} 發）` : null), go: () => { bx.on = false; nails += n; au.play('latch', { v: 0.7, r: 1.2 }); au.play('cloth', { v: 0.4 }); } }); }
  uses.push({ id: 'board', at: new V(10.97, 1.48, -2.35), r: 2, label: () => (phase >= 22 && phase < 24 ? '看牌子' : null), go: () => show(MEMORIAL) },
    { id: 'pad', at: new V(10.97, 1.2, -1.62), r: 1.7, label: () => (phase === 22 ? '輸入密碼' : null), go: () => keypad((c) => { const ok = c === '7480'; if (ok) doc.onClose = unlock; return ok; }) },
    { id: 'rec', at: new V(13.28, 0.76, -1.78), r: 1.8, label: () => (phase === 23 ? '看桌上的文件' : null), go: () => { au.play('page', { v: 0.7 }); show(RECORD, '', () => run(rolling)); } },
    { id: 'card', at: pc.position, r: 2.3 /* 在地上，從眼睛算起比較遠 */, label: () => (pc.visible && phase !== 24 ? '撿起紙卡' : null), go: () => { pc.visible = false; take5(12); au.play('paper', { v: 0.7 }); show(CARD(cardsN())); } },
    { id: 'sign', at: chAt, r: 1.8, label: () => (phase === 25 && co === null ? '遞出離職單' : null), go: () => run(signed) }); void rec;
  for (const s of SEATS) if (s.lit) { const f = Math.PI + s.rz, m = pl(0xaed0ff, 0.42, 2.2, s.x + Math.sin(f) * 0.55, 1.1, -s.y + Math.cos(f) * 0.55); m.decay = 1.2; }
  offM = lv.mats.filter((m) => m.name === 'off'); { const bossR = new Rig(bo.scene); specs(bossR); only12.add(bossR.root); bossR.root.visible = false;
    const ph: PHost = { mono: (v) => mono(v), get au() { return au; }, ad: () => carAd.set('ad'), g: only12, mates: crew.map((c) => ({ rig: c.rig, home: c.pos, face: c.face, stop: () => c.typing?.stop(), turn: () => { c.turned = true; }, hide: () => { c.gone = true; c.typing?.stop(); }, back: () => { c.gone = c.turned = false; c.rig.root.position.copy(c.pos); c.rig.root.rotation.y = c.face; c.typing?.stop(); type(c); } })), boss: bossR, player, cam, get phase() { return phase; }, set phase(v) { phase = v; }, get doorGoal() { return doorGoal; }, set doorGoal(v) { doorGoal = v; }, get shake() { return shake; }, set shake(v) { shake = v; }, get carry() { return carry; }, set carry(v) { carry = v; }, get fru() { return fru; }, line: (a, b, c, d) => (a ? line(a, b, c, d) : (say(b, c, 2.2), 0)), goal: (t, d) => goal(t, d), run: (g) => run(g), gate: (s) => { gate.shut = s; }, office: (o) => { gate.office = !o; au.play('latch', { v: 0.8, at: { x: 11, y: 2.2, z: -4.5 } }); au.play('slide', { v: 0.8, r: 0.8, at: { x: 11, y: 1.2, z: -4.5 }, delay: 0.15 }); }, hum: (v) => hum.set(v), intro: () => intro(), mute: () => { for (const c of crew) c.typing?.stop(); } }; pro = new Prologue(ph); }
  body = new Rig(wk.scene, { shadow: false }); body.root.scale.setScalar(FP); scene.add(body.root); { // 壓縮過的模型節點自己帶縮放和位移：外面包一層乾淨的群組，手的位置才能用公尺算
    const wrap = (n: string) => { const g = new THREE.Group(); g.name = n + '_held'; g.add(gu.scene.getObjectByName(n)!); return g; }; gun = wrap('gun'); tor = wrap('torch'); gunSrc = g2.scene.getObjectByName('gun2')!; { const b = new THREE.Group(); b.add(g2.scene.getObjectByName('bag')!); people.bag = b; } gunA = gun; gun = new THREE.Group(); gun.add(gunA); { strip = new THREE.Group(); strip.name = 'strip'; const bar = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.125), new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.7, roughness: 0.4 })); bar.position.set(0, -0.012, 0.125); strip.add(bar); for (let i = 0; i < MAG; i++) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.056, 6), new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.95, roughness: 0.25 })); q.position.set(0, -0.022, 0.175 - i * 0.02); q.rotation.x = 0.18; pins.push(q); strip.add(q); } strip.rotation.x = 0.10; gunA.add(strip); } gunB = heavyModel(); slug = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.062, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.5 })); slug.visible = false; gunB.add(slug); gunB.visible = false; gun.add(gunB); gunC = rapidModel(); drumC = gunC.getObjectByName('drum')!; drumY = drumC.position.y; gunC.visible = false; spark.position.set(0, 0.026, 0.352); gunC.add(spark); gun.add(gunC); } for (const o of [gun, tor]) { cam.add(o); o.traverse((x) => { x.castShadow = false; x.frustumCulled = false; }); } gun.visible = false;
  cam.add(phone.obj); const gp = gunA.clone(); pickGun = gp; gp.visible = true; gp.position.set(0.55, 0.535, -8.32); gp.rotation.set(0, 0.8, Math.PI / 2); only12.add(gp); au.occluded = (x, y, z) => !sees({ x, y: Math.max(y, 0.9), z }, cam.position);
  uses.push({ id: 'clock', at: new V(14, 1.4, -5.3), r: 1.7, label: () => ((phase >= 1 && !punched) || phase === 21 ? '打卡' : null), go: () => { if (phase === 21) { phase = 21.5; au.play('punch', { v: 1 }); au.play('ding', { v: 0.35, r: 1.5, delay: 0.45 }); line('k3', '打卡鐘', '打卡成功。現在時間 18:00，加班中。'); goal(''); run(emptied); return; } punched = true; au.play('punch', { v: 1 }); au.play('ding', { v: 0.35, r: 1.5, delay: 0.45 }); line('k1', '打卡鐘', '打卡成功。現在時間 18:00，加班開始。'); goal(''); run(afterPunch); } },
    { id: 'gun', at: new V(0.55, 0.55, -8.32), r: 1.9, label: () => (hasGun ? null : '拿起釘槍'), go: () => { hasGun = true; nails = 6; fillMag(); drawT = 0; gp.visible = false; au.play('latch', { v: 0.9 }); au.play('cloth', { v: 0.6 }); run(onGun); } },
    { id: 'power', at: new V(0.13, 1.45, -6.55), r: 1.7, label: () => (leverUp || !punched ? null : '推上總開關'), go: () => { if (!hasGun) { line('y3', Y, '推下去一定很大聲……先找個能防身的東西。'); goal('在附近找能防身的東西', false); return; } run(onPower); } },
    { id: 'lift', at: new V(19.9, 1.15, -4.5), r: 1.6, label: () => (phase !== 6 && phase !== 7 && !(phase === 20 && !liftAsk) ? '按電梯' : null), go: () => { if (liftAsk) { au.play('latch', { v: 0.5, r: 1.3 }); run(refused); return; } au.play('latch', { v: 0.5, r: 1.3 }); line('y4', Y, '沒有反應。'); } });
  menuCam(0); scene.updateMatrixWorld(true); { const ct = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), cc = new THREE.CubeCamera(0.1, 30, ct); cc.position.set(5.2, 1.5, -4.5); const fg = scene.fog; scene.fog = null; cc.update(renderer, scene); scene.fog = fg; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromCubemap(ct.texture).texture; scene.environmentIntensity = 0.55; ct.dispose(); }
  await ready(); refit(true); $('cover').classList.add('off'); setTimeout(() => $('cover').remove(), 1400); go.disabled = false; go.textContent = '開始'; requestAnimationFrame(frame);
  const begin = async (d?: Save, skip = DBG && !/prologue/.test(location.search)) => { if (!d && TRY) d = { v: 1, phase: HUT ? 24 : PJT ? 104 : L3 ? 304 : /[?&]end\b/.test(location.search) ? 604 : /[?&]boss\b/.test(location.search) ? 602 : 601, x: HUT ? 12 : PJT ? 10.4 : L3 ? 16.9 : SOLO ? -65.68 : -40, z: HUT ? -1 : PJT ? -8.2 : L3 ? -3.2 : SOLO ? -34.34 : -14, yaw: HUT ? Math.PI / 2 : PJT ? 0 : L3 ? -1.5708 : SOLO ? 1.2566 : 0, pitch: 0, crouch: false, torch: true, gun: true, nails: HUT ? 18 : PJT ? 18 : 12, boxes: [], cards: HUT ? 0 : 5, f9: { card: true, side: !!SOLO || /[?&](boss|end)\b/.test(location.search), boxes: [], round: 0 }, heavy: HUT ? undefined : 4, got: HUT ? [] : [12, 9, 7, 4, 2], place: '', at: 0, time: 0, img: '' }; go.disabled = true; $('menu').style.display = 'none'; document.body.classList.add('on'); settle(); refit(true); $('black').style.transition = 'none'; $('black').style.opacity = '1'; if (inp.dev === 'pad') { padPlay = true; document.body.style.cursor = 'none'; } else lock(); await au.start(); if (inp.dev === 'pad') setTimeout(() => { if (au.ctx.state === 'suspended' && !paused) toast('瀏覽器先把聲音擋住了。點一下滑鼠或按一下鍵盤，聲音就會出來', 9); }, 1200); hum = au.hum(); hum.set(0.5); T = playT = 0; if (d && d.phase >= 100) { $('sub').innerHTML = '載入中'; $('sub').style.opacity = '1'; await loadFloor(floorOf(d.phase)); $('sub').style.opacity = '0'; } playing = true; last = performance.now(); if (!d || d.phase < 100) setTimeout(() => void loadFloor(9).catch(() => {}), 9000); if (d) applySave(d); else { for (const c of crew) type(c); setTimeout(() => ($('black').style.transition = ''), 50); if (skip) run(intro); else { days = 0; try { localStorage.removeItem('xy_real_days'); } catch { /* 沒關係 */ } proOn = true; carLight = 0.7; torchLock = true; torchOn = false; got.clear(); cardB = cardU = 0; pro.reset(true); yaw = 0.95; pitch = -0.30; hum.set(0.35); try { localStorage.setItem('xy_real_pro', '1'); } catch { /* 沒關係 */ } setTimeout(() => ($('black').style.opacity = '0'), 400); run(() => pro.start()); } } };
  const menu = () => { const b = read(), any = b.auto || b.slots.some(Boolean), last1 = [b.auto, ...b.slots].filter((x): x is Save => !!x).sort((x, y) => y.at - x.at)[0]; $('cont').style.display = $('mload').style.display = any ? '' : 'none'; if (last1) { $('cont').textContent = `繼續　${last1.place}`; $('cont').onclick = () => void begin(last1); go.textContent = '新遊戲'; } else go.textContent = '開始'; }; menu();
  { let p = false; try { p = !!localStorage.getItem('xy_real_pro'); } catch { /* 沒關係 */ } $('mskip').style.display = p ? '' : 'none'; $('mskip').onclick = () => void begin(undefined, true); } $('mload').onclick = () => panel('load', { load: (d) => void begin(d), back: menu }); go.onclick = () => void begin(); $('again').onclick = () => location.reload(); $('after').onclick = () => { $('end').style.display = 'none'; tale(au, () => { $('end').style.display = 'flex'; }); }; $('black').style.opacity = '0';
  if (DBG) (window as unknown as Record<string, unknown>).__g = { poll, inp, forget, floors, uses9, cuts, scares, rig: () => body, comp, bloom, rt, lv: () => lv, resize, body: () => body.root, player, hunter: () => hunter, crew, cam, torch, f9: () => fx, load9: () => loadFloor(9), loadFloor, fl9: () => fn === 9, fn: () => fn, people: () => people, hands: (v: boolean) => { tor.visible = gun.visible = v; }, heavy: () => heavy, wep: () => wep, rapid: () => rapid, magC: () => magC, fire: (v: boolean) => { fireOn = v; }, wound: () => wound, warp: (n: number, ph: number, x: number, z: number, y: number) => run(() => warp(n, ph, x, z, y)), rinfo: () => { const i = renderer.info.render, r = [i.calls, i.triangles]; renderer.info.autoReset = false; renderer.info.reset(); return r; }, scene_: scene, snap, noSave, applySave, flushAuto, tickAuto, die: () => { wound = 5; safe = 0; hitFrom(player.p.x + 0.3, player.p.z); }, dream: () => !!dream, pause, chief: () => chief, bossAt: () => bossAt, tick, doc, typeKey, boxes, co: () => co === null, jump: (n: number) => { co = null; punched = hasGun = true; nails = Math.max(nails, 6); drawT = 1; if (n === 5) { phase = 5; goal('回到電梯'); } if (n === 23) { for (const c of crew) { c.gone = true; c.rig.root.visible = false; } gate.office = false; phase = 22; unlock(); } }, render: () => { renderer.shadowMap.needsUpdate = true; comp.render(0.016); }, stop: () => { stopLoop = true; }, set: (o: Record<string, number>) => { if ('yaw' in o) yaw = o.yaw; if ('pitch' in o) pitch = o.pitch; if ('crouch' in o) crouchTog = !!o.crouch; if ('torch' in o) torchOn = !!o.torch; if ('ads' in o) key.ads = !!o.ads; if ('nails' in o) { nails = o.nails; fillMag(); } if ('expo' in o) fin.uniforms.expo.value = o.expo; }, press: (k: string) => hit.add(k), key, phone, st: () => ({ yaw, paused, free, phase, phone: phone.st, hasGun, nails, mag, shell, rl, gone, punched, ringing, fear, goal: task, mode: hunter.mode, hp: hunter.hp, x: hunter.x, z: hunter.z, doorT }), info: renderer.info, scene, renderer };
}
boot().catch((e) => { console.error(e); $('go').textContent = '載入失敗，請重新整理'; });
