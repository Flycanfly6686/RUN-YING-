// 進入點與狀態機（UI 文件 §18）：
// loading → tap_to_start → main_menu → in_game ⇄ paused；in_game → dead／ended
import { muralMaterial, MURAL_SUBJECTS, MURAL_W, MURAL_H } from './murals';
import './style.css';
// 封面圖（素材放在 game/素材庫/）
import coverUrl from '../素材庫/cover.webp';
import * as THREE from 'three';
import { UI, type SlotInfo } from './ui';
import { Input, isTouch, type Action } from './input';
import type { Game, FloorClearInfo, GameCallbacks } from './game';
import { makeFloor, FLOOR_COUNT, loadFloor, floorReady, preloadFloors } from './floors';
import { ElevatorRide } from './floors/elevator';
import type { CarPose } from './elevatorCar';
import type { Floor12 } from './floors/floor12';
import { type SaveData, SAVE_VERSION } from './save';
import { sfx } from './audio';
import { settings } from './settings';
import { PostFx } from './postfx';
import { readSave, hasSave, deleteSave, writeSave, profile, saveProfile, clearAllData, SLOT_COUNT, activeSlot, setActiveSlot, latestSlot } from './save';

document.documentElement.style.setProperty('--cover', `url("${coverUrl}")`);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setClearColor(0x10121c);
/** 詭異濾鏡（後製） */
const post = new PostFx(renderer);

/** 內部渲染解析度：像素風的核心（UI 文件 §8.4 中＝480×270） */
const INTERNAL_H = 270;

const ui = new UI(uiRoot);
const input = new Input(canvas);
if (isTouch) input.buildTouchControls(ui.touchRoot);
ui.onHudButton = (a) => {
  if (a === 'pause') {
    if (state === 'playing') pause();
    return;
  }
  input.press(a as Action);
};
input.onAutoToggle = (on) => ui.hint(on ? '自動攻擊：開（準星對到敵人就會攻擊）' : '自動攻擊：關', 2);
document.body.classList.toggle('touch-mode', isTouch);
ui.onClearData = () => {
  clearAllData();
  location.reload();
};

type State = 'boot' | 'menu' | 'playing' | 'paused' | 'modal';
let state: State = 'boot';
let game: Game | null = null;

function setState(s: State): void {
  state = s;
  document.body.classList.toggle('ingame', s === 'playing' || s === 'paused');
}

function resize(): void {
  const aspect = window.innerWidth / window.innerHeight;
  renderer.setSize(Math.round(INTERNAL_H * aspect), INTERNAL_H, false);
  post.setSize(Math.round(INTERNAL_H * aspect), INTERNAL_H);
  ui.vm3d.resize(aspect);
  if (game) {
    game.camera.aspect = aspect;
    game.camera.updateProjectionMatrix();
  }
}
window.addEventListener('resize', resize);
resize();

// ───────────────────── 流程 ─────────────────────
// 開場動畫的時候就先偷偷下載「等一下會用到的那一層」（有存檔就是存檔那層，不然是 12F）
const bootFloor = (() => {
  const r = readSave(latestSlot() || undefined);
  return r.ok && r.data.level >= 1 && r.data.level <= FLOOR_COUNT ? r.data.level : 1;
})();
void loadFloor(bootFloor).catch(() => {});
if (bootFloor !== 1) void loadFloor(1).catch(() => {});
let preloading = false;

ui.showLoading(() =>
  ui.showTapStart(() => {
    sfx.unlock();
    sfx.beep();
    goMenu();
  }),
);

/**
 * 某一層載好了才做 fn（通常早就載好了，直接做）。
 * 還沒載好就顯示等待畫面；網路有問題就讓玩家重試或回主選單
 */
function withFloor(n: number, fn: () => void): void {
  if (floorReady(n)) {
    fn();
    return;
  }
  ui.showBusy('正在下載樓層資料……');
  loadFloor(n).then(fn, () => {
    ui.showConfirm('樓層資料下載失敗，請確認網路連線。', () => withFloor(n, fn), goMenu, '重試', '回主選單');
  });
}

