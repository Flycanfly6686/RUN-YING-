// 操作：鍵盤滑鼠、手機觸控、Xbox 類手把共用同一套。遊戲只認得鍵盤的按鍵代碼，觸控和手把都換成那些代碼
export type Dev = 'kb' | 'touch' | 'pad';
type Act = 'fire' | 'aim' | 'use' | 'reload' | 'crouch' | 'run' | 'torch' | 'next' | 'w1' | 'w2' | 'w3';
/** 主程式要給的東西 */
export interface Ctl {
  hit: Set<string>; key: Record<string, boolean>; jx: { x: number; y: number }; look(dx: number, dy: number): void; /** 現在看多快（弧度／像素），瞄準時比較慢 */ rate(): number;
  playing(): boolean; paused(): boolean; pause(): void; crouch(on?: boolean): void; fire(on: boolean): void; ads(): number; /** 手機的自動開槍：按一下開、再按一下關 */ auto(): void; /** 手機正在瞄準：左搖桿改成控制視角 */ aiming(): boolean;
  /** 文件打開了沒：0 沒有、1 一般、2 密碼鎖、3 要選同意 */ paper(): 0 | 1 | 2 | 3; /** 人資長正在問是或否 */ asked(): boolean; opt(): { psens: number; rumble: boolean };
}
const $ = (i: string) => document.getElementById(i)!;

// ───────────── 按鍵名稱：文字裡寫 {use}、{crouch}…，顯示時換成現在這種操作方式的說法 ─────────────
export const inp = { dev: 'kb' as Dev, /** 快跑（手把按一下就一直跑，放開搖桿才停） */ run: false, mx: 0, my: 0 };
const PADN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', '左搖桿', '右搖桿', '十字鍵上', '十字鍵下', '十字鍵左', '十字鍵右'];
const DEF: Record<Act, number> = { fire: 7, aim: 6, use: 0, reload: 2, crouch: 1, run: 10, torch: 4, next: 3, w1: 14, w2: 12, w3: 15 };
const NAME: [Act, string][] = [['fire', '開槍'], ['aim', '瞄準'], ['use', '互動、拿東西'], ['reload', '裝彈'], ['crouch', '蹲下、站起來'], ['run', '快跑'], ['torch', '手電筒'], ['next', '換下一把武器'], ['w1', '釘槍'], ['w2', '火藥擊釘器'], ['w3', '連發釘槍']];
let bind: Record<Act, number> = { ...DEF };
try { const v = JSON.parse(localStorage.getItem('xy_real_pad') ?? '{}') as Record<string, unknown>, b = { ...DEF }; for (const k of Object.keys(DEF) as Act[]) { const n = v[k]; if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 16 && n !== 9) b[k] = n; } if (new Set(Object.values(b)).size === Object.keys(b).length) bind = b; } catch { /* 用預設 */ }
const cap = (t: string, n = -1) => `<kbd class="kc${n >= 0 && n < 4 ? ' p' + PADN[n] : ''}">${t}</kbd>`, pcap = (n: number) => cap(PADN[n], n), pa = (a: Act) => pcap(bind[a]);
const LAB: Record<string, [() => string, string, () => string]> = {
  use: [() => cap('E'), '「互動」', () => pa('use')], fire: [() => '左鍵', '「開槍」', () => pa('fire')], crouch: [() => `按 ${cap('C')} 蹲下`, '點「蹲下」', () => `按 ${pa('crouch')} 蹲下`], run: [() => `按住 ${cap('Shift')} `, '搖桿推到底', () => `按一下${pa('run')}`],
  reload: [() => `按 ${cap('R')} 裝彈`, '點「裝彈」', () => `按 ${pa('reload')} 裝彈`], yn: [() => `按 ${cap('Y')} 或 ${cap('N')}`, '點「是」或「否」', () => `按 ${pcap(2)}（是）或 ${pcap(1)}（否）`], yes: [() => cap('Y'), '', () => pcap(2)], no: [() => cap('N'), '', () => pcap(1)],
  skip: [() => '', '', () => pcap(1)], shut: [() => cap('E'), '點一下', () => pa('use')], back: [() => cap('E'), '點這裡', () => pcap(1)], 1: [() => '1 ', '', () => ''], 2: [() => '2 ', '', () => ''], 3: [() => '3 ', '', () => ''],
};
const lab = (k: string) => { const l = LAB[k]; return !l ? '' : inp.dev === 'touch' ? l[1] : l[inp.dev === 'pad' ? 2 : 0](); };
/** 把 {use} 這種記號換成按鍵名稱。包一層 span，換操作方式時已經在畫面上的字也會跟著改 */
export const kt = (t: string) => t.replace(/\{(\w+)\}/g, (_, k: string) => `<span data-p="${k}">${lab(k)}</span>`);
const relabel = () => { document.querySelectorAll<HTMLElement>('[data-p]').forEach((e) => { e.innerHTML = lab(e.dataset.p!); }); };
export const onDev: (() => void)[] = [];
export function setDev(d: Dev): void { if (d === inp.dev) return; inp.dev = d; for (const k of ['kb', 'touch', 'pad']) document.body.classList.toggle('d-' + k, k === d); if (d !== 'pad') { mark(null); inp.mx = inp.my = 0; inp.run = false; } relabel(); for (const f of onDev) f(); }

