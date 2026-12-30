// 存檔：自動存檔只留最新一筆、手動 10 格，放在瀏覽器裡（localStorage）
/** 每一層自己要記的東西 */
export interface Extra { axe?: boolean; card: boolean; side?: boolean; boxes: boolean[]; round?: number; ammo?: number; boss?: number }
export interface Save { v: 1; phase: number; x: number; z: number; yaw: number; pitch: number; crouch: boolean; torch: boolean; gun: boolean; nails: number; boxes: boolean[]; cards: number; f9?: Extra; heavy?: number; mag?: number; shell?: number; got?: number[]; chief?: [number, number, number]; /** 桓組長打到第幾段 */ stage?: number; place: string; at: number; time: number; img: string; /** 定時存的（不是走到重要地方存的） */ tick?: boolean }
type Book = { auto: Save | null; slots: (Save | null)[] };
const KEY = 'xy_real_save', N = 10;
const PH = [1, 2, 20, 21, 22, 23, 24, 25, 26, 101, 102, 103, 104, 105, 106, 201, 202, 203, 204, 205, 206, 301, 302, 303, 304, 401, 402, 403, 404, 405, 406, 501, 502, 503, 601, 602, 603, 604];
const ok = (s: unknown): Save | null => { const d = s as Save | null; return d && d.v === 1 && PH.includes(d.phase) && [d.x, d.z, d.yaw, d.nails, d.time, d.at].every(Number.isFinite) && Array.isArray(d.boxes) ? d : null; };
export function read(): Book { try { const b = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Book>; return { auto: ok(b.auto), slots: Array.from({ length: N }, (_, i) => ok(b.slots?.[i])) }; } catch { return { auto: null, slots: Array(N).fill(null) }; } }
const write = (b: Book): boolean => { try { localStorage.setItem(KEY, JSON.stringify(b)); return true; } catch { return false; } };
export const saveAuto = (s: Save): boolean => { const b = read(); b.auto = s; return write(b); };
export const saveSlot = (i: number, s: Save | null): boolean => { const b = read(); b.slots[i] = s; return write(b); };

const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
const when = (t: number) => { const d = new Date(t); return `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = '', x = '') => { const e = document.createElement(t); e.className = c; e.textContent = x; return e; };
/** 存檔／讀檔畫面。make 回傳 null 代表現在不能存 */
export function panel(mode: 'save' | 'load', o: { make?: () => Save | null; load?: (s: Save) => void; back: () => void }): void {
  const box = document.getElementById('saves')!; let armed: HTMLButtonElement | null = null, msg = ''; box.style.display = 'flex';
  const shut = () => { box.style.display = 'none'; removeEventListener('keydown', esc, true); }, esc = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.stopPropagation(); shut(); o.back(); } }; addEventListener('keydown', esc, true);
  /** 會蓋掉或刪掉東西的，要按兩次 */
  const twice = (b: HTMLButtonElement, t: string, f: () => void) => { b.onclick = (e) => { e.stopPropagation(); if (armed === b) { armed = null; f(); return; } if (armed) { armed.classList.remove('arm'); armed.textContent = armed.dataset.t!; } armed = b; b.dataset.t = b.textContent!; b.textContent = t; b.classList.add('arm'); }; };
  const draw = () => {
    armed = null; box.replaceChildren(el('h2', '', mode === 'save' ? '存檔' : '讀取存檔')); const book = read(), list = el('div', 'list');
    const row = (name: string, s: Save | null, i: number) => {
      const r = el('div', 'row' + (s ? '' : ' none')); if (s?.img.startsWith('data:image/')) { const m = el('img'); m.src = s.img; m.alt = ''; r.append(m); } else r.append(el('div', 'ph'));
      const t = el('div', 'tx'); t.append(el('b', '', name + (s ? `　${s.place}` : '　空的')), el('span', '', s ? `${when(s.at)}　遊玩 ${two(s.time / 60)}:${two(s.time % 60)}　${s.gun ? `釘 ${s.nails}` : ''}` : ' ')); r.append(t);
      if (mode === 'save') { const b = el('button', '', s ? '覆蓋' : '存在這裡'), f = () => { const d = o.make!(); msg = !d ? '現在不能存檔。' : saveSlot(i, d) ? `已存到 ${name}。` : '存不進去：瀏覽器不允許這個網頁存資料（無痕模式常見）。'; draw(); }; if (s) twice(b, '確定覆蓋？', f); else b.onclick = f; r.append(b); }
      else if (s) { const b = el('button', '', '讀取'); b.onclick = () => { shut(); o.load!(s); }; r.append(b); }
      if (s && i >= 0) { const d = el('button', 'del', '刪除'); twice(d, '確定刪除？', () => { msg = saveSlot(i, null) ? `已刪除 ${name}。` : '刪不掉，請再試一次。'; draw(); }); r.append(d); } list.append(r);
    };
    if (mode === 'load') row('自動存檔', book.auto, -1); book.slots.forEach((s, i) => row(`存檔 ${i + 1}`, s, i));
    const b = el('button', 'go', '返回'); b.onclick = () => { shut(); o.back(); }; box.append(list, el('p', '', msg || '存檔放在這台裝置的瀏覽器裡，清除瀏覽資料會一起刪掉。'), b);
  }; draw();
}
