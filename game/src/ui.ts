// HTML/CSS 介面，疊在 3D 畫布上（UI 文件 §3–§17）
import { settings, saveSettings, resetSettings } from './settings';
import { sfx } from './audio';
import { VERSION } from './version';
import { isTouch } from './input';
import { ViewModel } from './viewmodel';
import { WEAPONS, type WeaponId } from './weapons';

/** 電腦版右上角按鈕的圖示（跟手機版的觸控按鈕同一套） */
const pcIc = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const PC_ICON = {
  light: pcIc('<path d="M8 3h8l-1 6H9z"/><path d="M9 9v11h6V9"/><path d="M12 13v3"/>'),
  bag: pcIc('<path d="M6 8h12l-1 13H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M9 13h6"/>'),
};

/** 背包用的武器小圖示（線條 SVG） */
const wic = (d: string) => `<svg viewBox="0 0 48 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${d}</svg>`;
const WEAPON_ICON: Partial<Record<WeaponId, string>> = {
  cutter: wic('<path d="M4 15h22l4-4H8z"/><path d="M26 15l16-6-12 2"/><path d="M10 13h6"/>'),
  keyboard: wic('<rect x="4" y="7" width="40" height="11" rx="1"/><path d="M8 11h2M13 11h2M18 11h2M23 11h2M28 11h2M33 11h2M38 11h2M12 15h22"/>'),
  umbrella: wic('<path d="M4 12h36"/><path d="M40 12c0-5 4-8 4-8M40 12c0 5 4 8 4 8"/><path d="M4 12c0-3 2-4 4-4"/>'),
  extinguisher: wic('<rect x="8" y="8" width="26" height="10" rx="5"/><path d="M34 13h6l4-4M14 8V5h8"/>'),
  golf: wic('<path d="M4 6l34 10"/><path d="M38 16l6 1-1 3-6-1z"/>'),
  stapler: wic('<path d="M4 9h30l4 3H8z"/><path d="M8 12v4h6l2 5h5l-2-5h17v-4"/>'),
  shredder: wic('<path d="M2 8h30v6H2z"/><path d="M32 9h12v4H32"/><path d="M10 14l-2 7h6l2-7M20 14v4h6"/><path d="M5 11h24"/>'),
  nailgun: wic('<rect x="10" y="4" width="20" height="9" rx="2"/><path d="M30 8h8v3h-8M38 9h6"/><path d="M16 13l-3 9h6l2-9"/><path d="M22 13v6h6v-6"/><path d="M12 7h6"/>'),
  toner: wic('<rect x="6" y="7" width="34" height="10" rx="2"/><path d="M40 10h4v4h-4M12 7v10M34 7v10"/>'),
};

export interface ShopItem {
  id: string;
  name: string;
  desc: string;
  price: number;
  state: 'buy' | 'owned' | 'poor' | 'soldout' | 'full';
  /** 分區標題（換區時插一行） */
  group?: string;
}

type MenuItem = { label: string; action: () => void; disabled?: boolean; note?: string };
/** 存檔欄位列表的一格 */
export interface SlotInfo {
  slot: number;
  used: boolean;
  floor?: string;
  when?: string;
  time?: string;
  signatures?: number;
  manual?: boolean;
}