let toastT = 0; export const toast = (t: string, s = 3) => { const e = $('toast'); e.innerHTML = t; e.style.opacity = '1'; clearTimeout(toastT); toastT = window.setTimeout(() => { e.style.opacity = '0'; }, s * 1000); };

// ───────────── 手把 ─────────────
const sk = { x: 0, y: 0 };   // 手機左搖桿現在推到哪裡
let gp: Gamepad | null = null, C: Ctl; const was: boolean[] = Array(17).fill(false), now: boolean[] = Array(17).fill(false); let boost = 0, slow = 1, repT = 0, repD = '';
const scan = (): Gamepad | null => { let L: (Gamepad | null)[] = []; try { L = [...(navigator.getGamepads?.() ?? [])]; } catch { return null; } const ok = L.filter((g): g is Gamepad => !!g && g.connected && g.mapping === 'standard'), cur = ok.find((g) => g.index === gp?.index); return ok.find((g) => g !== cur && g.buttons.some((b) => b.pressed)) ?? cur ?? ok[0] ?? null; };
const dz = (x: number, y: number, d: number): [number, number, number] => { const l = Math.hypot(x, y); if (l < d) return [0, 0, 0]; const k = Math.min(1, (l - d) / (0.95 - d)); return [x / l, y / l, k]; };
const edge = (n: number) => now[n] && !was[n], off = (n: number) => !now[n] && was[n];
/** 輔助瞄準：準心在敵人附近時轉慢一點（主程式每格算好） */
export const ease = (k: number) => { slow = k; };
/** 手把震動；手機只在被打到時震一下（small＝不算被打到） */
export function rumble(strong: number, weak: number, ms: number, small = false): void {
  if (!C?.opt().rumble) return; if (inp.dev === 'touch') { if (!small) { try { navigator.vibrate?.(Math.min(220, ms)); } catch { /* 不支援 */ } } return; } if (inp.dev !== 'pad' || !gp) return;
  try { void (gp as Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }).vibrationActuator?.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => {}); } catch { /* 不支援 */ }
}
const CODE: Partial<Record<Act, string>> = { use: 'KeyE', reload: 'KeyR', torch: 'KeyF', next: 'KeyQ', w1: 'Digit1', w2: 'Digit2', w3: 'Digit3' };
function game(dt: number, ax: readonly number[]): void {
  const [lx, ly, lk] = dz(ax[0], ax[1], 0.2), [rx, ry, rk] = dz(ax[2], ax[3], 0.13), paper = C.paper(), ask = paper === 3 || C.asked();
  if (inp.dev === 'pad') {
    inp.mx = lx * lk; inp.my = ly * lk; if (lk < 0.35) inp.run = false;
    boost = rk > 0.97 ? Math.min(1, boost + dt * 2.6) : 0; const v = rk ** 1.9 * (2.7 + boost * 1.7) * (C.opt().psens / 100) * (1 - C.ads() * 0.45) * slow * dt / C.rate(); if (rk > 0) C.look(rx * v, ry * v * 0.62);
  }
  if (edge(9)) { C.pause(); return; }
  if (ask) { if (edge(2)) C.hit.add('KeyY'); if (edge(1)) C.hit.add('KeyN'); }
  if (paper === 2) { nav(dt, ax, $('doc')); if (edge(1)) C.hit.add('KeyE'); return; } if (paper === 1 && edge(1)) { C.hit.add('KeyE'); return; }
  for (const [a] of NAME) {
    const n = bind[a], on = edge(n), up = off(n); if (!on && !up) continue; if (on && ask && (n === 1 || n === 2)) continue; const c = CODE[a];
    if (c) { if (on) C.hit.add(c); C.key[c] = on; } else if (a === 'fire') { if (on) C.hit.add('fire'); C.fire(on); } else if (a === 'aim') C.key.ads = on; else if (a === 'crouch') { if (on && !paper) C.crouch(); } else if (a === 'run' && on) { inp.run = !inp.run; if (inp.run) C.crouch(false); }
  }
}
export function poll(dt: number): void {
  if (inp.dev === 'touch') { const aim = C.aiming(), k = Math.hypot(sk.x, sk.y); C.jx.x = aim ? 0 : sk.x; C.jx.y = aim ? 0 : sk.y; if (aim && k > 0 && !C.paused()) { const v = k ** 0.7 * 2.1 * slow * dt / 0.0021; C.look(sk.x * v, sk.y * v * 0.7); } }
  gp = scan(); if (!gp) { if (inp.dev === 'pad') { if (C.playing() && !C.paused()) { C.pause(); $('pmsg').textContent = '手把斷線了。重新接上，或用滑鼠按「繼續遊戲」。'; } inp.mx = inp.my = 0; inp.run = false; } now.fill(false); was.fill(false); return; }
  let any = false; for (let i = 0; i < 17; i++) { const b = gp.buttons[i]; now[i] = !!b && (b.pressed || b.value > (i === 6 || i === 7 ? 0.3 : 0.5)); if (now[i] && !was[i]) any = true; }
  const ax = [0, 1, 2, 3].map((i) => gp!.axes[i] ?? 0); if (any || Math.hypot(ax[0], ax[1]) > 0.5 || Math.hypot(ax[2], ax[3]) > 0.5) setDev('pad');
  if (wait) grab(); else if (C.playing() && !C.paused()) game(dt, ax); else { inp.mx = inp.my = 0; nav(dt, ax, layer()); }
  for (let i = 0; i < 17; i++) was[i] = now[i];
}
addEventListener('gamepadconnected', (e) => { const g = (e as GamepadEvent).gamepad; if (g.mapping === 'standard') toast('手把已連接。按鍵可以在「設定」裡改'); else toast('這支手把不支援，請用 Xbox 類的手把（XInput）', 6); });

