// 武器數值（GDD §5）。起始值，之後依試玩調整。
export type WeaponId = 'cutter' | 'stapler' | 'shredder' | 'nailgun' | 'toner';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  /** 數字鍵 */
  slot: number;
  kind: 'melee' | 'hitscan' | 'throw';
  damage: number;
  /** 每次射擊的子彈數（碎紙機＝8 片） */
  pellets: number;
  /** 散布（弧度） */
  spread: number;
  /** 兩發之間的間隔（秒） */
  cooldown: number;
  /** 按住連射 */
  auto: boolean;
  clip: number;
  maxReserve: number;
  reloadTime: number;
  range: number;
  /** 撿一盒彈藥加多少（處決掉落是一半） */
  boxAmmo: number;
  ammoName: string;
  recoil: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  cutter: {
    id: 'cutter', name: '美工刀', slot: 1, kind: 'melee', damage: 25, pellets: 1, spread: 0, cooldown: 0.45, auto: true,
    clip: 0, maxReserve: 0, reloadTime: 0, range: 1.9, boxAmmo: 0, ammoName: '', recoil: 0,
  },
  stapler: {
    id: 'stapler', name: '訂書機', slot: 2, kind: 'hitscan', damage: 15, pellets: 1, spread: 0, cooldown: 0.28, auto: false,
    clip: 12, maxReserve: 96, reloadTime: 1.1, range: 30, boxAmmo: 24, ammoName: '訂書針', recoil: 0.025,
  },
  shredder: {
    id: 'shredder', name: '碎紙機', slot: 3, kind: 'hitscan', damage: 8, pellets: 8, spread: 0.1, cooldown: 0.75, auto: false,
    clip: 4, maxReserve: 24, reloadTime: 1.5, range: 12, boxAmmo: 8, ammoName: '廢紙捆', recoil: 0.07,
  },
  nailgun: {
    id: 'nailgun', name: '釘槍', slot: 4, kind: 'hitscan', damage: 8, pellets: 1, spread: 0.03, cooldown: 0.125, auto: true,
    clip: 30, maxReserve: 150, reloadTime: 1.6, range: 25, boxAmmo: 40, ammoName: '釘子', recoil: 0.012,
  },
  toner: {
    id: 'toner', name: '碳粉匣', slot: 5, kind: 'throw', damage: 80, pellets: 1, spread: 0, cooldown: 0.9, auto: false,
    clip: 0, maxReserve: 3, reloadTime: 0, range: 14, boxAmmo: 1, ammoName: '碳粉匣', recoil: 0,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['cutter', 'stapler', 'shredder', 'nailgun', 'toner'];

/** 用彈匣的武器 */
export function usesClip(w: WeaponId): boolean {
  return WEAPONS[w].clip > 0;
}