export function w(office: string, plain: string): string {
  return settings.officeWording ? office : plain;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

export interface HudState {
  hp: number;
  maxHp?: number;
  armor: number;
  battery: number;
  flashlightOn: boolean;
  hasFlashlight: boolean;
  signatures: number;
  prompt: string | null;
  executeHint: boolean;
  hasWeapon: boolean;
  weapon: WeaponId | null;
  clip: number;
  reserve: number;
  reloading: boolean;
  pay: number;
  /** 目前槍的散布（弧度）；null＝不是槍，準星只剩一點 */
  spread?: number | null;
  /** 身上的武器（近戰欄顯示用） */
  owned?: string[];
  clipSize?: number;
  /** 動態追蹤器：x 右、y 下（-1..1，1＝25 公尺）；noise＝人資長干擾 */
  tracker?: { blips: Array<{ x: number; y: number; a: number; boss: boolean }>; noise: number };
}

export class UI {
  private screen: HTMLElement;
  private hud: HTMLElement;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private subtitleTimer = 0;
  private hintTimer = 0;
  private toastTimer = 0;
  readonly fadeEl: HTMLElement;
  touchRoot: HTMLElement;

  /** 運鏡用的上下黑邊、頭目名字 */
  private cine: HTMLElement;
  private cineTitle: HTMLElement;
  constructor(root: HTMLElement) {
    this.cine = el('div', 'cine');
    this.cine.innerHTML = '<i class="bar top"></i><i class="bar bot"></i><div class="btitle"><span class="sub"></span><span class="name"></span><span class="line"></span></div>';
    root.appendChild(this.cine);
    this.cineTitle = this.cine.querySelector<HTMLElement>('.btitle')!;
    this.hud = el('div', 'hud hidden');
    this.hud.innerHTML = `
      <div class="hidevignette"></div>
      <div class="visor"><i></i><i></i><i></i><i></i></div>
      <div class="cracks"></div>
      <div class="hud-tl">
        <div class="vitals">
          <div class="bar armor"><span class="lbl">護甲</span><div class="track"><div class="fill"></div></div><span class="num">0</span></div>
          <div class="bar hp"><span class="lbl">血量</span><div class="track"><div class="fill"></div></div><span class="num">100</span></div>
          <div class="bar battery"><span class="lbl">電量</span><div class="track"><div class="fill"></div></div><span class="num">100%</span></div>
        </div>
        <div class="stamps"><span class="lbl">離職單</span><i></i><i></i><i></i><i></i><i></i></div>
        <div class="pay hidden">加班費 <b>0</b></div>
          <div class="tasks hidden"><div class="tasks-head"></div><div class="task-done"></div><div class="task-now"><span class="task-text"></span><span class="task-dist"></span></div></div>
      </div>
      <div class="crosshair"><i></i><i></i><i></i><i></i></div>
      <div class="prompt"></div>
      <div class="exec">［E］處決</div>
      <div class="hint"></div>
      <div class="subtitle"></div>
      <div class="toast"><div class="toast-app">📱 <b></b></div><div class="toast-body"></div></div>
      <div class="stampfx">✓ 已打卡</div>
      <div class="ammo hidden">
        <div class="ammo-top"><span class="wslot">2</span><span class="wname">訂書手槍</span></div>
        <div class="ammo-row"><b class="clip">12</b><span class="res">／24</span></div>
        <div class="ticks"></div>
        <div class="melee-list"></div>
      </div>
      <div class="tracker"><canvas width="128" height="128"></canvas><span class="trk-range">25m</span></div>
      <div class="pc-keys">
        <button data-a="pause" title="暫停（Esc）">❚❚<i>Esc</i></button>
        <button data-a="flashlight" title="手電筒（F）">${PC_ICON.light}<i>F</i></button>
        <button data-a="bag" title="背包（B）">${PC_ICON.bag}<i>B</i></button>
      </div>
      <div class="paypop"></div>
      <div class="dmg"></div>
      <div class="toner"></div>
      <div class="alertbar"><span></span></div>
      <div class="bossbar hidden"><div class="boss-name"></div><div class="boss-track"><div class="boss-fill"></div></div></div>
      <div class="floorcard"><div class="fc-floor"></div><div class="fc-name"></div></div>`;
    root.appendChild(this.hud);
    // 電腦版右上角那排按鈕（跟手機版同一個位置）：顯示按鍵，滑鼠沒鎖定時也點得到
    this.hud.querySelectorAll<HTMLButtonElement>('.pc-keys button').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onHudButton?.(b.dataset.a!);
      }),
    );
    this.screen = el('div', 'screen hidden');
    root.appendChild(this.screen);
    this.fadeEl = el('div', 'fade');
    root.appendChild(this.fadeEl);
    this.touchRoot = el('div', 'touch-root hidden');
    root.appendChild(this.touchRoot);
    const rotate = el('div', 'rotate-warn', '<div>請將手機轉為橫向</div><small>Please rotate your device</small>');
    root.appendChild(rotate);
  }

  // ───────────────────── 通用 ─────────────────────
  /** 每次開新畫面都換一個新元素，舊畫面的事件監聽一起丟掉 */
  private open(cls: string, html: string): HTMLElement {
    this.closeKeys();
    const fresh = el('div', `screen ${cls}`, html);
    this.screen.replaceWith(fresh);
    this.screen = fresh;
    // 手機：開著選單、手冊、筆記、販賣機時，操控按鈕整組藏起來（不然會擋住）
    this.touchRoot?.classList.toggle('menu', cls !== 'hidden');
    document.body.classList.toggle('menu-open', cls !== 'hidden');
    return fresh;
  }

  /** 視窗右上角的 ✕，點視窗外面也一樣是返回／關閉 */
  private addClose(screen: HTMLElement, fn: () => void): void {
    if (screen.dataset.x) return;
    screen.dataset.x = '1';
    const win = screen.querySelector<HTMLElement>('.win, .paper');
    if (win) {
      const x = el('button', 'win-x', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>');
      x.setAttribute('aria-label', '關閉');
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.screen === screen) fn();
      });
      win.appendChild(x);
    }
    screen.addEventListener('click', (e) => {
      if (e.target === screen && this.screen === screen) fn();
    });
  }

  hideScreen(): void {
    this.open('hidden', '');
  }

  get screenOpen(): boolean {
    return !this.screen.classList.contains('hidden');
  }

  private closeKeys(): void {
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    this.keyHandler = null;
  }

  private bindKeys(fn: (e: KeyboardEvent) => void): void {
    this.closeKeys();
    this.keyHandler = fn;
    window.addEventListener('keydown', fn);
  }

  /** 選單：方向鍵移動、Enter 確認，選中項目有 ▶ 游標 */
  private menu(container: HTMLElement, items: MenuItem[], start = 0, onBack?: () => void): void {
    const scr = container.closest<HTMLElement>('.screen');
    if (onBack && scr) this.addClose(scr, () => {
      sfx.back();
      onBack();
    });
    const list = el('div', 'menu');
    let sel = start;
    const rows: HTMLElement[] = items.map((it, i) => {
      const r = el('button', 'item' + (it.disabled ? ' disabled' : ''), `<span class="cur">▶</span>${it.label}${it.note ? `<small>${it.note}</small>` : ''}`);
      r.addEventListener('mouseenter', () => !it.disabled && setSel(i, true));
      r.addEventListener('click', () => {
        if (it.disabled) return;
        sfx.beep();
        it.action();
      });
      list.appendChild(r);
      return r;
    });
    const setSel = (i: number, sound: boolean) => {
      if (i === sel && rows[sel].classList.contains('sel')) return;
      rows.forEach((r) => r.classList.remove('sel'));
      sel = i;
      rows[sel].classList.add('sel');
      if (sound) sfx.menuMove();
    };
    setSel(sel, false);
    container.appendChild(list);
    this.bindKeys((e) => {
      const step = (d: number) => {
        let i = sel;
        for (let k = 0; k < items.length; k++) {
          i = (i + d + items.length) % items.length;
          if (!items[i].disabled) break;
        }
        setSel(i, true);
      };
      if (e.code === 'ArrowDown' || e.code === 'KeyS') step(1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') step(-1);
      else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (!items[sel].disabled) {
          sfx.beep();
          items[sel].action();
        }
      } else if ((e.code === 'Escape' || e.code === 'Backspace') && onBack) {
        sfx.back();
        onBack();
      }
    });
  }

  // ───────────────────── 開場 ─────────────────────
  showLoading(onDone: () => void): void {
    const s = this.open('loading', `
      <div class="win">
        <div class="win-title">檔案同步 — 創AI 雲端</div>
        <div class="win-body">
          <div class="load-text">正在同步公司資料……</div>
          <div class="load-track"><div class="load-fill"></div></div>
          <div class="load-pct">0%</div>
        </div>
      </div>`);
    const fill = s.querySelector<HTMLElement>('.load-fill')!;
    const pct = s.querySelector<HTMLElement>('.load-pct')!;
    const text = s.querySelector<HTMLElement>('.load-text')!;
    let p = 0;
    let stalled = false;
    const tick = () => {
      if (p < 99) p = Math.min(99, p + 3 + Math.random() * 9);
      else if (!stalled) {
        // 彩蛋：卡在 99%，最多 1.5 秒
        stalled = true;
        setTimeout(() => {
          p = 100;
          fill.style.width = '100%';
          pct.textContent = '100%';
          text.textContent = '同步完成，歡迎加入';
          setTimeout(onDone, 700);
        }, 1100);
      }
      if (p < 100) {
        fill.style.width = `${p}%`;
        pct.textContent = `${Math.floor(p)}%`;
        if (!stalled) setTimeout(tick, 80);
      }
    };
    tick();
  }

  /** 真的在下載東西時的等待畫面（樓層檔案還沒載好） */
  showBusy(text: string): void {
    const s = this.open('loading', `
      <div class="win">
        <div class="win-title">檔案同步 — 創AI 雲端</div>
        <div class="win-body">
          <div class="load-text"></div>
          <div class="load-track"><div class="load-fill busy"></div></div>
        </div>
      </div>`);
    s.querySelector<HTMLElement>('.load-text')!.textContent = text;
  }

  showTapStart(onTap: () => void): void {
    const s = this.open('tap', `
      <div class="title-block">
        <div class="logo">小穎塊陶</div>
        <div class="logo-sub">XIAOYING, RUN</div>
      </div>
      <div class="tap-text blink">${isTouch ? '輕觸螢幕打卡' : '點擊打卡上班'}</div>
      <div class="tap-foot">
        <div>建議戴上耳機</div>
        <div>本遊戲含驚嚇與閃爍畫面，可在設定中調整</div>
        ${isTouch ? '<div>橫向遊玩效果最佳</div>' : ''}
      </div>`);
    const go = () => {
      s.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
      onTap();
    };
    s.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
  }

  showMenu(o: { hasSave: boolean; onContinue: () => void; onLoad: () => void; onNew: () => void; onSettings: () => void; onGuide: () => void; onCredits: () => void }): void {
    const s = this.open('main-menu', `
      <div class="menu-left">
        <div class="logo">小穎塊陶</div>
        <div class="logo-sub">XIAOYING, RUN</div>
      </div>
      <div class="menu-foot"><span>v${VERSION}</span></div>`);
    const items: MenuItem[] = [];
    if (o.hasSave) items.push({ label: w('回到工作崗位', '繼續遊戲'), action: o.onContinue });
    items.push({ label: w('開始上班', '開始遊戲'), action: o.onNew });
    if (o.hasSave) items.push({ label: w('調閱人事檔案', '讀取存檔'), action: o.onLoad });
    items.push({ label: w('新進員工手冊', '遊戲指引'), action: o.onGuide });
    items.push({ label: w('辦公室規章', '設定'), action: o.onSettings });
    items.push({ label: w('員工名冊', '製作資訊'), action: o.onCredits });
    this.menu(s.querySelector('.menu-left')!, items);
  }

  showConfirm(text: string, onYes: () => void, onNo: () => void, yes = '確定', no = '取消'): void {
    const s = this.open('dialog', `<div class="win"><div class="win-title">確認</div><div class="win-body"><p>${text}</p></div></div>`);
    // 確認鍵預設不選中，避免誤觸
    this.menu(s.querySelector('.win-body')!, [
      { label: no, action: onNo },
      { label: yes, action: onYes },
    ], 0, onNo);
  }

  /** 五個存檔欄位：mode＝load（讀取）／new（開新遊戲）／save（手動存檔） */
  showSlots(title: string, slots: SlotInfo[], mode: 'load' | 'new' | 'save', onPick: (slot: number) => void, onBack: () => void, activeSlot = 0): void {
    const s = this.open('dialog slots', `<div class="win wide"><div class="win-title">${title}</div><div class="win-body"></div></div>`);
    const items: MenuItem[] = slots.map((x) => {
      const head = `欄位 ${x.slot}${x.slot === activeSlot ? '<em class="slot-active">使用中</em>' : ''}`;
      if (!x.used) return { label: `${head}　<span class="slot-empty">—— 空 ——</span>`, action: () => onPick(x.slot), disabled: mode === 'load' };
      return {
        label: `${head}　<b>${x.floor}</b>${x.manual ? '<em class="slot-manual">手動</em>' : ''}`,
        note: `${x.when}　遊玩 ${x.time}　簽名 ${x.signatures}／5`,
        action: () => onPick(x.slot),
      };
    });
    items.push({ label: '返回', action: onBack });
    // 開新遊戲：游標預設在第一個空欄位（避免不小心覆蓋）
    const empty = mode === 'new' ? slots.findIndex((x) => !x.used) : -1;
    const first = empty >= 0 ? empty : Math.max(0, items.findIndex((it) => !it.disabled));
    this.menu(s.querySelector('.win-body')!, items, first, onBack);
  }

  showCredits(onBack: () => void, endings: string[] = []): void {
    const names: [string, string][] = [['A', '下班'], ['B', '被慰留'], ['C', '最後一次打卡'], ['D', '全員下班']];
    const seen = names.map(([k, n]) => (endings.includes(k) ? `<b>${k}　${n}</b>` : `${k}　？？？`)).join('　／　');
    const s = this.open('dialog', `
      <div class="win wide"><div class="win-title">${w('員工名冊', '製作資訊')}</div><div class="win-body credits">
        <p><b>小穎塊陶</b>　v${VERSION}</p>
        <p>已看過的結局：${seen}</p>
        <p>引擎：Three.js（MIT）</p>
        <p>貼圖、角色、音效：程式即時產生，未使用外部素材</p>
        <p>本作品純屬虛構，與任何真實公司、人物無關</p>
      </div></div>`);
    this.menu(s.querySelector('.win-body')!, [{ label: '返回', action: onBack }], 0, onBack);
  }

  /** 遊戲指引：「操作」「玩法」兩頁；←→／A D 換頁，↑↓ 捲動，Enter／Esc 關閉 */
  showGuide(onBack: () => void, backLabel = '返回'): void {
    const keys: [string, string][] = isTouch
      ? [
          ['移動', '左半邊螢幕：手指按哪裡，搖桿就出現在哪裡'],
          ['轉動視角', '右半螢幕滑動'],
          ['攻擊／射擊', '攻擊鈕'],
          ['自動攻擊', '開著時，準星對到敵人會自動開槍／揮砍；攻擊鈕左上方的「A」鈕開關（亮＝開）'],
          ['跳躍（跳得上桌子、紙箱）', '跳躍鈕'],
          ['蹲下（鑽通風管、塌掉的天花板；比較不容易被看到）', '蹲下鈕'],
          ['閃避', '閃避鈕（短暫無敵）'],
          ['手電筒', '手電筒鈕'],
          ['互動・打卡・看筆記', '能互動時，畫面中間會跳出手掌鈕'],
          ['處決', '敵人「當機」時，畫面中間跳出紅色骷髏鈕'],
          ['換彈', '換彈鈕'],
          ['切換武器', '點右上角的武器面板'],
          ['背包（選要帶的武器）', '右上角背包鈕'],
          ['暫停', '右上角 ❚❚'],
        ]
      : [
          ['移動', 'W A S D／方向鍵'],
          ['轉動視角', '滑鼠'],
          ['攻擊／射擊', '左鍵'],
          ['跳躍（跳得上桌子、紙箱）', '空白鍵'],
          ['蹲下（鑽通風管、塌掉的天花板；比較不容易被看到）', '按住 C'],
          ['閃避', 'Shift（短暫無敵）'],
          ['手電筒', 'F／L'],
          ['互動・打卡・看筆記・躲櫃子', 'E'],
          ['處決', 'E（敵人「當機」時，優先於互動）'],
          ['換彈', 'R'],
          ['切換武器', 'Q／數字鍵 1–5'],
          ['背包（選要帶的武器：近戰 1、遠程 2）', 'B'],
          ['瞄準／副功能', '右鍵按住（槍：瞄準，鏡頭拉近、更準；雨傘：撐傘擋子彈）'],
          ['高爾夫球桿', '按住左鍵蓄力，放開揮擊'],
          ['投擲碳粉匣', '拿著碳粉匣時按左鍵'],
          ['暫停', 'Esc'],
        ];
    const ctrl = `<table class="guide-keys">${keys.map(([a, k]) => `<tr><td>${a}</td><td><b>${k}</b></td></tr>`).join('')}</table>`;
    const tips: [string, string][] = [
      ['目標', '帶著離職單逃出創AI。畫面上方會顯示目前要去哪裡。'],
      ['打卡＝存檔', '碰到打卡機會自動存檔。暫停選單的「儲存遊戲」可以隨時手動存到 5 個欄位之一（被追、頭目戰、躲櫃子時不行）。血量歸零會「被慰留」，從最後一次存檔重來。'],
      ['手電筒', '照到的同事會變慢。不耗電，可以一直開著。'],
      ['背包', '身上只能帶 1 把近戰、2 把遠程，其他的放在背包。撿到新武器時身上滿了，會把同類的另一把放進背包。'],
      ['處決', `把同事打到「當機」後靠近按${isTouch ? '處決鈕' : ' E'}：必定掉補給，加班費 +200。`],
      ['武器', '近戰武器不用彈藥，各樓層撿得到更多把（鍵盤、雨傘、滅火器、球桿）；訂書手槍、碎紙霰彈槍、釘槍、碳粉匣要撿補給。'],
      ['人資長', '打不死，被碰到就是被慰留。躲進置物櫃、關掉手電筒、丟碳粉匣擋住他的視線。'],
      ['閃避', '閃避有短暫無敵，冷卻 1.5 秒；被包圍時先閃開再反擊。'],
      ['今日之星', '人資部的真人立牌。盯著它就不會動；一轉頭，它就換個姿勢靠過來。邊看邊退，或邊看邊打。'],
      ['接線生', '聽到「吸氣」就打她，可以打斷尖叫。被叫到會變慢、還會吵醒附近坐著的人；在 4F，人資長也聽得到。'],
      ['天花板', '聽到頭上傳來尖叫就馬上走開，它會撲到你剛剛站的位置。在天花板上被打到也會掉下來。'],
      ['印表機頭', '遠的時候噴一排紙，靠太近會噴碳粉糊住你的眼睛。從側面繞過去，或在它「進紙」的時候打斷它。'],
      ['加班費', '處決 +200、擊倒 +50。可以到每層的「員工福利販賣機」買升級，還有「IT 部設備改裝」：每把槍 3 種改裝（後座力、射速、準度），裝上去模型也會變。'],
      ['前離職者筆記', '散落在各樓層，共 15 張。全部收集才看得到真結局。'],
      ['小提醒', '坐著打字的同事，不一定都在專心工作。'],
    ];
    const play = tips.map(([t, d]) => `<div class="guide-tip"><b>${t}</b><span>${d}</span></div>`).join('');
    const s = this.open('dialog', `
      <div class="win wide guide"><div class="win-title">${w('新進員工手冊', '遊戲指引')}</div><div class="win-body">
        <div class="guide-tabs"><button data-t="0">操作</button><button data-t="1">玩法</button></div>
        <div class="guide-page">${ctrl}</div>
        <div class="guide-page">${play}</div>
        <div class="guide-foot">${isTouch ? '點上方分頁切換' : '← → 切換分頁　↑ ↓ 捲動'}</div>
        <button class="sbtn guide-ok">${backLabel}</button>
      </div></div>`);
    const tabs = Array.from(s.querySelectorAll<HTMLElement>('.guide-tabs button'));
    const pages = Array.from(s.querySelectorAll<HTMLElement>('.guide-page'));
    let cur = 0;
    const show = (i: number, sound = true) => {
      cur = (i + pages.length) % pages.length;
      tabs.forEach((t, k) => t.classList.toggle('on', k === cur));
      pages.forEach((p, k) => p.classList.toggle('hidden', k !== cur));
      if (sound) sfx.menuMove();
    };
    show(0, false);
    tabs.forEach((t, k) => t.addEventListener('click', () => show(k)));
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      sfx.beep();
      onBack();
    };
    s.querySelector('.guide-ok')!.addEventListener('click', close);
    this.addClose(s, close);
    this.bindKeys((e) => {
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) show(cur + (e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1));
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') pages[cur].scrollBy(0, -60);
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') pages[cur].scrollBy(0, 60);
      else if (['Enter', 'Space', 'Escape', 'Backspace', 'KeyE'].includes(e.code)) {
        e.preventDefault();
        close();
      }
    });
  }

  showSettings(onBack: () => void, inGame = false): void {
    const s = this.open('dialog', `
      <div class="win wide"><div class="win-title">${w('辦公室規章', '設定')}</div><div class="win-body settings">
        <label>主音量 <input type="range" min="0" max="100" data-k="master"><span></span></label>
        <label class="sub">　音效（槍、怪物、腳步） <input type="range" min="0" max="100" data-k="sfxVol"><span></span></label>
        <label class="sub">　環境聲（整棟樓、電梯、雨） <input type="range" min="0" max="100" data-k="ambVol"><span></span></label>
        <label class="sub">　人聲（喘氣、笑聲、低語） <input type="range" min="0" max="100" data-k="voiceVol"><span></span></label>
        <label>水平靈敏度 <input type="range" min="0" max="100" data-k="sensitivity"><span></span></label>
        <label>垂直靈敏度 <input type="range" min="0" max="100" data-k="sensitivityY"><span></span></label>
        <label>亮度 <input type="range" min="0" max="100" data-k="brightness"><span></span></label>
        <label class="chk"><input type="checkbox" data-k="reduceFlicker"> 減少畫面閃爍與晃動</label>
        <label class="chk"><input type="checkbox" data-k="eerieFx"> 詭異濾鏡（雜訊、色偏、畫面撕裂）</label>
        <label class="chk"><input type="checkbox" data-k="batterySaver"> 省電模式（每秒 30 張畫面，手機比較不燙）</label>
        <label class="chk"><input type="checkbox" data-k="officeWording"> 辦公室用語</label>
        <label class="chk"><input type="checkbox" data-k="guideArrow"> 目標箭頭</label>
        ${isTouch ? '<label class="chk"><input type="checkbox" data-k="autoAttack"> 自動攻擊（準星對到敵人時）</label>' : ''}
        <div class="btn-row">
          <button class="sbtn" data-act="reset">還原預設</button>
          ${inGame ? '' : '<button class="sbtn warn" data-act="clear">清除所有資料</button>'}
        </div>
      </div></div>`);
    const body = s.querySelector<HTMLElement>('.win-body')!;
    const sync = () => {
      body.querySelectorAll<HTMLInputElement>('input').forEach((inp) => {
        const k = inp.dataset.k as keyof typeof settings;
        if (inp.type === 'range') {
          inp.value = String(settings[k]);
          (inp.nextElementSibling as HTMLElement).textContent = String(settings[k]);
        } else inp.checked = Boolean(settings[k]);
      });
    };
    sync();
    body.querySelectorAll<HTMLInputElement>('input').forEach((inp) => {
      const k = inp.dataset.k as string;
      if (inp.type === 'range') {
        inp.addEventListener('input', () => {
          (settings as unknown as Record<string, number>)[k] = Number(inp.value);
          (inp.nextElementSibling as HTMLElement).textContent = inp.value;
          if (k === 'master' || k.endsWith('Vol')) sfx.applyVolume();
        });
        // 滑桿放開後寫入
        inp.addEventListener('change', () => {
          saveSettings();
          sfx.menuMove();
        });
      } else {
        inp.addEventListener('change', () => {
          (settings as unknown as Record<string, boolean>)[k] = inp.checked;
          saveSettings();
          sfx.menuMove();
        });
      }
    });
    body.querySelector<HTMLElement>('[data-act="reset"]')!.addEventListener('click', () => {
      resetSettings();
      sync();
      sfx.beep();
    });
    const clear = body.querySelector<HTMLElement>('[data-act="clear"]');
    clear?.addEventListener('click', () => {
      this.showConfirm('確定要清除所有存檔與設定？<br>此動作無法復原。', () => {
        this.onClearData?.();
      }, () => this.showSettings(onBack, inGame), '清除');
    });
    this.menu(body, [{ label: '返回', action: onBack }], 0, onBack);
  }
  onClearData?: () => void;

  showPause(o: { onResume: () => void; onSave: () => void; onGuide: () => void; onSettings: () => void; onMenu: () => void }): void {
    const s = this.open('pause', `<div class="win"><div class="win-title">${w('茶水間休息', '暫停')}<small class="ver">v${VERSION}</small></div><div class="win-body"></div></div>`);
    this.menu(s.querySelector('.win-body')!, [
      { label: '繼續', action: o.onResume },
      { label: w('歸檔進度', '儲存遊戲'), action: o.onSave },
      { label: w('新進員工手冊', '遊戲指引'), action: o.onGuide },
      { label: w('辦公室規章', '設定'), action: o.onSettings },
      { label: w('回主選單', '回主選單'), action: o.onMenu },
    ], 0, o.onResume);
  }

  showClickToResume(onClick: () => void): void {
    const s = this.open('click-resume', `<div class="tap-text blink">點擊畫面回到工作</div>`);
    s.addEventListener('click', onClick, { once: true });
  }

  /** 回傳關閉函式（滑鼠鎖定時點擊不會落在介面上，由遊戲用左鍵呼叫關閉） */
  /** 遊戲中的選擇（例如 1F 人資長開條件）；回傳關閉函式（不選擇＝關閉） */
  showChoice(title: string, speaker: string, body: string, options: Array<{ label: string; action: () => void }>, onClose: () => void): () => void {
    const s = this.open('dialog choice', `
      <div class="win wide"><div class="win-title">${title}</div><div class="win-body">
        <p class="choice-speaker">${speaker}</p>
        <div class="choice-body">${body}</div>
      </div></div>`);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      this.hideScreen();
      onClose();
    };
    this.menu(
      s.querySelector('.win-body')!,
      options.map((o) => ({
        label: o.label,
        action: () => {
          close();
          o.action();
        },
      })),
      0,
    );
    return close;
  }

  showNote(title: string, author: string, body: string, onClose: () => void): () => void {
    const s = this.open('note', `
      <div class="paper">
        <div class="paper-title">${title}</div>
        <div class="paper-author">${author}</div>
        <div class="paper-body">${body}</div>
        <div class="paper-close">［E］／點擊 關閉</div>
      </div>`);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      sfx.paper();
      this.hideScreen();
      onClose();
    };
    // 延遲一下，避免開啟的那次按鍵立刻關閉
    setTimeout(() => {
      if (closed) return;
      s.addEventListener('click', close, { once: true });
      this.bindKeys((e) => {
        if (['KeyE', 'Escape', 'Enter', 'Space'].includes(e.code)) close();
      });
    }, 250);
    return close;
  }

  /** 壞結局：被慰留（劇情文件 §6.1、UI 文件 §12） */
  showRetained(first: boolean, info: { cause: string; time: string }, onRetry: () => void, onMenu: () => void): void {
    const s = this.open('retained', `
      <div class="ret-scene">
        <div class="ret-line l1">「我們談談就好。」</div>
        <div class="ret-line l2">早上 9:00　12F</div>
        <div class="ret-line l3">【小創】歡迎回來！您的離職申請已撤回。</div>
      </div>
      <div class="ret-doc">
        <div class="ret-head">留任通知書</div>
        <div class="ret-body">
          <p>員工：小穎</p>
          <p>原因：${info.cause}</p>
          <p>本次存活時間：${info.time}</p>
          <p class="ret-fine">感謝您選擇繼續與我們一起成長。</p>
        </div>
        <div class="ret-stamp">${w('已留任', '失敗')}</div>
        <div class="ret-menu"></div>
      </div>`);
    s.classList.add(first ? 'full' : 'short');
    const showMenu = () => {
      if (this.screen !== s || s.classList.contains('menu-on')) return;
      s.classList.add('menu-on');
      this.menu(s.querySelector('.ret-menu')!, [
        { label: '回到最後打卡點', action: onRetry },
        { label: '回主選單', action: onMenu },
      ]);
    };
    const delay = first ? 8000 : 2000;
    const timer = setTimeout(showMenu, delay);
    // 任何按鍵可跳過演出
    const skip = () => {
      if (this.screen !== s) return;
      clearTimeout(timer);
      s.classList.add('skip');
      showMenu();
      s.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', skip);
    };
    setTimeout(() => {
      s.addEventListener('pointerdown', skip);
      window.addEventListener('keydown', skip, { once: true });
    }, 400);
  }

  showEnd(stats: { time: string; kills: number; executions: number; deaths: number; notes: number }, onMenu: () => void): void {
    const s = this.open('dialog', `
      <div class="win wide"><div class="win-title">下班</div><div class="win-body credits">
        <p class="kpi">遊玩時間 <b>${stats.time}</b>　擊倒 <b>${stats.kills}</b>　處決 <b>${stats.executions}</b>　被慰留 <b>${stats.deaths}</b>　筆記 <b>${stats.notes}/15</b></p>
        <p>感謝試玩！</p>
      </div></div>`);
    this.menu(s.querySelector('.win-body')!, [{ label: '回主選單', action: onMenu }]);
  }

  /** 被追的警示（畫面邊緣變紅＋文字）；null 關掉 */
  alert(text: string | null): void {
    const a = this.hud.querySelector<HTMLElement>('.alertbar')!;
    a.classList.toggle('on', !!text);
    if (text) a.querySelector('span')!.textContent = text;
  }

  /** 躲在置物櫃裡：畫面變暗、只剩縫隙 */
  setHiding(on: boolean): void {
    this.hud.classList.toggle('hiding', on);
    if (on) this.hint(isTouch ? '躲起來了。按「互動」出來' : '躲起來了。按 E 出來', 3);
  }

  /** 頭目血條；name 為 null 時隱藏 */
  bossBar(name: string | null, frac = 1): void {
    const b = this.hud.querySelector<HTMLElement>('.bossbar')!;
    b.classList.toggle('hidden', !name);
    if (!name) return;
    b.querySelector('.boss-name')!.textContent = name;
    b.querySelector<HTMLElement>('.boss-fill')!.style.width = `${Math.max(0, frac) * 100}%`;
  }

  /** 進入樓層時的標題卡 */
  floorCard(floor: string, name: string): void {
    const c = this.hud.querySelector<HTMLElement>('.floorcard')!;
    c.querySelector('.fc-floor')!.textContent = floor;
    c.querySelector('.fc-name')!.textContent = name;
    c.classList.remove('show');
    void c.offsetWidth;
    c.classList.add('show');
  }

  /** 樓層結算：績效考核表（關卡文件 §6） */
  showFloorClear(
    info: { floor: number; name: string; signature: string; time: string; kills: number; executions: number; deaths: number; notes: number; stars: [boolean, boolean, boolean] },
    noteMax: number,
    onNext: () => void,
  ): void {
    const star = (on: boolean) => `<span class="star ${on ? 'on' : ''}">★</span>`;
    const s = this.open('dialog clear', `
      <div class="win wide review"><div class="win-title">績效考核表　${info.name}</div><div class="win-body">
        <table class="review-table">
          <tr><td>考核項目</td><td>結果</td></tr>
          <tr><td>完成本樓層</td><td>${star(info.stars[0])} 已完成</td></tr>
          <tr><td>前離職者筆記</td><td>${star(info.stars[1])} ${info.notes}／${noteMax}</td></tr>
          <tr><td>未被慰留</td><td>${star(info.stars[2])} 被慰留 ${info.deaths} 次</td></tr>
        </table>
        <p class="kpi">用時 <b>${info.time}</b>　擊倒 <b>${info.kills}</b>　處決 <b>${info.executions}</b></p>
        <p class="sig">取得簽名：<b>${info.signature}</b></p>
        <div class="review-stamp">${info.stars.filter(Boolean).length === 3 ? '超出預期' : info.stars.filter(Boolean).length === 2 ? '符合預期' : '待改進'}</div>
        <p class="fine">主管評語：繼續保持。（本表不影響您的離職申請。也不影響任何事。）</p>
      </div></div>`);
    this.menu(s.querySelector('.win-body')!, [{ label: '往下一層', action: onNext }]);
  }

  /** 結局畫面 */
  showEnding(
    o: { title: string; lines: string[]; tag: string; endings?: string[]; stats: { time: string; kills: number; executions: number; deaths: number; notes: number } },
    onMenu: () => void,
  ): void {
    const s = this.open('dialog ending', `
      <div class="win wide"><div class="win-title">${o.tag}</div><div class="win-body credits">
        <h2 class="end-title">${o.title}</h2>
        ${o.lines.map((l, i) => `<p class="end-line" style="animation-delay:${0.6 + i * 1.1}s">${l}</p>`).join('')}
        <p class="kpi">總遊玩時間 <b>${o.stats.time}</b>　擊倒 <b>${o.stats.kills}</b>　處決 <b>${o.stats.executions}</b>　被慰留 <b>${o.stats.deaths}</b>　筆記 <b>${o.stats.notes}/15</b></p>
      </div></div>`);
    this.menu(s.querySelector('.win-body')!, [{ label: '製作名單', action: () => this.showCredits(onMenu, o.endings) }, { label: '回主選單', action: onMenu }]);
  }

  showMap(onClose: () => void, title = '逃生平面圖　12F', map?: string): () => void {
    if (map) return this.showNote(title, '總務處', `<pre class="map">${map}</pre>`, onClose);
    return this.showNote('逃生平面圖　12F', '總務處', `<pre class="map">
┌────┬────────────┬──────┐
│樓梯│  組長辦公室  │小會議│
├────┴────────────┼──────┤
│  開放辦公區‧東    │影印室│
├── ✖ ─────────────┼──────┤
│  開放辦公區‧西    │茶水間│
│                  │  ⏰  │
├───┤├─────────────┴──────┤
│    電梯廳　★你在這裡       │
└────────────────────────┘</pre>`, onClose);
  }

  // ───────────────────── 運鏡 ─────────────────────
  cinematic(on: boolean): void {
    this.cine.classList.toggle('on', on);
    if (!on) this.cineTitle.classList.remove('on');
  }
  /** 頭目登場：大大的名字＋一行介紹 */
  bossTitle(name: string, sub: string): void {
    this.cineTitle.querySelector('.name')!.textContent = name;
    this.cineTitle.querySelector('.sub')!.textContent = sub;
    this.cineTitle.classList.remove('on');
    void this.cineTitle.offsetWidth;
    this.cineTitle.classList.add('on');
  }

  // ───────────────────── HUD ─────────────────────
  /** 右上角按鈕被點了（暫停、手電筒、背包） */
  onHudButton?: (action: string) => void;

  setHudVisible(v: boolean): void {
    this.hud.classList.toggle('hidden', !v);
    this.hudOn = v;
    this.vm3d.visible = v && this.vmOn;
    this.touchRoot.classList.toggle('hidden', !v || !isTouch);
  }
  private vmOn = false;
  private hudOn = false;
  /** 第一人稱武器（main.ts 疊在遊戲畫面上畫） */
  readonly vm3d = new ViewModel();
  setViewmodel(weapon: WeaponId | null): void {
    this.vmOn = weapon !== null;
    this.vm3d.visible = this.vmOn && this.hudOn;
    this.vm3d.equip(weapon);
  }
  swing(): void {
    this.vm3d.swing();
  }
  /** 開火：槍口閃光＋往後彈（kick 越大彈越多） */
  fire(kick = 1): void {
    this.vm3d.fire(kick);
  }
  reloadAnim(sec: number): void {
    this.vm3d.reload(sec);
  }
  /** 買了改裝：手上的槍模型也要裝上去 */
  setMods(owned: Iterable<string>): void {
    this.vm3d.setMods(new Set(owned));
  }

  private lastArmor = 0;
  private trkSweep = 0;
  /** 動態追蹤器：圓形雷達，掃描線＋紅點；人資長靠近時整片雜訊 */
  private drawTracker(t: NonNullable<HudState['tracker']>, dt: number): void {
    const cv = this.hud.querySelector<HTMLCanvasElement>('.tracker canvas')!;
    const g = cv.getContext('2d')!;
    const W = cv.width;
    const c = W / 2;
    const R = c - 4;
    this.trkSweep = (this.trkSweep + dt * 0.8) % 1;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(c, c, R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(6, 26, 38, 0.55)';
    g.fillRect(0, 0, W, W);
    // 擴散的掃描圈
    const sw = this.trkSweep * R;
    g.strokeStyle = `rgba(110, 220, 255, ${0.35 * (1 - this.trkSweep)})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(c, c, sw, 0, Math.PI * 2);
    g.stroke();
    // 刻度
    g.strokeStyle = 'rgba(110, 220, 255, 0.28)';
    g.lineWidth = 1;
    for (const r of [R / 3, (R * 2) / 3]) {
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(c, 4);
    g.lineTo(c, W - 4);
    g.moveTo(4, c);
    g.lineTo(W - 4, c);
    g.stroke();
    // 視野範圍
    g.fillStyle = 'rgba(110, 220, 255, 0.07)';
    g.beginPath();
    g.moveTo(c, c);
    g.arc(c, c, R, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
    g.fill();
    const jit = t.noise * 6;
    for (const b of t.blips) {
      const x = c + b.x * R + (Math.random() - 0.5) * jit;
      const y = c + b.y * R + (Math.random() - 0.5) * jit;
      const s = b.boss ? 10 : 7;
      g.fillStyle = `rgba(255, 70, 60, ${0.25 * b.a})`;
      g.fillRect(x - s, y - s, s * 2, s * 2);
      g.fillStyle = `rgba(255, 90, 70, ${b.a})`;
      g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    // 人資長：干擾雜訊
    if (t.noise > 0) {
      const n = Math.floor(700 * t.noise);
      for (let i = 0; i < n; i++) {
        const v = 120 + Math.floor(Math.random() * 135);
        g.fillStyle = `rgba(${v}, ${v}, ${v}, ${0.25 + 0.5 * t.noise})`;
        g.fillRect(Math.floor((Math.random() * W) / 3) * 3, Math.floor((Math.random() * W) / 3) * 3, 3, 3);
      }
      if (Math.random() < t.noise * 0.4) {
        g.fillStyle = `rgba(200, 220, 230, ${0.15 + 0.3 * t.noise})`;
        g.fillRect(0, Math.random() * W, W, 3 + Math.random() * 8);
      }
    }
    // 自己（中間的三角形）
    g.fillStyle = '#bff2ff';
    g.beginPath();
    g.moveTo(c, c - 5);
    g.lineTo(c - 4, c + 4);
    g.lineTo(c + 4, c + 4);
    g.closePath();
    g.fill();
    g.restore();
    g.strokeStyle = 'rgba(110, 220, 255, 0.7)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(c, c, R, 0, Math.PI * 2);
    g.stroke();
    this.hud.querySelector('.tracker')!.classList.toggle('jam', t.noise > 0.5);
  }

  /** 命中時的傷害數字（爆頭是紅色、比較大） */
  damageNumber(at: { x: number; y: number } | null, n: number, head: boolean): void {
    if (!at) return;
    const e = document.createElement('div');
    e.className = head ? 'dmgnum head' : 'dmgnum';
    e.textContent = `${n}`;
    e.style.left = `${at.x + (Math.random() - 0.5) * 24}px`;
    e.style.top = `${at.y}px`;
    this.hud.appendChild(e);
    setTimeout(() => e.remove(), 800);
    if (head) {
      const xh = this.hud.querySelector<HTMLElement>('.crosshair');
      if (xh) {
        xh.classList.remove('headhit');
        void xh.offsetWidth;
        xh.classList.add('headhit');
      }
    }
  }

  /** 處決／擊倒時跳出「+200 加班費」 */
  payPopup(n: number): void {
    const e = this.hud.querySelector<HTMLElement>('.paypop')!;
    e.textContent = `+${n} 加班費`;
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  }

  get choiceOpen(): boolean {
    return this.screen.classList.contains('choice');
  }

  get bagOpen(): boolean {
    return this.screen.classList.contains('bag');
  }

  /** 背包：點武器帶上／放下（近戰 1、遠程 2） */
  showBag(owned: WeaponId[], carried: () => WeaponId[], onToggle: (w: WeaponId) => void, onClose: () => void): () => void {
    const s = this.open('bag', `
      <div class="win bagwin">
        <div class="win-title">背包　<small>身上：近戰 1 把、遠程 2 把</small></div>
        <div class="win-body">
          <div class="bag-sec"><div class="bag-h">近戰</div><div class="bag-row melee"></div></div>
          <div class="bag-sec"><div class="bag-h">遠程</div><div class="bag-row ranged"></div></div>
          <p class="vend-help">${isTouch ? '點武器：帶上／放回背包' : '點武器：帶上／放回背包　B／Esc 關閉'}</p>
          <button class="vend-close">關閉</button>
        </div>
      </div>`);
    const tiles = owned.map((w) => {
      const spec = WEAPONS[w];
      const t = el('button', 'bag-tile', `<span class="bag-ic">${WEAPON_ICON[w] ?? ''}</span><span class="bag-n">${spec.name}</span><span class="bag-tag"></span>`);
      t.addEventListener('click', (e) => {
        e.stopPropagation();
        onToggle(w);
        sync();
      });
      s.querySelector(spec.kind === 'melee' ? '.bag-row.melee' : '.bag-row.ranged')!.appendChild(t);
      return { w, t };
    });
    const sync = () => {
      const c = carried();
      for (const { w, t } of tiles) {
        const on = c.includes(w);
        t.classList.toggle('on', on);
        t.querySelector('.bag-tag')!.textContent = on ? '身上' : '背包';
      }
    };
    sync();
    let closed = false;
    const close = () => {
      if (closed || this.screen !== s) return;
      closed = true;
      sfx.back();
      this.hideScreen();
      onClose();
    };
    s.querySelector('.vend-close')!.addEventListener('click', close);
    this.addClose(s, close);
    setTimeout(() => {
      if (this.screen !== s) return;
      this.bindKeys((e) => {
        if (['KeyB', 'KeyI', 'Escape', 'Backspace'].includes(e.code)) close();
      });
    }, 200);
    return close;
  }

  get shopOpen(): boolean {
    return this.screen.classList.contains('shop');
  }

  /** 員工福利販賣機。回傳關閉函式 */
  showShop(items: ShopItem[], pay: number, start: number, onBuy: (id: string, idx: number) => void, onClose: () => void): () => void {
    const s = this.open('shop', `
      <div class="win vend">
        <div class="win-title">員工福利販賣機</div>
        <div class="win-body">
          <p class="vend-pay">加班費餘額：<b>${pay}</b></p>
          <div class="vend-list"></div>
          <p class="vend-help">${isTouch ? '點選品項，再按「確認購買」' : '滑鼠點選或 W／S＋E 購買　Esc 離開'}</p>
          ${isTouch ? '<button class="vend-confirm" disabled>請先選擇品項</button>' : ''}
          <button class="vend-close">離開</button>
        </div>
      </div>`);
    const list = s.querySelector<HTMLElement>('.vend-list')!;
    let sel = Math.min(start, items.length - 1);
    const tag = { buy: '', owned: '已購買', poor: '餘額不足', soldout: '已售完', full: '已滿' } as const;
    let lastGroup = '';
    const rows = items.map((it, i) => {
      if (it.group && it.group !== lastGroup) {
        lastGroup = it.group;
        list.appendChild(el('div', `vend-group${it.group.startsWith('IT') ? ' it' : it.group.startsWith('彈藥') ? ' ammo' : ''}`, it.group));
      }
      const r = el('button', `vend-item ${it.state}`, `
        <span class="cur">▶</span>
        <span class="vn">${it.name}</span>
        <span class="vd">${it.desc}</span>
        <span class="vp">${it.state === 'soldout' ? '—' : `$${it.price}`}</span>
        <span class="vt">${tag[it.state]}</span>`);
      // 滑鼠真的移動才換選取（剛打開時游標停在畫面中央，不要搶走鍵盤的選取）
      r.addEventListener('mousemove', () => sel !== i && setSel(i));
      r.addEventListener('click', (e) => {
        e.stopPropagation();
        // 手機：點一下只是選取，要再按「確認購買」才會買
        if (isTouch) {
          setSel(i);
          armed = true;
          sfx.menuMove();
          syncConfirm();
        } else onBuy(it.id, i);
      });
      list.appendChild(r);
      return r;
    });
    let armed = false;
    const confirm = s.querySelector<HTMLButtonElement>('.vend-confirm');
    const syncConfirm = () => {
      if (!confirm) return;
      const it = items[sel];
      const ok = armed && it.state === 'buy';
      confirm.disabled = !ok;
      confirm.textContent = !armed ? '請先選擇品項' : ok ? `確認購買　${it.name}　$${it.price}` : tag[it.state] || '無法購買';
    };
    confirm?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm.disabled) onBuy(items[sel].id, sel);
    });
    const setSel = (i: number) => {
      rows.forEach((r) => r.classList.remove('sel'));
      sel = i;
      rows[sel].classList.add('sel');
      rows[sel].scrollIntoView({ block: 'nearest' });
    };
    setSel(sel);
    syncConfirm();
    let closed = false;
    const close = () => {
      if (closed || this.screen !== s) return;
      closed = true;
      sfx.back();
      this.hideScreen();
      onClose();
    };
    s.querySelector('.vend-close')!.addEventListener('click', close);
    // 點視窗外面、右上角 ✕ 也是離開
    this.addClose(s, close);
    setTimeout(() => {
      if (this.screen !== s) return;
      this.bindKeys((e) => {
        if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          setSel((sel + 1) % rows.length);
          sfx.menuMove();
        } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          setSel((sel - 1 + rows.length) % rows.length);
          sfx.menuMove();
        } else if (['KeyE', 'Enter', 'Space'].includes(e.code)) {
          e.preventDefault();
          onBuy(items[sel].id, sel);
        } else if (e.code === 'Backspace' || e.code === 'Escape') close();
      });
    }, 200);
    return close;
  }

  updateHud(st: HudState, dt: number): void {
    const q = <T extends HTMLElement>(sel: string) => this.hud.querySelector<T>(sel)!;
    q('.hp .fill').style.width = `${Math.min(100, (st.hp / (st.maxHp ?? 100)) * 100)}%`;
    q('.hp .num').textContent = String(Math.ceil(st.hp));
    q('.hp').classList.toggle('low', st.hp < 30);
    q('.armor').classList.toggle('empty', st.armor <= 0);
    q('.armor .fill').style.width = `${(st.armor / 50) * 100}%`;
    q('.armor .num').textContent = String(Math.ceil(st.armor));
    const showBat = false;
    q('.battery').classList.toggle('hidden', !showBat);
    q('.battery .fill').style.width = `${st.battery * 100}%`;
    q('.battery .num').textContent = `${Math.floor(st.battery * 100)}%`;
    q('.battery').classList.toggle('low', st.battery < 0.2);
    this.hud.querySelectorAll('.stamps i').forEach((e, i) => e.classList.toggle('on', i < st.signatures));
    const p = q('.prompt');
    p.textContent = st.prompt ? `${isTouch ? '' : '［E］'}${st.prompt}` : '';
    p.classList.toggle('on', !!st.prompt);
    // 手機：互動、處決鈕只在能用的時候出現
    this.touchRoot.classList.toggle('can-interact', !!st.prompt);
    this.touchRoot.classList.toggle('can-exec', st.executeHint);
    const ex = q('.exec');
    ex.textContent = isTouch ? '［處決］' : '［E］處決';
    ex.classList.toggle('on', st.executeHint);
    q('.dmg').style.opacity = String(Math.max(0, (30 - st.hp) / 60));
    // 準星跟著散布張開
    const xh = q('.crosshair');
    xh.classList.toggle('gun', st.spread != null);
    if (st.spread != null) xh.style.setProperty('--gap', `${Math.round(4 + (Math.tan(st.spread) / Math.tan((68 / 2) * (Math.PI / 180))) * (window.innerHeight / 2))}px`);
    const am = q('.ammo');
    const spec = st.weapon ? WEAPONS[st.weapon] : null;
    am.classList.toggle('hidden', !spec);
    if (spec) {
      q('.ammo .wname').textContent = spec.name;
      q('.ammo .wslot').textContent = String(spec.slot);
      am.classList.toggle('melee', spec.kind === 'melee');
      const ticks = q('.ammo .ticks');
      if (spec.kind === 'melee') {
        // 近戰：列出撿到的近戰武器，目前的亮起來
        const own = (st.owned ?? []).filter((w) => WEAPONS[w as WeaponId]?.kind === 'melee');
        const key = own.join(',') + '|' + spec.id;
        const ml = q('.ammo .melee-list');
        if (ml.dataset.k !== key) {
          ml.dataset.k = key;
          ml.innerHTML = own.map((w) => `<i class="${w === spec.id ? 'on' : ''}">${WEAPONS[w as WeaponId].name}</i>`).join('');
        }
        q('.ammo .clip').textContent = '';
        q('.ammo .res').textContent = own.length > 1 ? '［1］切換' : '近戰';
        ticks.dataset.k = '';
        ticks.innerHTML = '';
        am.classList.remove('low');
      } else {
        q('.ammo .melee-list').dataset.k = '';
        q('.ammo .melee-list').innerHTML = '';
        const isThrow = spec.kind === 'throw';
        const size = isThrow ? spec.maxReserve : st.clipSize ?? spec.clip;
        const have = isThrow ? st.reserve : st.reloading ? 0 : st.clip;
        // 子彈刻度：彈匣有幾發就幾格
        const tk = `${spec.id}|${size}`;
        if (ticks.dataset.k !== tk) {
          ticks.dataset.k = tk;
          ticks.className = `ticks t-${spec.id}`;
          ticks.innerHTML = '<i></i>'.repeat(size);
        }
        ticks.querySelectorAll('i').forEach((e, i) => e.classList.toggle('on', i < have));
        if (isThrow) {
          q('.ammo .clip').textContent = String(st.reserve);
          q('.ammo .res').textContent = '';
          am.classList.toggle('low', st.reserve <= 0);
        } else {
          q('.ammo .clip').textContent = st.reloading ? '換彈' : String(st.clip);
          q('.ammo .res').textContent = `／${st.reserve}`;
          am.classList.toggle('low', !st.reloading && st.clip <= Math.ceil(size / 4));
        }
      }
    }
    if (st.tracker) this.drawTracker(st.tracker, dt);
    // 低血量：面罩出現裂痕
    q('.cracks').style.opacity = String(Math.max(0, Math.min(1, (35 - st.hp) / 25)));
    // 護甲被打破：外框閃一下
    if (this.lastArmor > 0 && st.armor <= 0) {
      const v = q('.vitals');
      v.classList.remove('broke');
      void v.offsetWidth;
      v.classList.add('broke');
    }
    this.lastArmor = st.armor;
    q('.pay').classList.toggle('hidden', st.pay <= 0);
    q('.pay b').textContent = String(st.pay);

    this.subtitleTimer -= dt;
    if (this.subtitleTimer <= 0) q('.subtitle').classList.remove('on');
    this.hintTimer -= dt;
    if (this.hintTimer <= 0) q('.hint').classList.remove('on');
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) q('.toast').classList.remove('on');
  }

  subtitle(text: string, speaker = '', dur = 3.5): void {
    const e = this.hud.querySelector<HTMLElement>('.subtitle')!;
    e.innerHTML = speaker ? `<b>${speaker}</b>　${text}` : text;
    e.classList.add('on');
    this.subtitleTimer = dur;
  }

  hint(text: string, dur = 4): void {
    const e = this.hud.querySelector<HTMLElement>('.hint')!;
    e.textContent = text;
    e.classList.add('on');
    this.hintTimer = dur;
  }

  toast(app: string, text: string, dur = 5): void {
    const e = this.hud.querySelector<HTMLElement>('.toast')!;
    e.querySelector('b')!.textContent = app;
    e.querySelector('.toast-body')!.textContent = text;
    e.classList.add('on');
    this.toastTimer = dur;
    sfx.notify();
  }

  /** 任務欄：目前要做的事；換新任務時，上一個打勾劃掉 */
  private taskNow = '';
  objective(text: string): void {
    if (text === this.taskNow) return;
    const box = this.hud.querySelector<HTMLElement>('.tasks')!;
    box.querySelector<HTMLElement>('.tasks-head')!.textContent = w('今日待辦', '任務');
    const done = box.querySelector<HTMLElement>('.task-done')!;
    done.textContent = this.taskNow ? `☑ ${this.taskNow}` : '';
    this.taskNow = text;
    box.querySelector<HTMLElement>('.task-text')!.textContent = text ? `☐ ${text}` : '';
    box.classList.toggle('hidden', !text);
    const now = box.querySelector<HTMLElement>('.task-now')!;
    now.classList.remove('fresh');
    void now.offsetWidth;
    now.classList.add('fresh');
  }

  /** 任務欄的距離（公尺）；null 表示不顯示 */
  taskDistance(m: number | null): void {
    const e = this.hud.querySelector<HTMLElement>('.task-dist')!;
    const t = m === null || m < 2 ? '' : `${Math.round(m)} m`;
    if (e.textContent !== t) e.textContent = t;
  }

  stampFx(text = '✓ 已打卡'): void {
    const e = this.hud.querySelector<HTMLElement>('.stampfx')!;
    e.textContent = text;
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  }

  /** 印表機頭的碳粉噴到臉上：幾秒內看不太到 */
  tonerSplat(): void {
    const e = this.hud.querySelector<HTMLElement>('.toner')!;
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  }

  damageFlash(): void {
    const e = this.hud.querySelector<HTMLElement>('.dmg')!;
    e.classList.remove('hit');
    void e.offsetWidth;
    e.classList.add('hit');
  }

  fade(toBlack: boolean, ms = 600): Promise<void> {
    this.fadeEl.style.transition = `opacity ${ms}ms linear`;
    this.fadeEl.style.opacity = toBlack ? '1' : '0';
    return new Promise((r) => setTimeout(r, ms));
  }
}