// ───────────── 用手把選選單 ─────────────
const LAY = ['keys', 'saves', 'sets', 'tale', 'pause', 'end', 'menu'];
const layer = (): HTMLElement | null => { for (const i of LAY) { const e = $(i); if (getComputedStyle(e).display !== 'none') return e; } return null; };
let sel: HTMLElement | null = null, selN = 0, lay: HTMLElement | null = null;
const mark = (e: HTMLElement | null) => { if (e === sel) return; sel?.classList.remove('sel'); sel = e; e?.classList.add('sel'); e?.scrollIntoView({ block: 'nearest' }); };
function nav(dt: number, ax: readonly number[], L: HTMLElement | null): void {
  if (inp.dev !== 'pad') return; if (!L) { mark(null); lay = null; return; }
  const it = [...L.querySelectorAll<HTMLElement>('button,input')].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null || (L.id === 'tale' && e.tagName === 'BUTTON'));
  const fresh = !sel || L !== lay; if (L !== lay) { lay = L; selN = 0; mark(null); repD = ''; } if (L.id === 'tale') mark(null); else if (!sel || !it.includes(sel)) { const c = L.id === 'menu' ? it.find((e) => e.id === 'cont') ?? it.find((e) => e.id === 'go') : null; mark(c ?? it[Math.min(selN, it.length - 1)] ?? null); } if (sel) selN = it.indexOf(sel);
  const [lx, ly, lk] = dz(ax[0], ax[1], 0.5), sx = lk > 0 ? lx : 0, sy = lk > 0 ? ly : 0, d = now[12] || sy < -0.7 ? 'u' : now[13] || sy > 0.7 ? 'd' : now[14] || sx < -0.7 ? 'l' : now[15] || sx > 0.7 ? 'r' : '';
  let go = ''; if (fresh) repD = d, repT = 0.42; else if (d !== repD) { repD = d; repT = 0.42; go = d; } else if (d && (repT -= dt) < 0) { repT = 0.11; go = d; }
  if (go && sel) {
    const r = sel as HTMLInputElement; if (r.tagName === 'INPUT' && r.type === 'range' && (go === 'l' || go === 'r')) { r[go === 'l' ? 'stepDown' : 'stepUp'](); r.dispatchEvent(new Event('input')); }
    else { const c = (e: HTMLElement) => { const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, [x0, y0] = c(sel), s = go === 'u' || go === 'l' ? -1 : 1, v = go === 'u' || go === 'd'; let b: HTMLElement | null = null, bs = 1e9; for (const e of it) { if (e === sel) continue; const [x, y] = c(e), a = (v ? y - y0 : x - x0) * s, o = Math.abs(v ? x - x0 : y - y0); if (a < 6 || (!v && o > 14)) continue; const k = a + o * (v ? 0.35 : 2); if (k < bs) { bs = k; b = e; } } if (b) mark(b); }
  }
  if (edge(0)) { if (L.id === 'tale') L.click(); else if (sel && !(sel instanceof HTMLInputElement && sel.type === 'range')) sel.click(); }
  else if (edge(1) || edge(9)) { const b = { keys: '#kback', saves: '.go', sets: '#sback', tale: '.go', pause: '#pgo' }[L.id]; if (b) L.querySelector<HTMLElement>(b)?.click(); }
}

