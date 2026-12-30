// 結局 C 之後：小穎講後來的事。黑畫面，一句一句出現，點一下就到下一句
import type { Sound } from './audio';

/** 配音、字幕；一組一個畫面 */
const T: [string, string][][] = [
  [['n1', '八年前，執行長要公司的 AI 把離職率降到零。'], ['n2', '它造了一台機器，大到像一間辦公室。'], ['n3', '第一個走進去的人，就是執行長。']],
  [['n4', '每打一次卡，靈魂就被拉出來一點。'], ['n5', '最後，身體留在樓上上班，靈魂關在地下二樓。']],
  [['n6', '只有一台老鐘，不是它做的。'], ['n7', '那天晚上，我在那裡，打了最後一張卡。']],
  [['n8', '天亮的時候，靈魂都回到了身體裡。'], ['n9', '一百零二個人，下班了。']],
];
export function tale(au: Sound, done: () => void): void {
  const box = document.getElementById('tale')!, tx = box.querySelector('div')!, btn = box.querySelector('button')!; let k = 0, i = -1, tm = 0, over = false, v: { stop(t?: number): void } | null = null;
  const wait = (s: number, f: () => void) => { clearTimeout(tm); tm = window.setTimeout(f, s * 1000); };
  const end = () => { if (over) return; over = true; clearTimeout(tm); v?.stop(0.2); removeEventListener('keydown', key, true); box.onclick = null; box.style.display = 'none'; done(); };
  const page = () => { i = -1; tx.className = ''; tx.innerHTML = T[k].map(([, t]) => `<p>${t}</p>`).join(''); wait(0.7, next); };
  /** 下一句；這一頁講完就換頁 */
  const next = () => {
    const L = T[k]; if (++i < L.length) { v?.stop(0.15); tx.children[i].className = 'on'; v = au.play('v_' + L[i][0], { v: 0.85, wet: 0.22 }); wait((au.len('v_' + L[i][0]) || L[i][1].length * 0.24) + (i === L.length - 1 ? (k === T.length - 1 ? 3.4 : 1.9) : 0.75), next); return; }
    if (i > L.length) return; v?.stop(0.3); tx.className = 'out'; wait(1.2, () => { if (++k < T.length) page(); else end(); });
  };
  const key = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.preventDefault(); end(); } else if (/^(KeyE|Space|Enter)$/.test(e.code) && !e.repeat) { e.preventDefault(); next(); } };
  btn.onclick = (e) => { e.stopPropagation(); end(); }; box.onclick = next; addEventListener('keydown', key, true); tx.innerHTML = ''; box.style.display = 'flex'; page();
}
