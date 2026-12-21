// 武器數值（GDD §5）。起始值，之後依試玩調整。
export type WeaponId = 'cutter' | 'keyboard' | 'umbrella' | 'extinguisher' | 'golf' | 'stapler' | 'shredder' | 'nailgun' | 'toner';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  /** 數字鍵 */
  slot: number;
  kind: 'melee' | 'hitscan' | 'throw';
  damage: number;
  /** 每次射擊的子彈數（碎紙機＝8 片；每片各自算命中、距離、爆頭） */
  pellets: number;
  /** 打頭的傷害倍率 */
  headMul?: number;
  /** 距離衰減：[開始衰減的距離, 衰減到底的距離, 最低倍率] */
  falloff?: [number, number, number];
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
  /** 每發往上踢多少（弧度）；連射會累積，停手後回正 */
  recoil: number;
  /** 每發左右亂飄多少（弧度，正負隨機） */
  recoilH: number;
  /** 每發增加多少散布（弧度）；第一發最準 */
  bloom: number;
  /** 散布最多加到多少 */
  bloomMax: number;
  /** 槍枝畫面往後彈的強度 */
  vmKick: number;
  /** 近戰：揮出去多久才打中（秒） */
  hitDelay?: number;
  /** 近戰：前方多寬（與正前方夾角的 cos，越小越寬） */
  arc?: number;
  /** 近戰：一次最多打幾個 */
  targets?: number;
  /** 近戰：擊退幾公尺 */
  knock?: number;
  /** 近戰：讓敵人踉蹌幾秒 */
  stagger?: number;
  /** 近戰：打頭目的倍率 */
  bossMul?: number;
  /** 近戰：按住蓄力（滿蓄力的傷害倍率） */
  chargeMul?: number;
  /** 近戰：右鍵撐開可以擋前方飛來的東西 */
  block?: boolean;
  /** 撿到時的說明 */
  desc?: string;
}

const MELEE_BASE = { pellets: 1, spread: 0, auto: true, clip: 0, maxReserve: 0, reloadTime: 0, boxAmmo: 0, ammoName: '', recoil: 0, recoilH: 0, bloom: 0, bloomMax: 0, vmKick: 0, slot: 1, kind: 'melee' as const };

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  cutter: {
    ...MELEE_BASE, id: 'cutter', name: '美工刀', damage: 25, cooldown: 0.4, range: 1.9,
    hitDelay: 0.06, arc: 0.55, targets: 1, desc: '最快，傷害低',
  },
  keyboard: {
    ...MELEE_BASE, id: 'keyboard', name: '鍵盤', damage: 20, cooldown: 0.62, range: 2.2,
    hitDelay: 0.2, arc: 0.1, targets: 3, knock: 1.1, desc: '橫掃，一次打到 3 個人並擊退',
  },
  umbrella: {
    ...MELEE_BASE, id: 'umbrella', name: '長柄雨傘', damage: 18, cooldown: 0.5, range: 3.0,
    hitDelay: 0.1, arc: 0.8, targets: 1, knock: 0.5, block: true, desc: '攻擊最遠；按住右鍵撐傘，擋住前方的名片和投影片',
  },
  extinguisher: {
    ...MELEE_BASE, id: 'extinguisher', name: '滅火器', damage: 50, cooldown: 1.15, range: 2.1,
    hitDelay: 0.42, arc: 0.4, targets: 2, knock: 0.6, stagger: 1.6, desc: '很慢很痛，打中會讓人踉蹌，還會噴出白霧',
  },
  golf: {
    ...MELEE_BASE, id: 'golf', name: '高爾夫球桿', damage: 22, cooldown: 0.7, range: 2.4, auto: false,
    hitDelay: 0.1, arc: 0.5, targets: 1, knock: 1.4, bossMul: 1.6, chargeMul: 3.4, desc: '按住蓄力、放開揮擊，打頭目特別痛',
  },
  stapler: {
    id: 'stapler', name: '訂書手槍', slot: 2, kind: 'hitscan', damage: 15, pellets: 1, headMul: 2.5, falloff: [12, 30, 0.7], spread: 0, cooldown: 0.28, auto: false,
    clip: 12, maxReserve: 96, reloadTime: 1.1, range: 30, boxAmmo: 24, ammoName: '訂書針',
    recoil: 0.045, recoilH: 0.012, bloom: 0.014, bloomMax: 0.045, vmKick: 1,
  },
  shredder: {
    id: 'shredder', name: '碎紙霰彈槍', slot: 3, kind: 'hitscan', damage: 9, pellets: 8, headMul: 1.5, falloff: [4, 12, 0.3], spread: 0.1, cooldown: 0.75, auto: false,
    clip: 4, maxReserve: 24, reloadTime: 1.5, range: 12, boxAmmo: 8, ammoName: '廢紙捆',
    recoil: 0.13, recoilH: 0.035, bloom: 0, bloomMax: 0, vmKick: 2.4,
  },
  nailgun: {
    id: 'nailgun', name: '釘槍', slot: 4, kind: 'hitscan', damage: 8, pellets: 1, headMul: 2, falloff: [12, 25, 0.6], spread: 0.03, cooldown: 0.125, auto: true,
    clip: 30, maxReserve: 150, reloadTime: 1.6, range: 25, boxAmmo: 40, ammoName: '釘子',
    recoil: 0.022, recoilH: 0.016, bloom: 0.005, bloomMax: 0.06, vmKick: 0.6,
  },
  toner: {
    id: 'toner', name: '碳粉匣', slot: 5, kind: 'throw', damage: 80, pellets: 1, spread: 0, cooldown: 0.9, auto: false,
    clip: 0, maxReserve: 3, reloadTime: 0, range: 14, boxAmmo: 1, ammoName: '碳粉匣', recoil: 0, recoilH: 0, bloom: 0, bloomMax: 0, vmKick: 0,
  },
};