function goMenu(): void {
  // 主選單出來了：其他樓層趁空檔慢慢載
  if (!preloading) {
    preloading = true;
    preloadFloors(bootFloor);
  }
  disposeGame();
  setState('menu');
  input.enabled = false;
  input.releaseLock();
  ui.setHudVisible(false);
  const latest = latestSlot();
  ui.showMenu({
    hasSave: latest > 0,
    onContinue: () => {
      setActiveSlot(latest);
      continueGame();
    },
    onLoad: () => showSlotList('load'),
    onNew: newGame,
    onSettings: () => ui.showSettings(goMenu),
    onGuide: () => ui.showGuide(goMenu),
    onCredits: () => ui.showCredits(goMenu, profile.endingsSeen),
  });
}

const LEVEL_NAMES = ['12F 開放辦公區', '9F 會議室層', '7F 檔案室', '4F 人資部', '2F 執行長室', '1F 大廳', 'B1 永久員工宿舍'];

function slotInfos(): SlotInfo[] {
  const out: SlotInfo[] = [];
  for (let i = 1; i <= SLOT_COUNT; i++) {
    const r = readSave(i);
    if (!r.ok) {
      out.push({ slot: i, used: false });
      continue;
    }
    const d = r.data;
    const t = new Date(d.savedAt);
    const pad = (n: number) => String(n).padStart(2, '0');
    out.push({
      slot: i,
      used: true,
      floor: LEVEL_NAMES[d.level - 1] ?? '12F',
      when: `${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}`,
      time: fmtTimeLocal(d.playTimeSec),
      signatures: d.player.signatures,
      manual: !!d.manual,
    });
  }
  return out;
}

/** 存檔欄位列表：讀取／開新遊戲／遊戲中手動存檔 */
function showSlotList(mode: 'load' | 'new' | 'save'): void {
  const back = mode === 'save' ? pause : goMenu;
  const title = { load: '讀取存檔', new: '選擇存檔欄位', save: '儲存遊戲' }[mode];
  ui.showSlots(title, slotInfos(), mode, (slot) => {
    if (mode === 'load') {
      setActiveSlot(slot);
      continueGame();
      return;
    }
    const used = hasSave(slot);
    const go = () => {
      if (mode === 'new') {
        setActiveSlot(slot);
        startNew();
        return;
      }
      const ok = game!.manualSave(slot);
      if (ok) setActiveSlot(slot);
      sfx.beep();
      ui.showConfirm(ok ? `已儲存到欄位 ${slot}。<br>之後打卡鐘也會自動存到這一格。` : '檔案寫入失敗。', pause, pause, '確定', '返回');
    };
    if (used) ui.showConfirm(`欄位 ${slot} 已經有存檔，要覆蓋嗎？`, go, () => showSlotList(mode), '覆蓋');
    else go();
  }, back, activeSlot());
}

function newGame(): void {
  // 測試捷徑（?floor／?at）直接開始
  const qs = new URLSearchParams(location.search);
  if (qs.has('floor') || qs.has('at')) {
    startNew();
    return;
  }
  showSlotList('new');
}

function startNew(): void {
  // 測試捷徑：網址加 ?at=g／?at=h 從 12F 中段開始；?floor=3 直接從第 3 層開始
  const qs = new URLSearchParams(location.search);
  const at = qs.get('at');
  if (at) {
    if (!floorReady(1)) return withFloor(1, startNew);
    deleteSave();
    createGame(1);
    (game as Floor12).warpTo(at);
    enterPlay();
    return;
  }
  const fl = Number(qs.get('floor'));
  if (fl >= 2 && fl <= FLOOR_COUNT) {
    if (!floorReady(fl)) return withFloor(fl, startNew);
    deleteSave();
    createGame(fl);
    game!.startFloor(testCarry(fl));
    enterPlay();
    return;
  }
  // 第一次開新遊戲：先看一次遊戲指引（關閉的點擊／按鍵也能用來鎖定滑鼠）
  if (!profile.guideSeen) {
    profile.guideSeen = true;
    saveProfile();
    ui.showGuide(startNew, '開始上班');
    return;
  }
  if (!floorReady(1)) return withFloor(1, startNew);
  deleteSave();
  createGame(1);
  (game as Floor12).startPrologue();
  enterPlay();
}

