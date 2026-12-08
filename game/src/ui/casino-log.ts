/**
 * 牌局記錄 (the user 2026-11-26: 「把歷史牌局的結果在遊戲畫面右上角顯示…比如上一局金貝貝21點輸了我400籌碼，有時候一眼過去
 * 太快沒看清…和那些狀態欄一樣…點擊可以打開，點擊收縮箭頭可以縮回去」, then 「啥都記」): on 大富翁城, a strip at the map's
 * top right (under the 狀態條, same look) with the newest casino result; a tap opens the last ones, the arrow folds it.
 * Everything at the casino goes in: the halls (who won or lost how much to whom), 輪盤 / 骰寶 / 比大小, the 拉霸機's
 * games (a big win marked), 莊家不在's automatic wins. Display only; kept for the game on screen (not in the save).
 */
import type { Game } from '../core/game';
import { CHARACTERS, playerName } from '../core/characters';
import type { SpriteBank } from './sprites';
import { fmtMoney } from './finale';
import './status-strip.css';
import './casino-log.css';

const FOLD_KEY = 'rich4.casinoLogFold';
const KEEP = 40;
const ABOVE = '.ss:not(.cl), .net-hud, .net-tags, .sp-count, .sp-bar, .trial-end, .chb, .wb, .pc-btn, .rt-rank, .rt-timer';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export interface LogEntry { p: number; text: string; net: number; day: number }

class CasinoLog {
  private el: HTMLElement | null = null;
  private game: Game | null = null;
  private bank: SpriteBank | null = null;
  private stage: HTMLElement | null = null;
  private items: LogEntry[] = [];
  private folded = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  /** On a casino map's screen (main.ts). */
  mount(stage: HTMLElement, game: Game, bank: SpriteBank) {
    this.dispose();
    this.stage = stage; this.game = game; this.bank = bank; this.items = [];
    try { this.folded = localStorage.getItem(FOLD_KEY) === '1'; } catch { /* not kept */ }
    const el = document.createElement('div');
    el.className = 'ss cl';
    el.hidden = true;
    el.innerHTML = '<button class="ss-tog" type="button" aria-label="收起牌局記錄"></button><button class="ss-main" type="button" aria-label="牌局記錄"><span class="ss-line"></span><span class="ss-n"></span></button><div class="ss-list" hidden></div>';
    const list = el.querySelector<HTMLElement>('.ss-list')!;
    el.querySelector<HTMLButtonElement>('.ss-tog')!.onclick = e => { e.stopPropagation(); this.setFolded(!this.folded); };
    el.querySelector<HTMLButtonElement>('.ss-main')!.onclick = e => {
      e.stopPropagation();
      if (this.folded) { this.setFolded(false); return; }
      list.hidden = !list.hidden;
      this.render();
    };
    list.onclick = e => { e.stopPropagation(); };   // (scrolled, not closed: a tap on the strip or outside closes it)
    stage.addEventListener('pointerdown', e => { if (!list.hidden && !el.contains(e.target as Node)) list.hidden = true; }, true);
    stage.append(el);
    this.el = el;
    this.applyFold();
    this.timer = setInterval(() => this.place(), 1500);
  }
  dispose() { if (this.timer) clearInterval(this.timer); this.timer = undefined; this.el?.remove(); this.el = null; }

  /** One result (the casino screens call it as each result is shown). */
  add(game: Game, p: number, text: string, net: number) {
    if (game !== this.game || !this.el) return;
    this.items.unshift({ p, text, net, day: game.daysElapsed });
    if (this.items.length > KEEP) this.items.length = KEEP;
    this.el.hidden = false;
    this.render(true);
    this.place();
  }

