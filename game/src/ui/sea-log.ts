/**
 * 航海紀要 (盛世起航; the user 2026-12-07: 「每輪對手的操作，買了啥 賣了啥 碰到什麼事件有什麼損失啥的，也可以整理成小報，放在左下角」,
 * 「不要寫對手小報，寫成航海紀要」): a small strip at the map's bottom left — the 狀態條's look (status-strip.css) — with
 * the newest thing another ship did; a tap opens the whole sheet, ship by ship: what each bought and sold (also when
 * the trades themselves are not told on the map, core/shengshi.ts `hush`), what it met at sea and what that brought or
 * cost, its money in and out. Each ship's lines are its latest turn's (a new turn of that ship starts them again), so
 * the sheet reads as 「what the others did since I last played」. Display only: it reads the steps the game yields, is
 * not in the save, and never shows the reader's own ship.
 */
import type { Game } from '../core/game';
import type { Step } from '../core/types';
import { CHARACTERS, playerName } from '../core/characters';
import type { SpriteBank } from './sprites';
import './status-strip.css';
import './sea-log.css';

const FOLD_KEY = 'rich4.seaLogFold';
/** The most lines kept of one ship's turn (the newest stay). */
const KEEP = 12;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const money = (n: number) => Math.trunc(n).toLocaleString('en-US');
/** Who else takes or gives money at sea (core/shengshi.ts): the port, the gate, the yard, the 行會, the 學院, the sea. */
const PLACE: Record<number, string> = { [-4]: '港口', [-5]: '關口', [-6]: '造船廠', [-7]: '行會', [-8]: '學院', [-9]: '海上' };

export interface SeaLogLine { p: number; text: string; tone: '' | 'up' | 'down' }

/**
 * What a step tells of a ship, or nothing. `human(p)`: a human's trades come as quiet payments alone (the counter
 * says them), a computer's as its own line (so its payment for goods and for an upgrade is left out: said once).
 */
export function seaLogLines(s: Step, g: Game): SeaLogLine[] {
  if ('ask' in s) return [];
  const is = (p: unknown): p is number => typeof p === 'number' && p >= 0 && p < g.players.length;
  const name = (p: number) => playerName(g.players[p]);
  switch (s.t) {
    case 'say': {
      if (!is(s.p) || !s.text) return [];
      const text = s.text.replace(/\s*\n+\s*/g, '，').replace(/[。！]$/, '');
      return [{ p: s.p, text, tone: /賺 |得到|升到/.test(text) ? 'up' : /虧 |損失|失去|炸壞|被搶|扣/.test(text) ? 'down' : '' }];
    }
    case 'pay': {
      if (!s.amount) return [];
      const out: SeaLogLine[] = [];
      const said = (p: number, other: number) => !g.players[p].human && ((other === -4 && /^[買賣]/.test(s.reason) && s.reason !== '賣補給') || other === -6);
      if (is(s.from) && !said(s.from, s.to)) out.push({ p: s.from, text: `${s.reason}${is(s.to) ? `（付給${name(s.to)}）` : ''}　−${money(s.amount)}`, tone: 'down' });
      if (is(s.to) && !said(s.to, s.from)) out.push({ p: s.to, text: `${s.reason}${is(s.from) ? `（${name(s.from)}付的）` : PLACE[s.from] && !/^[買賣]/.test(s.reason) ? `（${PLACE[s.from]}）` : ''}　+${money(s.amount)}`, tone: 'up' });
      return out;
    }
    case 'points':
      return is(s.p) && s.amount ? [{ p: s.p, text: `${s.amount > 0 ? '得到' : '失去'} ${Math.abs(s.amount)} 點券`, tone: s.amount > 0 ? 'up' : 'down' }] : [];
    case 'fx': {
      if (!is(s.p)) return [];
      const d = s.data ?? {};
      if (s.kind === 'fate' || s.kind === 'news') {
        const lines = String(d.text ?? '').split('\n').map(x => x.trim()).filter(Boolean), head = String(d.head ?? '');
        if (!head && !lines.length) return [];
        const last = lines[lines.length - 1] ?? '';
        return [{ p: s.p, text: `${s.kind === 'news' ? '塘報' : '遭遇'}${head ? `「${head}」` : ''}${last ? `：${last}` : ''}`, tone: d.tone === 'good' ? 'up' : d.tone === 'bad' ? 'down' : '' }];
      }
      if (s.kind === 'ss-game-result') {
        const how = String(d.how ?? ''), who = name(s.p), gains = Array.isArray(d.gains) ? (d.gains as string[]).join('、') : '';
        return how ? [{ p: s.p, text: `小遊戲：${how.startsWith(who) ? how.slice(who.length) : how}${gains ? `，得 ${gains}` : ''}`, tone: gains ? 'up' : '' }] : [];
      }
      return [];
    }
    default: return [];
  }
}

