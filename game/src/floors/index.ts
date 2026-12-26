// 樓層表：1＝12F、2＝9F、3＝7F、4＝4F、5＝2F、6＝1F、7＝B1（隱藏，從 1F 電梯進去）（存檔的 level 欄位）
//
// 每一層是分開的檔案，用到才下載（網頁第一次打開比較快）：
//   主選單一出來就先下載「會用到的那一層」，其他樓層趁玩家在玩的時候慢慢載
//   搭電梯的十幾秒裡下一層一定早就載好了
import type { Game, GameCallbacks } from '../game';
import type { Input } from '../input';
import type { UI } from '../ui';

type FloorCtor = new (ui: UI, input: Input, cb: GameCallbacks) => Game;

const LOADERS: (() => Promise<FloorCtor>)[] = [
  () => import('./floor12').then((m) => m.Floor12),
  () => import('./floor9').then((m) => m.Floor9),
  () => import('./floor7').then((m) => m.Floor7),
  () => import('./floor4').then((m) => m.Floor4),
  () => import('./floor2').then((m) => m.Floor2),
  () => import('./floor1').then((m) => m.Floor1),
  () => import('./floorB1').then((m) => m.FloorB1),
];

export const FLOOR_COUNT = LOADERS.length;

const loaded: (FloorCtor | undefined)[] = [];
const pending: (Promise<FloorCtor> | undefined)[] = [];

function idx(n: number): number {
  return Math.max(1, Math.min(FLOOR_COUNT, n)) - 1;
}

/** 下載某一層（已經載好／正在載就不會重複下載）。網路斷掉失敗的話，下次再叫會重試 */
export function loadFloor(n: number): Promise<FloorCtor> {
  const i = idx(n);
  const ok = loaded[i];
  if (ok) return Promise.resolve(ok);
  let p = pending[i];
  if (!p) {
    p = LOADERS[i]().then(
      (C) => {
        loaded[i] = C;
        return C;
      },
      (e) => {
        pending[i] = undefined;
        throw e;
      },
    );
    pending[i] = p;
  }
  return p;
}

export function floorReady(n: number): boolean {
  return !!loaded[idx(n)];
}

/** 趁空檔把其他樓層一層一層載下來（從 from 那層往下） */
export function preloadFloors(from = 1): void {
  const order: number[] = [];
  for (let k = 0; k < FLOOR_COUNT; k++) order.push(((from - 1 + k) % FLOOR_COUNT) + 1);
  const next = (): void => {
    const n = order.shift();
    if (n === undefined) return;
    const go = (): void => {
      loadFloor(n).then(next, next);
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(go, { timeout: 2000 });
    else setTimeout(go, 200);
  };
  next();
}

/** 建立某一層。那一層要先 loadFloor() 載好 */
export function makeFloor(n: number, ui: UI, input: Input, cb: GameCallbacks): Game {
  const C = loaded[idx(n)];
  if (!C) throw new Error(`樓層 ${n} 還沒載入`);
  return new C(ui, input, cb);
}