function continueGame(): void {
  const r = readSave();
  if (!r.ok) {
    const msg = r.reason === 'corrupt' ? '存檔毀損，無法讀取。<br>（原資料已保留，不會被覆蓋）' : '找不到存檔。';
    ui.showConfirm(msg, goMenu, goMenu, '確定', '返回');
    return;
  }
  // 舊存檔沒有樓層或樓層超出範圍時，從 12F 開始
  const n = r.data.level >= 1 && r.data.level <= FLOOR_COUNT ? r.data.level : 1;
  if (!floorReady(n)) return withFloor(n, continueGame);
  createGame(n);
  if (r.data.checkpoint === 'next') {
    // 搭電梯搭到一半離開的：從這層的電梯裡出來
    game!.startFloor(r.data);
    game!.arriveByElevator(undefined, 'car');
  } else game!.loadFrom(r.data);
  enterPlay();
}

function createGame(floor: number): void {
  // 搭電梯時已經在背景蓋好的那一層：直接拿來用（到站不卡頓）
  const ready = prebuilt && prebuilt.floor === floor ? prebuilt.game : null;
  if (prebuilt && !ready) prebuilt.game.dispose(false);
  prebuilt = null;
  disposeGame();
  game = ready ?? makeFloor(floor, ui, input, gameCallbacks());
  resize();
}

/** 搭電梯時在背景先蓋好的下一層 */
let prebuilt: { floor: number; game: Game } | null = null;

/**
 * 電梯門關好了：趁搭電梯的這十幾秒，把要去的那一層先蓋好，
 * 材質用非同步的方式先編譯（不會卡住畫面），到站時直接切過去
 */
function onPrepare(floor: number): void {
  if (prebuilt?.floor === floor) return;
  if (prebuilt) prebuilt.game.dispose(false);
  prebuilt = null;
  // 晚一點點再蓋：不要跟關門那一幀擠在一起
  setTimeout(() => {
    if (prebuilt?.floor === floor || !game) return;
    if (!floorReady(floor)) {
      // 還沒載好（網路很慢）：載好再蓋
      loadFloor(floor).then(() => onPrepare(floor), () => {});
      return;
    }
    const g = makeFloor(floor, ui, input, gameCallbacks());
    g.prepareOffscreen();
    g.camera.aspect = game.camera.aspect;
    g.camera.updateProjectionMatrix();
    prebuilt = { floor, game: g };
    post.compileAsync(g.scene, g.camera).catch(() => {});
  }, 120);
}

function gameCallbacks(): GameCallbacks {
  return { onDeath, onEnd, setCursor, onFloorClear, onEnding, onSwitchFloor, onRideEnd, onPrepare };
}

/** 測試用：直接跳到某層時給的裝備 */
function testCarry(floor: number): SaveData {
  // 近戰：鍵盤 12F、雨傘 9F、滅火器 7F、球桿 2F；槍：每過一層多一把
  const melee = ['cutter', 'keyboard', 'umbrella', 'extinguisher', 'extinguisher', 'golf'].slice(0, floor);
  const guns = ['stapler', 'shredder', 'nailgun', 'toner'].slice(0, Math.min(4, floor));
  const weapons = [...new Set(melee), ...guns];
  return {
    version: SAVE_VERSION, slot: 1, savedAt: new Date().toISOString(), playTimeSec: 0, difficulty: 'normal', level: floor, checkpoint: 'next',
    player: {
      hp: 100, armor: 25, weapons, signatures: Math.min(5, floor - 1), flashlightBattery: 1, items: [],
      ammo: { stapler: 96, shredder: 24, nailgun: 150, toner: 3 }, clip: { stapler: 12, shredder: 4, nailgun: 30 },
      current: weapons[weapons.length - 1], overtimePay: 1000, upgrades: [],
    },
    world: { enemiesKilled: [], pickupsTaken: [], triggersFired: [] },
    flags: {}, stats: { kills: 0, executions: 0, deaths: 0 },
  };
}

// 換樓層都靠電梯，而且不轉場（不黑畫面）：
//   這層地圖上的電梯門打開 → 走進去、關門、往下（都在這層的地圖裡，見 floors/trip.ts）
//   到站「叮」、站到門前面向門 → 直接換成下一層：玩家在下一層地圖上的電梯裡，
//   位置、角度跟剛剛一模一樣（兩台車廂長得一樣），門在那邊打開
//   （地圖上沒有電梯車廂的樓層，退回舊的電梯場景 ElevatorRide）

/** 不轉場地換場景：輸入先清掉，換好馬上回到遊戲（滑鼠鎖定不放開）。
 *  通常是在舊樓層的 update() 裡被叫到的，所以等這一幀跑完、畫完再換，下一幀就是新的場景 */