  private setFolded(v: boolean) {
    this.folded = v;
    try { localStorage.setItem(FOLD_KEY, v ? '1' : '0'); } catch { /* not kept */ }
    this.applyFold();
  }
  private applyFold() {
    if (!this.el) return;
    this.el.classList.toggle('folded', this.folded);
    const tog = this.el.querySelector<HTMLButtonElement>('.ss-tog')!;
    tog.textContent = this.folded ? '◀' : '▶';
    if (this.folded) this.el.querySelector<HTMLElement>('.ss-list')!.hidden = true;
    this.render();
  }
  private face(p: number): string {
    const pl = this.game?.players[p];
    if (!pl || !this.bank) return '<i class="ss-dot"></i>';
    const f = this.bank.art('Data', 2, pl.character), c = hex(CHARACTERS[pl.character]?.color ?? 0xffe14a);
    return f ? `<img class="ss-face" style="--c:${c}" src="${f.src}" alt="">` : `<i class="ss-dot" style="--c:${c}"></i>`;
  }
  private row(e: LogEntry): string {
    return `${this.face(e.p)}<span class="ss-t cl-t ${e.net > 0 ? 'up' : e.net < 0 ? 'down' : ''}">${esc(e.text)}</span>`;
  }
  private render(roll = false) {
    const el = this.el;
    if (!el || !this.items.length) return;
    const line = el.querySelector<HTMLElement>('.ss-line')!;
    line.innerHTML = this.row(this.items[0]);
    if (roll) { line.classList.remove('roll'); void line.offsetWidth; line.classList.add('roll'); }
    el.querySelector<HTMLElement>('.ss-n')!.textContent = '';
    const list = el.querySelector<HTMLElement>('.ss-list')!;
    if (!list.hidden) {
      let day = -1;
      list.innerHTML = '<div class="cl-head">牌局記錄</div>' + this.items.map(e => {
        const d = e.day !== day ? `<div class="cl-day">第 ${e.day + 1} 天</div>` : '';
        day = e.day;
        return `${d}<div class="ss-row">${this.row(e)}</div>`;
      }).join('');
    }
  }
  /** Under the 狀態條 and whatever else is at the top right. */
  private place() {
    const el = this.el, stage = this.stage;
    if (!el || !stage || el.hidden) return;
    const shell = stage.parentElement ?? stage, a = stage.getBoundingClientRect(), w = el.offsetWidth || 160;
    let top = 6;
    for (const o of shell.querySelectorAll<HTMLElement>(ABOVE)) {
      if (o === el || o.hidden) continue;
      const r = o.getBoundingClientRect();
      if (!r.width || !r.height || r.top > a.top + 260 || r.bottom < a.top) continue;
      if (r.right < a.right - w - 6 || r.left > a.right) continue;
      // (the 狀態條's open list does not push it down: only its strip)
      const h = o.classList.contains('ss') ? Math.min(r.height, 30) : r.height;
      top = Math.max(top, Math.round(r.top + h - a.top + 4));
    }
    if (el.style.top !== `${top}px`) el.style.top = `${top}px`;
  }
}
export const casinoLog = new CasinoLog();

const m = (n: number) => fmtMoney(Math.abs(n));
const who = (g: Game, p: number) => playerName(g.players[p]);
const GAME_WORD: Record<string, string> = { blackjack: '21點', holdem: '德州撲克', baccarat: '百家樂', zjh: '炸金花', niuniu: '牛牛', roulette: '輪盤', sicbo: '骰寶' };

/** A hall's result: 「金貝貝 21點 輸給宮本寶藏 400籌碼」. */
export function logHall(g: Game, p: number, banker: number, game: string, net: number) {
  const word = GAME_WORD[game] ?? '賭場';
  const text = net > 0 ? `${who(g, p)} ${word} 贏了${who(g, banker)} ${m(net)}` : net < 0 ? `${who(g, p)} ${word} 輸給${who(g, banker)} ${m(net)}` : `${who(g, p)} ${word} 和${who(g, banker)}平手`;
  casinoLog.add(g, p, text, net);
}
/** A square game's: 「金貝貝 輪盤 贏 1,200籌碼（公共獎池）」. */
export function logSquare(g: Game, p: number, game: string, net: number, pool: boolean) {
  const src = pool ? '公共獎池' : '莊家';
  casinoLog.add(g, p, net > 0 ? `${who(g, p)} ${game} 贏 ${m(net)}（${src}付）` : `${who(g, p)} ${game} 輸 ${m(net)}（進${src}）`, net);
}
/** A run of 拉霸 games: 「金貝貝 拉霸 5局 贏 3,200」, a big win on its own line. */
export function logSlot(g: Game, p: number, games: number, net: number, big: string) {
  casinoLog.add(g, p, `${who(g, p)} 拉霸${games > 1 ? ` ${games}局` : ''} ${big ? `${big} ` : ''}${net >= 0 ? '贏' : '輸'} ${m(net)}`, net);
}
/** 莊家不在: the visitor's automatic win. */
export function logAuto(g: Game, p: number, banker: number, amount: number) {
  casinoLog.add(g, p, `${who(g, p)} 莊家${who(g, banker)}不在 自動贏 ${m(amount)}`, amount);
}
