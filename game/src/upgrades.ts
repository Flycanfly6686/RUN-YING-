// 員工福利販賣機（GDD §5.2）：用「加班費」購買小幅升級

export interface Upgrade {
  id: string;
  name: string;
  desc: string;
  price: number;
  /** 搞笑用的已售完品項 */
  soldOut?: boolean;
  soldOutText?: string;
}

/** 處決與擊倒獲得的加班費 */
export const PAY = {
  execution: 200,
  kill: 50,
};

/**
 * 彈藥補給（每台販賣機都有，可以重複買）：身上有那把槍才會列出來
 * 一次買一盒（數量跟地上撿到的一樣）；備彈滿了就不能買
 */
export const AMMO_SHOP: { weapon: 'stapler' | 'shredder' | 'nailgun' | 'toner'; name: string; price: number }[] = [
  { weapon: 'stapler', name: '訂書針（一盒）', price: 60 },
  { weapon: 'shredder', name: '廢紙捆（一綑）', price: 80 },
  { weapon: 'nailgun', name: '釘子（一盒）', price: 80 },
  { weapon: 'toner', name: '碳粉匣（一個）', price: 150 },
];

/** 12F 茶水間的販賣機 */
export const SHOP_12F: Upgrade[] = [
  { id: 'raise', name: '年度調薪 1%', desc: '訂書機彈匣 12 → 16', price: 400 },
  { id: 'tools', name: '效率工具補助', desc: '換彈時間縮短約 30%', price: 300 },
  { id: 'energy', name: '加班誤餐費', desc: '撿到的血量、急救箱效果 +50%', price: 300 },
  { id: 'trip', name: '員工旅遊', desc: '本年度取消', price: 0, soldOut: true, soldOutText: '「員工旅遊：本年度取消。感謝您的體諒。」' },
];

/** 9F 茶水間 */
export const SHOP_9F: Upgrade[] = [
  { id: 'flex', name: '彈性工時', desc: '閃避冷卻 1.5 → 1.0 秒', price: 300 },
  { id: 'warranty', name: '碎紙機保固延長', desc: '碎紙機彈匣 4 → 6', price: 400 },
  { id: 'tools', name: '效率工具補助', desc: '換彈時間縮短約 30%', price: 300 },
  { id: 'yearend', name: '年終獎金', desc: '依公司營運狀況發放', price: 0, soldOut: true, soldOutText: '「年終獎金：依公司營運狀況發放。」' },
];

/** 7F 機房旁 */
export const SHOP_7F: Upgrade[] = [
  { id: 'health', name: '健康檢查補助', desc: '血量上限 100 → 120', price: 500 },
  { id: 'bonus', name: '績效獎金', desc: '處決的加班費 +50%', price: 400 },
  { id: 'energy', name: '加班誤餐費', desc: '撿到的血量、急救箱效果 +50%', price: 300 },
  { id: 'trip', name: '員工旅遊', desc: '本年度取消', price: 0, soldOut: true, soldOutText: '「員工旅遊：本年度取消。明年也是。」' },
];

/** 4F 人資部（諷刺：人資部的販賣機最「福利」） */
export const SHOP_4F: Upgrade[] = [
  { id: 'vest', name: '防護背心（勞保）', desc: '每次打卡給 25 護甲', price: 500 },
  { id: 'flex', name: '彈性工時', desc: '閃避冷卻 1.5 → 1.0 秒', price: 300 },
  { id: 'health', name: '健康檢查補助', desc: '血量上限 100 → 120', price: 500 },
  { id: 'resign', name: '離職面談', desc: '已預約（排隊中：第 9,999 位）', price: 0, soldOut: true, soldOutText: '「離職面談：您的預約已排入佇列。」' },
];

/** 2F 執行長室前 */
export const SHOP_2F: Upgrade[] = [
  { id: 'bonus', name: '績效獎金', desc: '處決的加班費 +50%', price: 400 },
  { id: 'raise', name: '年度調薪 1%', desc: '訂書機彈匣 12 → 16', price: 400 },
  { id: 'warranty', name: '碎紙機保固延長', desc: '碎紙機彈匣 4 → 6', price: 400 },
  { id: 'stock', name: '員工認股', desc: '已全數由執行長認購', price: 0, soldOut: true, soldOutText: '「員工認股：已全數由執行長認購。」' },
];