export class SeaLog {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;
  private items: SeaLogLine[] = [];
  private folded = false;
  /** The human who played last at this screen (a game on one device): whose own ship is left out. */
  private reader = -1;

  /** `atSea`: only ships are written up. `me`: 派對模式's own seat (absent: the human at this screen). */
  constructor(stage: HTMLElement, private readonly game: Game, private readonly bank: SpriteBank, private readonly atSea: (p: number) => boolean, private readonly me?: () => number) {
    try { this.folded = localStorage.getItem(FOLD_KEY) === '1'; } catch { /* not kept */ }
    this.reader = game.players.findIndex(p => p.human);
    const el = this.el = document.createElement('div');
    el.className = 'ss sl';
    el.hidden = true;
    el.innerHTML = '<button class="ss-tog" type="button" aria-label="收起航海紀要"></button><button class="ss-main" type="button" aria-label="航海紀要"><b class="sl-name">航海紀要</b><span class="ss-line"></span><span class="ss-n"></span></button><div class="ss-list" hidden></div>';
    this.list = el.querySelector<HTMLElement>('.ss-list')!;
    el.querySelector<HTMLButtonElement>('.ss-tog')!.onclick = e => { e.stopPropagation(); this.setFolded(!this.folded); };
    el.querySelector<HTMLButtonElement>('.ss-main')!.onclick = e => {
      e.stopPropagation();
      if (this.folded) { this.setFolded(false); return; }
      this.list.hidden = !this.list.hidden;
      this.render();
    };
    for (const t of ['pointerdown', 'click'] as const) el.addEventListener(t, e => e.stopPropagation());
    stage.addEventListener('pointerdown', e => { if (!this.list.hidden && !el.contains(e.target as Node)) this.list.hidden = true; }, true);
    stage.append(el);
    this.applyFold();
  }

  /** Every step the game yields. */
  see(s: Step) {
    if ('ask' in s) return;
    if (s.t === 'turn') {
      // that ship's new turn: its old lines go; a human's turn at this screen makes them the reader
      const p = s.p, had = this.items.length;
      this.items = this.items.filter(e => e.p !== p);
      if (this.game.players[p]?.human && !this.game.players[p].autopilot) this.reader = p;
      if (had !== this.items.length || !this.el.hidden) this.render();
      return;
    }
    const got = seaLogLines(s, this.game).filter(l => this.atSea(l.p));
    if (!got.length) return;
    for (const l of got) {
      this.items.push(l);
      const mine = this.items.filter(e => e.p === l.p);
      if (mine.length > KEEP) this.items.splice(this.items.indexOf(mine[0]), 1);
    }
    this.render(true);
  }

  private viewer(): number { return this.me ? this.me() : this.reader; }
  private shown(): SeaLogLine[] { const v = this.viewer(); return this.items.filter(e => e.p !== v); }

  private setFolded(v: boolean) {
    this.folded = v;
    try { localStorage.setItem(FOLD_KEY, v ? '1' : '0'); } catch { /* not kept */ }
    this.applyFold();
  }
  private applyFold() {
    this.el.classList.toggle('folded', this.folded);
    this.el.querySelector<HTMLButtonElement>('.ss-tog')!.textContent = this.folded ? '▶' : '◀';
    if (this.folded) this.list.hidden = true;
    this.render();
  }
  private face(p: number): string {
    const pl = this.game.players[p], f = this.bank.art('Data', 2, pl.character), c = hex(CHARACTERS[pl.character]?.color ?? 0xffe14a);
    return f ? `<img class="ss-face" style="--c:${c}" src="${f.src}" alt="">` : `<i class="ss-dot" style="--c:${c}"></i>`;
  }
  private render(roll = false) {
    const items = this.shown();
    this.el.hidden = !items.length;
    if (!items.length) { this.list.hidden = true; return; }
    const line = this.el.querySelector<HTMLElement>('.ss-line')!, last = items[items.length - 1];
    const html = `${this.face(last.p)}<span class="ss-t cl-t ${last.tone}">${esc(last.text)}</span>`;
    if (line.innerHTML !== html) {
      line.innerHTML = html;
      if (roll) { line.classList.remove('roll'); void line.offsetWidth; line.classList.add('roll'); }
    }
    this.el.querySelector<HTMLElement>('.ss-n')!.textContent = String(items.length);
    if (this.list.hidden) return;
    // ship by ship, the one that moved last on top; each its lines in the order they happened
    const order: number[] = [];
    for (let i = items.length - 1; i >= 0; i--) if (!order.includes(items[i].p)) order.push(items[i].p);
    this.list.innerHTML = '<div class="cl-head sl-head">航海紀要<small>各船上一回合做了什麼</small></div>' + order.map(p =>
      `<div class="sl-who">${this.face(p)}<b>${esc(playerName(this.game.players[p]))}</b></div>` + items.filter(e => e.p === p).map(e =>
        `<div class="sl-row cl-t ${e.tone}">${esc(e.text)}</div>`).join('')).join('');
  }
}
