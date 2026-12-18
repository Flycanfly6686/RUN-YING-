// 員工福利販賣機（GDD §5.2）：用「加班費」購買小幅升級

export interface Upgrade {
  id: string;
  name: string;
  desc: string;
  price: number;
  /** 搞笑用的已售完品項 */
  soldOut?: boolean;
}

/** 處決與擊倒獲得的加班費 */
export const PAY = {
  execution: 200,
  kill: 50,
};

/** 12F 茶水間的販賣機 */
export const SHOP_12F: Upgrade[] = [
  { id: 'raise', name: '年度調薪 1%', desc: '訂書機彈匣 12 → 16', price: 400 },
  { id: 'tools', name: '效率工具補助', desc: '換彈時間 1.1 → 0.75 秒', price: 300 },
  { id: 'energy', name: '節能補助', desc: '手電筒 90 → 120 秒', price: 300 },
  { id: 'trip', name: '員工旅遊', desc: '本年度取消', price: 0, soldOut: true },
];