export const MELEE: WeaponId[] = ['cutter', 'keyboard', 'umbrella', 'extinguisher', 'golf'];
export const WEAPON_ORDER: WeaponId[] = [...MELEE, 'stapler', 'shredder', 'nailgun', 'toner'];

export function isMelee(w: WeaponId): boolean {
  return WEAPONS[w].kind === 'melee';
}

/** 用彈匣的武器 */
export function usesClip(w: WeaponId): boolean {
  return WEAPONS[w].clip > 0;
}

// ───────────────────── 武器改裝（IT 部設備改裝，在販賣機買） ─────────────────────
export interface GunMod {
  id: string;
  weapon: WeaponId;
  name: string;
  desc: string;
  price: number;
  /** 倍率（乘上原本的值） */
  recoil?: number;
  bloom?: number;
  bloomMax?: number;
  cooldown?: number;
  spread?: number;
  /** 走路時的散布倍率 */
  moveSpread?: number;
  /** 傷害加多少 */
  damage?: number;
}

export const MODS: GunMod[] = [
  { id: 'mod_stapler_grip', weapon: 'stapler', name: '防滑握把貼', desc: '後座力 −35%', price: 300, recoil: 0.65 },
  { id: 'mod_stapler_spring', weapon: 'stapler', name: '強化彈簧', desc: '射速 +40%', price: 400, cooldown: 0.71 },
  { id: 'mod_stapler_laser', weapon: 'stapler', name: '雷射指示器', desc: '連射散布 −50%，走路射擊更準', price: 350, bloom: 0.5, bloomMax: 0.5, moveSpread: 0.4 },
  { id: 'mod_shredder_choke', weapon: 'shredder', name: '集束進紙口', desc: '散布 −35%（打得更遠）', price: 400, spread: 0.65 },
  { id: 'mod_shredder_stock', weapon: 'shredder', name: '減震槍托', desc: '後座力 −40%', price: 300, recoil: 0.6 },
  { id: 'mod_shredder_turbo', weapon: 'shredder', name: '渦輪馬達', desc: '射速 +35%', price: 450, cooldown: 0.74 },
  { id: 'mod_nailgun_grip', weapon: 'nailgun', name: '前握把', desc: '後座力 −35%', price: 350, recoil: 0.65 },
  { id: 'mod_nailgun_battery', weapon: 'nailgun', name: '高速電池', desc: '射速 +30%', price: 450, cooldown: 0.77 },
  { id: 'mod_nailgun_barrel', weapon: 'nailgun', name: '加長槍管', desc: '散布上限 −40%，傷害 +2', price: 400, bloomMax: 0.6, spread: 0.6, damage: 2 },
];

/** 套用改裝後的槍數值 */
export interface GunStats {
  damage: number;
  cooldown: number;
  spread: number;
  recoil: number;
  recoilH: number;
  bloom: number;
  bloomMax: number;
  moveSpread: number;
}

export function gunStats(w: WeaponId, owned: { has(id: string): boolean }): GunStats {
  const s = WEAPONS[w];
  const st: GunStats = {
    damage: s.damage,
    cooldown: s.cooldown,
    spread: s.spread,
    recoil: s.recoil,
    recoilH: s.recoilH,
    bloom: s.bloom,
    bloomMax: s.bloomMax,
    moveSpread: 1,
  };
  for (const m of MODS) {
    if (m.weapon !== w || !owned.has(m.id)) continue;
    if (m.recoil) {
      st.recoil *= m.recoil;
      st.recoilH *= m.recoil;
    }
    if (m.bloom) st.bloom *= m.bloom;
    if (m.bloomMax) st.bloomMax *= m.bloomMax;
    if (m.cooldown) st.cooldown *= m.cooldown;
    if (m.spread) st.spread *= m.spread;
    if (m.moveSpread) st.moveSpread *= m.moveSpread;
    if (m.damage) st.damage += m.damage;
  }
  return st;
}