// ───────────── 改手把按鍵 ─────────────
let wait: Act | null = null, kmsg = '';
const draw = () => { $('klist').innerHTML = NAME.map(([a, t]) => `<button class="kr" data-a="${a}"><span>${t}</span>${wait === a ? '<em>按手把上的鍵…</em>' : pa(a)}</button>`).join(''); $('kmsg').textContent = kmsg || (gp || scan() ? '選一個動作，再按手把上想用的鍵。和別的動作重複會自動對調。' : '還沒偵測到手把。接上 Xbox 類手把，按任一個鍵就會出現。'); if (inp.dev === 'pad') mark($('klist').querySelector<HTMLElement>(`[data-a="${wait ?? lastA}"]`) ?? sel); };
let lastA: Act = 'fire';
const save = () => { try { localStorage.setItem('xy_real_pad', JSON.stringify(bind)); } catch { /* 不存也沒關係 */ } relabel(); };
/** 等玩家按一個鍵。Menu 固定是暫停，按它就是取消 */
function grab(): void {
  if (edge(9)) { wait = null; kmsg = ''; draw(); return; } for (let n = 0; n < 16; n++) if (n !== 9 && edge(n)) { const a = wait!, old = bind[a], b = (Object.keys(bind) as Act[]).find((k) => k !== a && bind[k] === n); bind[a] = n; if (b) bind[b] = old; const nm = (k: Act) => NAME.find((q) => q[0] === k)![1]; kmsg = b ? `「${nm(b)}」跟著換成 ${PADN[old]}。` : ''; wait = null; save(); draw(); return; }
}
export const keys = () => { wait = null; kmsg = ''; lastA = 'fire'; $('keys').style.display = 'flex'; draw(); };