function swapScene(build: () => void): void {
  input.clear();
  queueMicrotask(() => {
    build();
    resize();
    enterPlay();
  });
}

/** 過關：搭電梯（車廂裡的螢幕放績效考核表、下一層介紹）→ 下一層 */
function onFloorClear(info: FloorClearInfo, carry: SaveData): void {
  sfx.stopHum();
  const next = info.floor + 1;
  // 先存檔：下一層的入口（checkpoint 'next' 表示「從這層開頭開始」）
  carry.level = Math.min(next, FLOOR_COUNT);
  carry.checkpoint = 'next';
  writeSave(carry);
  swapScene(() => {
    disposeGame();
    const ride = new ElevatorRide(ui, input, gameCallbacks(), { from: info, noteMax: 3, next: carry.level, carry });
    game = ride;
    ride.begin();
  });
}

/**
 * 換到另一層，而且不卡：新的那一層先完全設定好（人放好、手電筒、壁畫），
 * 材質用非同步的方式編譯；編譯的時候畫面還停在舊的電梯裡（關著的門），編好才切過去
 */
function swapWarm(floor: number, setup: (g: Game) => void): void {
  input.clear();
  if (!floorReady(floor)) {
    // 搭電梯的這段時間還沒載好（網路很慢）：停在電梯裡等，載好再換
    loadFloor(floor).then(
      () => swapWarm(floor, setup),
      () => ui.showConfirm('樓層資料下載失敗，請確認網路連線。', () => swapWarm(floor, setup), goMenu, '重試', '回主選單'),
    );
    return;
  }
  queueMicrotask(() => {
    const ready = prebuilt && prebuilt.floor === floor ? prebuilt.game : null;
    if (prebuilt && !ready) prebuilt.game.dispose(false);
    prebuilt = null;
    const g = ready ?? makeFloor(floor, ui, input, gameCallbacks());
    setup(g);
    g.ensureMurals();
    if (game) {
      g.camera.aspect = game.camera.aspect;
      g.camera.updateProjectionMatrix();
    }
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      // 舊的那一層收掉，但不要停聲音（新樓層的環境聲已經開始了）
      if (game) game.dispose(false);
      game = g;
      resize();
      enterPlay();
    };
    post.compileAsync(g.scene, g.camera).then(go, go);
    setTimeout(go, 1500); // 最多等 1.5 秒
  });
}

/** 電梯到站：下一層（或 B1），門在新的樓層才打開 */
function onRideEnd(dest: number, carry: SaveData, pose?: CarPose): void {
  writeSave(carry);
  swapWarm(dest, (g) => {
    g.startFloor(carry);
    g.arriveByElevator(pose);
  });
}

/** 搭電梯換樓層（1F ⇄ B1）：不經過結算畫面，也不轉場 */
function onSwitchFloor(level: number, carry: SaveData, pose?: CarPose): void {
  sfx.stopHum();
  carry.level = level;
  writeSave(carry);
  swapWarm(level, (g) => {
    if (carry.checkpoint === 'next') g.startFloor(carry);
    else g.loadFrom(carry);
    // 去 B1：從 B1 北牆的電梯出來；回 1F：從大廳左邊那台電梯出來
    g.arriveByElevator(pose, carry.checkpoint === 'next' ? 'any' : 'lift');
  });
}

function onEnding(ending: 'A' | 'B' | 'C' | 'D', _carry: SaveData): void {
  setState('modal');
  input.enabled = false;
  input.clear();
  input.releaseLock();
  ui.setHudVisible(false);
  sfx.stopHum();
  const g = game!;
  const stats = { time: fmtTimeLocal(g.playTime), kills: g.stats.kills, executions: g.stats.executions, deaths: g.stats.deaths, notes: g.notesTotal() };
  if (!profile.endingsSeen.includes(ending)) {
    profile.endingsSeen.push(ending);
    saveProfile();
  }
  deleteSave();
  ui.showEnding({ ...ENDINGS[ending](stats), endings: profile.endingsSeen }, goMenu);
}

