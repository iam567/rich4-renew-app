/**
 * 任務 (盛世起航; the user 2026-12-08: 「在左下角那個航海紀要的上面再開一個伸縮窗口，顯示當前玩家接受的任務…誰控制這個角色就顯示
 * 這個角色接的任務，多個玩家的時候，攝像機切換到誰，就切換到誰的任務」): a second strip of the 航海紀要's look right above
 * it, with the 行會 quests of the player at this screen — 派對模式 this phone's own seat; on one device the human whose
 * turn it is (the one who played last while the computers move). The strip says the quest that runs out first (one that
 * is ready to hand in before the rest); a tap opens them all: what each still lacks, its reward, the days left. ◀ folds
 * it to its arrow. Nothing in hand: no strip. Display only.
 */
import type { Game } from '../core/game';
import type { Player, Step } from '../core/types';
import type { SsQuest } from '../core/shengshi';
import { CHARACTERS, playerName } from '../core/characters';
import type { SpriteBank } from './sprites';
import './status-strip.css';
import './sea-log.css';

const FOLD_KEY = 'rich4.seaQuestFold';
/** Days left from which a quest is marked as running out. */
const LATE = 5;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const money = (n: number) => Math.trunc(n).toLocaleString('en-US');

/** What the strip needs of the sea's rules (core/shengshi.ts). */
export interface QuestSource {
  ship(p: Player): { quests: SsQuest[] } | undefined;
  questTitle(q: SsQuest): string;
  questLacks(p: Player, q: SsQuest): string;
  questRep(q: SsQuest): number;
}
export interface QuestRow { title: string; star: number; ready: boolean; state: string; reward: number; rep: number; days: number }

/** Player p's quests as the strip tells them: the ones ready to hand in first, then by the days left. */
export function questRows(sea: QuestSource, g: Game, p: Player): QuestRow[] {
  const rows = (sea.ship(p)?.quests ?? []).map(q => {
    const lacks = sea.questLacks(p, q);
    return { title: sea.questTitle(q), star: q.star, ready: !lacks, state: lacks || '辦好了，到任何一個行會領賞', reward: q.reward, rep: sea.questRep(q), days: Math.max(0, q.due - g.daysElapsed) };
  });
  return rows.sort((a, b) => Number(b.ready) - Number(a.ready) || a.days - b.days);
}

export class SeaQuests {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;
  private folded = false;
  /** The human who played last at this screen (a game on one device). */
  private reader = -1;
  private last = '';

  /** `sea`: the sea's rules once there are any. `atSea`: only a ship has quests. `me`: 派對模式's own seat. */
  constructor(stage: HTMLElement, private readonly game: Game, private readonly bank: SpriteBank, private readonly sea: () => QuestSource | undefined,
    private readonly atSea: (p: number) => boolean, private readonly me?: () => number) {
    try { this.folded = localStorage.getItem(FOLD_KEY) === '1'; } catch { /* not kept */ }
    this.reader = game.players.findIndex(p => p.human);
    const el = this.el = document.createElement('div');
    el.className = 'ss sl sq';
    el.hidden = true;
    el.innerHTML = '<button class="ss-tog" type="button" aria-label="收起任務"></button><button class="ss-main" type="button" aria-label="任務"><b class="sl-name">任務</b><span class="ss-line"></span><span class="ss-n"></span></button><div class="ss-list" hidden></div>';
    this.list = el.querySelector<HTMLElement>('.ss-list')!;
    el.querySelector<HTMLButtonElement>('.ss-tog')!.onclick = e => { e.stopPropagation(); this.setFolded(!this.folded); };
    el.querySelector<HTMLButtonElement>('.ss-main')!.onclick = e => {
      e.stopPropagation();
      if (this.folded) { this.setFolded(false); return; }
      this.list.hidden = !this.list.hidden;
      this.update(true);
    };
    for (const t of ['pointerdown', 'click'] as const) el.addEventListener(t, e => e.stopPropagation());
    stage.addEventListener('pointerdown', e => { if (!this.list.hidden && !el.contains(e.target as Node)) this.list.hidden = true; }, true);
    stage.append(el);
    this.applyFold();
  }

  /** Every step the game yields: a human's turn at this screen makes them the one shown; the quests may have changed. */
  see(s: Step) {
    if (!('ask' in s) && s.t === 'turn' && this.game.players[s.p]?.human && !this.game.players[s.p].autopilot) this.reader = s.p;
    this.update();
  }

  private viewer(): number { return this.me ? this.me() : this.reader; }

  private setFolded(v: boolean) {
    this.folded = v;
    try { localStorage.setItem(FOLD_KEY, v ? '1' : '0'); } catch { /* not kept */ }
    this.applyFold();
  }
  private applyFold() {
    this.el.classList.toggle('folded', this.folded);
    this.el.querySelector<HTMLButtonElement>('.ss-tog')!.textContent = this.folded ? '▶' : '◀';
    if (this.folded) this.list.hidden = true;
    this.update(true);
  }
  private face(p: number): string {
    const pl = this.game.players[p], f = this.bank.art('Data', 2, pl.character), c = hex(CHARACTERS[pl.character]?.color ?? 0xffe14a);
    return f ? `<img class="ss-face" style="--c:${c}" src="${f.src}" alt="">` : `<i class="ss-dot" style="--c:${c}"></i>`;
  }

  /** Redrawn when what it says has changed (`force`: opened, folded). */
  update(force = false) {
    const v = this.viewer(), p = this.game.players[v], sea = this.sea();
    const rows = p && sea && !p.bankrupt && this.atSea(v) ? questRows(sea, this.game, p) : [];
    const key = `${v}|${this.list.hidden ? 0 : 1}|${JSON.stringify(rows)}`;
    if (!force && key === this.last) return;
    this.last = key;
    this.el.hidden = !rows.length;
    if (!rows.length) { this.list.hidden = true; return; }
    const top = rows[0];
    this.el.querySelector<HTMLElement>('.ss-line')!.innerHTML = `<span class="ss-t cl-t ${top.ready ? 'up' : ''}">${esc(top.title)}</span><span class="ss-d${!top.ready && top.days <= LATE ? ' late' : ''}">${top.ready ? '可領賞' : `剩${top.days}天`}</span>`;
    this.el.querySelector<HTMLElement>('.ss-n')!.textContent = String(rows.length);
    if (this.list.hidden) return;
    this.list.innerHTML = `<div class="cl-head sl-head">行會任務<small>辦完到任何一個行會領賞</small></div><div class="sl-who">${this.face(v)}<b>${esc(playerName(p))}</b></div>`
      + rows.map(r => `<div class="sq-q"><div class="sq-h"><b>${esc(r.title)}</b><i>${'★'.repeat(r.star)}</i></div>`
        + `<div class="sl-row cl-t ${r.ready ? 'up' : ''}">${esc(r.state)}</div>`
        + `<div class="sq-m">賞金 ${money(r.reward)} 元・聲望 +${r.rep}・<span class="${r.days <= LATE ? 'late' : ''}">還剩 ${r.days} 天</span></div></div>`).join('');
  }
}