// ───────────── 手機觸控 ─────────────
function touchUi(cv: HTMLElement): void {
  let mv = -1, lk = -1, ox = 0, oy = 0, lx = 0, ly = 0; const st = $('stk'), R = 52, home = () => { st.className = ''; st.style.left = st.style.top = ''; (st.firstChild as HTMLElement).style.transform = ''; };
  const eye = (e: PointerEvent) => { if (lk < 0) { lk = e.pointerId; lx = e.clientX; ly = e.clientY; } };
  cv.addEventListener('pointerdown', (e) => { if (!document.body.classList.contains('t')) return; if (e.clientX < innerWidth * 0.42 && mv < 0) { mv = e.pointerId; ox = e.clientX; oy = e.clientY; st.className = 'on'; st.style.left = ox + 'px'; st.style.top = oy + 'px'; } else eye(e); });
  addEventListener('pointermove', (e) => {
    if (e.pointerId === mv) { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y); if (l > R * 1.25) { const k = 1 - (R * 1.25) / l; ox += x * k; oy += y * k; x -= x * k; y -= y * k; st.style.left = ox + 'px'; st.style.top = oy + 'px'; } /* 拉太遠：搖桿跟著手指走 */ const m = Math.max(1, Math.hypot(x, y) / R); sk.x = x / R / m; sk.y = y / R / m; const f = Math.hypot(sk.x, sk.y); if (f < 0.12) sk.x = sk.y = 0; st.classList.toggle('run', f > 0.96); (st.firstChild as HTMLElement).style.transform = `translate(${(x / R / m) * 34}px,${(y / R / m) * 34}px)`; }
    else if (e.pointerId === lk) { C.look((e.clientX - lx) * 2.1 * slow, (e.clientY - ly) * 2.1 * slow); lx = e.clientX; ly = e.clientY; }
  });
  const held = new Map<number, HTMLElement>(), let0 = (b: HTMLElement) => { b.classList.remove('dn'); if (b.dataset.k === 'fire') C.fire(false); if (b.dataset.k === 'use') C.key.KeyE = false; };
  const up = (e: PointerEvent) => { if (e.pointerId === mv) { mv = -1; sk.x = sk.y = C.jx.x = C.jx.y = 0; home(); } if (e.pointerId === lk) lk = -1; const b = held.get(e.pointerId); if (b) { held.delete(e.pointerId); let0(b); } }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('blur', () => { mv = lk = -1; sk.x = sk.y = C.jx.x = C.jx.y = 0; home(); held.forEach(let0); held.clear(); });
  document.querySelectorAll<HTMLElement>('.tb').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (!C.playing() || C.paused()) return; const k = b.dataset.k!; if (k === 'pause') { C.pause(); return; } b.classList.add('dn'); held.set(e.pointerId, b); eye(e);   // 按著按鈕也能拖曳轉頭，才能邊開槍邊瞄
    if (k === 'fire') { C.hit.add('fire'); C.fire(true); } else if (k === 'use') { C.hit.add('KeyE'); C.key.KeyE = true; } else if (k === 'crouch') C.crouch(); else if (k === 'aim') C.key.ads = !C.key.ads; else if (k === 'auto') C.auto(); else C.hit.add(k);
  }));
  $('act').addEventListener('pointerdown', () => { if (inp.dev === 'touch') C.hit.add('KeyE'); });
  { // 右上角的武器：往上滑下一把、往下滑上一把，點一下照順序換
    const w = $('wsel'); let id = -1, y0 = 0, slid = false; w.addEventListener('pointerdown', (e) => { if (!C.playing() || C.paused()) return; e.preventDefault(); id = e.pointerId; y0 = e.clientY; slid = false; w.classList.add('dn'); });
    addEventListener('pointermove', (e) => { if (e.pointerId !== id || Math.abs(e.clientY - y0) < 26) return; C.hit.add(e.clientY < y0 ? 'KeyQ' : 'prevW'); y0 = e.clientY; slid = true; });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; w.classList.remove('dn'); if (!slid && e.type === 'pointerup') C.hit.add('KeyQ'); }; addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
}
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let wl: { release(): Promise<void> } | null = null;
/** 開始玩、繼續玩時：手機全螢幕並固定橫向（iPhone 不給網頁用），螢幕不要自己關掉 */
export function settle(): void {
  const n = navigator as Navigator & { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> }; audioSession?: { type: string } }; if (inp.dev !== 'kb') void n.wakeLock?.request('screen').then((w) => { void wl?.release().catch(() => {}); wl = w; }, () => {});
  if (n.audioSession) try { n.audioSession.type = 'playback'; } catch { /* 沒關係 */ }   // iPhone 靜音鍵開著也要有聲音
  if (document.body.classList.contains('t') && !IOS && !document.fullscreenElement) void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> }).lock?.('landscape')).catch(() => {});
}
export function setup(c: Ctl, cv: HTMLElement, touch: boolean): void {
  C = c; document.body.classList.add('d-' + inp.dev); if (touch) setDev('touch'); touchUi(cv);
  // 換操作方式：最後用的是哪一種就照哪一種顯示。程式自己按的按鈕不算
  addEventListener('keydown', () => { if (wait) { wait = null; draw(); } setDev('kb'); }, true); addEventListener('pointerdown', (e) => { setDev(touch ? 'touch' : 'kb'); if (wait && !(e.target as HTMLElement).closest?.('.kr')) { wait = null; draw(); } }, true);
  $('klist').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('.kr'); if (!b) return; wait = lastA = b.dataset.a as Act; kmsg = ''; draw(); }); $('kreset').onclick = () => { bind = { ...DEF }; kmsg = '已恢復預設。'; save(); draw(); }; $('kback').onclick = () => { wait = null; $('keys').style.display = 'none'; };
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && $('keys').style.display === 'flex') { e.stopImmediatePropagation(); $('kback').click(); } }, true);
  // 文件、是非題：點一下就好
  $('doc').addEventListener('click', (e) => { const t = e.target as HTMLElement, a = t.closest<HTMLElement>('[data-a]'), n = t.closest<HTMLElement>('[data-n]'), p = C.paper(); if (n) { c.hit.add('n' + n.dataset.n); return; } if (a) C.hit.add(a.dataset.a!); else if (p === 1 || (p === 2 && t.closest('p'))) C.hit.add('KeyE'); });
  $('ask').addEventListener('pointerdown', (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (a) C.hit.add(a.dataset.a!); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && C.playing() && !C.paused() && inp.dev !== 'kb') C.pause(); }); if (touch) matchMedia('(orientation:portrait)').addEventListener('change', (e) => { if (e.matches && C.playing() && !C.paused()) C.pause(); });
  relabel();
}