function fmtTimeLocal(sec: number): string {
  const s = Math.floor(sec);
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

type EndStats = { time: string; kills: number; executions: number; deaths: number; notes: number };
const ENDINGS: Record<'A' | 'B' | 'C' | 'D', (s: EndStats) => { title: string; lines: string[]; tag: string; stats: EndStats }> = {
  A: (stats) => ({
    tag: '結局 A',
    title: '下班',
    lines: [
      '大門打開了。外面的空氣很冷，但很乾淨。',
      '手機震了一下。',
      '【小創】您的離職申請已核准。期待與您再次合作！',
      '小穎把手機關機，走進夜色裡。',
      '……明天，不用再打卡了。',
    ],
    stats,
  }),
  B: (stats) => ({
    tag: '結局 B',
    title: '被慰留',
    lines: [
      '「條件很好，對吧？」人資長笑著說。',
      '小穎在留任同意書上簽了名。',
      '早上 9:00　12F',
      '【小創】歡迎回來！今天也請多多指教。',
      '隔壁的同事轉過頭來。他的眼睛，發著綠光。',
    ],
    stats,
  }),
  C: (stats) => ({
    tag: '真結局',
    title: '最後一次打卡',
    lines: [
      '十五張筆記，十五個沒能離開的人。',
      '小穎把它們全部塞進打卡鐘。',
      '打卡鐘吐出一張紙：「全體員工，今日下班。」',
      '整棟大樓的燈，一層一層亮了起來。',
      '每一層樓的座位上，都有人站起來，走向電梯。',
      '這一次，電梯直達 1 樓。',
    ],
    stats,
  }),
  D: (stats) => ({
    tag: '隱藏結局',
    title: '全員下班',
    lines: [
      '地下室的主機停了。整棟大樓安靜得像第一次一樣。',
      '小穎推開大門。雨停了。',
      '身後，樓梯間傳來腳步聲。',
      '十四個人走了出來，揉著眼睛，像是睡了很久很久。',
      '有人小聲地問：「……現在幾點？」',
      '小穎回頭笑了一下：「下班時間。」',
    ],
    stats,
  }),
};

function disposeGame(): void {
  if (game) {
    game.dispose();
    game = null;
  }
}

/** 必須在使用者點擊／按鍵的事件中呼叫，才能鎖定滑鼠 */
function enterPlay(): void {
  ui.hideScreen();
  ui.setHudVisible(true);
  input.clear();
  input.enabled = true;
  setState('playing');
  if (!isTouch) {
    void input.requestLock().then((ok) => {
      if (!ok && state === 'playing') waitForClick();
    });
  }
}

/** 販賣機開著時放開滑鼠（不算暫停）；關掉後鎖回去 */
let cursorFree = false;
function setCursor(free: boolean): void {
  if (isTouch) return;
  cursorFree = free;
  if (free) input.releaseLock();
  else if (state === 'playing') {
    void input.requestLock().then((ok) => {
      if (!ok && state === 'playing') waitForClick();
    });
  }
}

function pause(): void {
  if (state !== 'playing' && state !== 'paused') return;
  setState('paused');
  input.enabled = false;
  input.clear();
  sfx.stopHum();
  game?.closeModal();
  ui.showPause({
    onResume: resume,
    onSave: () => {
      const why = game?.manualSaveBlocked();
      if (why) ui.showConfirm(why, pause, pause, '確定', '返回');
      else showSlotList('save');
    },
    onGuide: () => ui.showGuide(pause),
    onSettings: () => ui.showSettings(pause, true),
    onMenu: () => ui.showConfirm('最後一次存檔（打卡或手動儲存）後的進度將會遺失。', goMenu, pause, '回主選單'),
  });
}

function resume(): void {
  if (isTouch) {
    backToPlay();
    return;
  }
  void input.requestLock().then((ok) => {
    // 瀏覽器剛解除鎖定時可能拒絕，改成「點擊畫面回到工作」
    if (!ok) waitForClick();
  });
}

function waitForClick(): void {
  setState('paused');
  input.enabled = false;
  ui.showClickToResume(resume);
}

function backToPlay(): void {
  ui.hideScreen();
  input.clear();
  input.enabled = true;
  setState('playing');
  if (game?.mode === 'dark') sfx.startHum();
}

document.addEventListener('pointerlockchange', () => {
  if (isTouch) return;
  if (input.locked) {
    if (state === 'paused') backToPlay();
  } else if (state === 'playing' && !cursorFree) {
    // Esc 會強制解除鎖定 → 直接開暫停選單
    pause();
  }
});

// 切換分頁、縮小視窗：自動暫停（UI 文件 §15）
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') {
    input.releaseLock();
    pause();
  }
});
window.addEventListener('blur', () => {
  if (state === 'playing' && isTouch) pause();
});

