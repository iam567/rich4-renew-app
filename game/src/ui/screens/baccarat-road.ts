/**
 * 路單 of 大富翁城's 百家樂 halls (the user 2026-11-26: 「百家樂…專業賭場裡有那種點點的分佈圖」「加上吧 統計全圖的結果
 * 顯得專業一點」「做得漂亮一點 橫豎屏都要考慮到」): the map's hands (core/casino-rules.ts road) as the board a real table
 * shows — the counts and shares of 莊 / 閒 / 和, the 珠盤路 (each hand a filled bead, column by column) and the 大路
 * (a streak down a column, a new column when the winner changes, a long dragon turning right at the bottom, a 和 a
 * green slash on the last mark). The newest mark glows. Display only.
 */
import './baccarat-road.css';

export type RoadMark = 'B' | 'P' | 'T';
const ROWS = 6;
const WORD: Record<RoadMark, string> = { B: '莊', P: '閒', T: '和' };

/** The 大路's cells: column, row, the winner and the 和 that followed it. */
export function bigRoad(road: readonly RoadMark[]): { c: number; r: number; w: 'B' | 'P'; ties: number; last: boolean }[] {
  const cells: { c: number; r: number; w: 'B' | 'P'; ties: number; last: boolean }[] = [];
  const used = new Set<string>();
  let start = -1, cur: { c: number; r: number } | null = null, last: 'B' | 'P' | null = null, lead = 0;
  road.forEach((m, i) => {
    if (m === 'T') { const x = cells[cells.length - 1]; if (x) x.ties++; else lead++; return; }
    if (m !== last || !cur) {
      start += 1;
      while (used.has(`${start},0`)) start += 1;
      cur = { c: start, r: 0 };
    } else {
      // down the column; at the bottom or blocked, the dragon's tail turns right
      cur = cur.r < ROWS - 1 && !used.has(`${cur.c},${cur.r + 1}`) ? { c: cur.c, r: cur.r + 1 } : { c: cur.c + 1, r: cur.r };
    }
    used.add(`${cur.c},${cur.r}`);
    cells.push({ c: cur.c, r: cur.r, w: m, ties: cells.length === 0 ? lead : 0, last: i === road.length - 1 });
    last = m;
  });
  const t = road[road.length - 1];
  if (t === 'T' && cells.length) cells[cells.length - 1].last = true;
  return cells;
}

/**
 * The board: `beadCols` columns of the 珠盤路 and `bigCols` of the 大路 (the newest columns), at `cell` px a cell.
 */
export function roadHtml(road: readonly RoadMark[], beadCols: number, bigCols: number, cell = 13): string {
  const n = road.length, b = road.filter(m => m === 'B').length, p = road.filter(m => m === 'P').length, t = n - b - p;
  const pct = (x: number) => (n ? `${Math.round((x * 100) / n)}%` : '—');
  // 珠盤路: the newest beadCols columns of six (the columns stay where the first hand put them)
  const total = Math.ceil(n / ROWS), beadStart = total <= beadCols ? 0 : (total - beadCols) * ROWS;
  const beads = road.slice(beadStart).map((m, i) => {
    const c = Math.floor(i / ROWS), r = i % ROWS, newest = beadStart + i === n - 1;
    return `<i class="br-bead ${m}${newest ? ' new' : ''}" style="grid-column:${c + 1};grid-row:${r + 1}">${WORD[m]}</i>`;
  }).join('');
  // 大路: its newest bigCols columns
  const cells = bigRoad(road), maxC = cells.reduce((x, k) => Math.max(x, k.c), -1), off = Math.max(0, maxC + 1 - bigCols);
  const big = cells.filter(k => k.c >= off).map(k =>
    `<i class="br-ring ${k.w}${k.last ? ' new' : ''}" style="grid-column:${k.c - off + 1};grid-row:${k.r + 1}">${k.ties ? `<s></s>${k.ties > 1 ? `<b>${k.ties}</b>` : ''}` : ''}</i>`).join('');
  const grid = (cls: string, cols: number, inner: string) =>
    `<div class="br-grid ${cls}" style="--cols:${cols};--cell:${cell}px">${inner}</div>`;
  return `<div class="br" style="--cell:${cell}px">
    <div class="br-stats"><b class="br-title">路單</b>
      <span class="B"><i>莊</i>${b}<em>${pct(b)}</em></span><span class="P"><i>閒</i>${p}<em>${pct(p)}</em></span><span class="T"><i>和</i>${t}<em>${pct(t)}</em></span>
      <small>全圖 ${n} 局</small></div>
    <div class="br-board"><small>珠盤路</small>${grid('bead', beadCols, beads)}</div>
    <div class="br-board wide"><small>大路</small>${grid('big', bigCols, big)}</div>
  </div>`;
}
