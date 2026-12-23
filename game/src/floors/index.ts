// 樓層表：1＝12F、2＝9F、3＝7F、4＝4F、5＝2F、6＝1F、7＝B1（隱藏，從 1F 電梯進去）（存檔的 level 欄位）
import type { Game, GameCallbacks } from '../game';
import type { Input } from '../input';
import type { UI } from '../ui';
import { Floor12 } from './floor12';
import { Floor9 } from './floor9';
import { Floor7 } from './floor7';
import { Floor4 } from './floor4';
import { Floor2 } from './floor2';
import { Floor1 } from './floor1';
import { FloorB1 } from './floorB1';

type FloorCtor = new (ui: UI, input: Input, cb: GameCallbacks) => Game;

const FLOORS: FloorCtor[] = [Floor12, Floor9, Floor7, Floor4, Floor2, Floor1, FloorB1];

export const FLOOR_COUNT = FLOORS.length;

export function makeFloor(n: number, ui: UI, input: Input, cb: GameCallbacks): Game {
  const C = FLOORS[Math.max(1, Math.min(FLOORS.length, n)) - 1];
  return new C(ui, input, cb);
}