// 遊戲中離開頁面的提示
// 開發版（start.bat）每次存檔會自動重新整理，不跳離開確認
window.addEventListener('beforeunload', (e) => {
  if (import.meta.env.DEV) return;
  if (state === 'playing' || state === 'paused') e.preventDefault();
});

function onDeath(info: { cause: string; time: string }): void {
  setState('modal');
  input.enabled = false;
  input.clear();
  input.releaseLock();
  ui.setHudVisible(false);
  // 死亡次數寫回存檔
  const r = readSave();
  if (r.ok) {
    r.data.stats.deaths++;
    writeSave(r.data);
  }
  const first = !profile.retainedSeen;
  profile.retainedSeen = true;
  saveProfile();
  ui.showRetained(first, info, continueGame, goMenu);
}

function onEnd(stats: { time: string; kills: number; executions: number; deaths: number; notes: number }): void {
  setState('modal');
  input.enabled = false;
  input.releaseLock();
  ui.setHudVisible(false);
  sfx.stopHum();
  ui.showEnd(stats, goMenu);
}

// 測試用：網址加上 ?debug 才會開啟
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as Record<string, unknown>).__xyk = {
    game: () => game,
    state: () => state,
    input,
    forcePlay: backToPlay,
    /** 測試用：回主選單、從存檔繼續 */
    goMenu: () => goMenu(),
    continueGame: () => continueGame(),
    /** 所有壁畫拼成一張圖（列＝題材、欄＝恐怖程度 0～4） */
    muralSheet: () => {
      const c = document.createElement('canvas');
      c.width = MURAL_W * 5 * 3;
      c.height = MURAL_H * MURAL_SUBJECTS * 3;
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      for (let s = 0; s < MURAL_SUBJECTS; s++)
        for (let d = 0; d < 5; d++) g.drawImage(muralMaterial(s, d).map!.image as HTMLCanvasElement, d * MURAL_W * 3, s * MURAL_H * 3, MURAL_W * 3, MURAL_H * 3);
      return c.toDataURL();
    },
  };
}

// ───────────────────── 主迴圈 ─────────────────────
let last = performance.now();
/**
 * 每秒最多畫幾張：
 *   省電模式 30；手機 60（120Hz 的手機不用畫兩倍，省電又不燙）；電腦不限（高更新率螢幕照樣順）
 *   暫停、選單這些畫面不會動太多，最多 30
 */
function frameGap(): number {
  if (settings.batterySaver || state !== 'playing') return 1000 / 30;
  return isTouch ? 1000 / 60 : 0;
}
function frame(now: number): void {
  // 還沒到下一張的時間：這次 vsync 跳過（留 2ms 誤差，不然 60Hz 螢幕會掉到 30）
  if (now - last < frameGap() - 2) {
    requestAnimationFrame(frame);
    return;
  }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game) {
    if (state === 'playing') {
      if (input.consume('pause')) pause();
      else game.update(dt);
    } else game.sync();
    // 詭異濾鏡：先畫進貼圖，最後再加後製畫到螢幕上
    const fx = post.enabled;
    if (fx) post.begin();
    renderer.render(game.scene, game.camera);
    // 第一人稱武器：清掉深度再畫，永遠在最上面
    const vm = ui.vm3d;
    if (vm.visible) {
      vm.update(state === 'playing' ? dt : 0, game.viewInfo());
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(vm.scene, vm.camera);
      renderer.autoClear = true;
    }
    if (fx) post.finish(dt, game.fxState(), state === 'playing');
  } else {
    renderer.clear();
  }
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 手機瀏覽器有時會一直用舊的 index.html：開啟時偷偷問一下線上最新版，不一樣就重新載入一次
if (import.meta.env.PROD) {
  void (async () => {
    try {
      const html = await (await fetch(`./?nocache=${Date.now()}`, { cache: 'no-store' })).text();
      const latest = html.match(/assets\/index-[\w-]+\.js/)?.[0];
      const mine = Array.from(document.scripts).map((s) => s.src).find((u) => /assets\/index-/.test(u));
      if (latest && mine && !mine.includes(latest) && sessionStorage.getItem('xyk_reloaded') !== latest) {
        sessionStorage.setItem('xyk_reloaded', latest);
        location.reload();
      }
    } catch {
      // 離線就算了
    }
  })();
}
