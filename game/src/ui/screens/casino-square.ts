/**
 * 大富翁城 重做's square games against the computer (docs/rules/19 §15, core/casino-rules.ts): 輪盤 (11, 30, 33),
 * 骰寶 (14, 22), 比大小 (17, 29, 34) and the 拉霸機 (1, 10, 23, 26, 39), each on a luxury table of its own
 * (tools/tycoon-art/casino_room.py → maps/remake/casino/lux/). What is won comes out of the public pool (every
 * player's deposit), what is lost goes into it; the header shows the pool (the finale: the house, no limit).
 *
 * A human's visit: the question opens the page, the result fx plays the end on it. A computer's visit: the result
 * fx replays it quickly (a tap skips). The 拉霸機 runs on by itself at each of its owner's turns: its spins play on the
 * small slot window over the calendar (SlotMini), a big win also on the whole screen.
 */
import * as C from '../../core/modules/casino';
import { HILO_MAX, SICBO_TRIPLE, type SlotRun, type SlotSpinShow } from '../../core/casino-rules';
import type { Game } from '../../core/game';
import { playerName } from '../../core/characters';
import { askScreens, fxScreens, type ScreenContext } from './registry';
import { esc, openScene, type Scene } from './place-scene';
import { chipMode, fmtMoney } from '../finale';
import { audio, Sfx } from '../audio';
import { ASSETS } from '../assets';
import { cardHtml, deckBack, deckBackVar, DECKS, diceHtml, PROP_VARS, resultHold, seatLocal, UI_VARS, useDeck, type Deck } from './casino';
import * as S from '../../core/modules/slot5';
import { RouletteWheel, revealHtml, revealSound } from './roulette-wheel';
import { congrats, preloadSlot, SlotShow, symImg, tierName, tierOf } from './slot-show';
import { logSlot, logSquare } from '../casino-log';
import './casino-square.css';

export const LUX = `${ASSETS}/maps/remake/casino/lux`;
const money = (n: number) => fmtMoney(n, false);
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
type Kind = 'roulette' | 'sicbo' | 'hilo' | 'slot';
const TITLE: Record<Kind, string> = { roulette: '輪盤', sicbo: '骰寶', hilo: '比大小', slot: '拉霸機' };
const SUB: Record<Kind, string> = { roulette: '紅黑單雙大小 1賠1・一打 1賠2・單號 1賠35', sicbo: '大小 1賠1・豹子 1賠30・豹子通殺大小',
  hilo: '猜下一張大還是小・猜對翻倍・最多 6 次', slot: '財神百搭・三顆金骰子送免費遊戲・元寶聚寶盆・五個 7 頭獎' };

interface SqAsk { t: string; p: number; min: number; max: number; cash: number; pool: number }
interface HiloAsk extends SqAsk { card: number; pot: number; step: number; stake: number; max_steps: number; history: { card: number; guess?: string; right?: boolean }[] }
interface SlotAsk extends SqAsk { phase: 'start' | 'manual' | 'running'; run?: SlotRun; autos: number[]; meter?: number; stake?: number }
type SpinShow = SlotSpinShow;

const ROULETTE_OUT: { key: string; label: string; bet: C.RouletteBet }[] = [
  { key: 'red', label: '紅', bet: { kind: 'red' } }, { key: 'black', label: '黑', bet: { kind: 'black' } },
  { key: 'odd', label: '單', bet: { kind: 'odd' } }, { key: 'even', label: '雙', bet: { kind: 'even' } },
  { key: 'low', label: '1–18', bet: { kind: 'low' } }, { key: 'high', label: '19–36', bet: { kind: 'high' } },
  { key: 'd1', label: '第1打', bet: { kind: 'dozen', n: 1 } }, { key: 'd2', label: '第2打', bet: { kind: 'dozen', n: 2 } },
  { key: 'd3', label: '第3打', bet: { kind: 'dozen', n: 3 } },
];
const betKey = (b: C.RouletteBet) => (b.kind === 'dozen' ? `d${b.n}` : b.kind === 'number' ? `n${b.n}` : b.kind);
const betWord = (b: C.RouletteBet) => (b.kind === 'number' ? `押 ${b.n} 號` : `押${ROULETTE_OUT.find(o => o.key === betKey(b))?.label ?? ''}`);
const SIC_WORD: Record<string, string> = { small: '小', big: '大', triple: '豹子' };

const chipLabel = (v: number) => (chipMode() ? (v / 100).toLocaleString('en-US') : v >= 10000 ? `${v / 10000}萬` : `${v / 1000}千`);
const poolHtml = (pool: number) => pool < 0
  ? `<div class="sq-stat pool"><span>莊家</span><b>獎金無限</b></div>`
  : `<div class="sq-stat pool"><span>公共獎池</span><b>${esc(money(pool))}</b></div>`;

/** Whose seats this screen plays (派對模式: this phone's; else every human's), set by main.ts. */
export const slotLocal = seatLocal;
/** The open page of each player (by id): from the question to the result. */
const live = new Map<number, SquarePage>();

class SquarePage {
  scene!: Scene;
  closed = false;
  stake: number;
  /** The question waiting for a tap (null: a replay or the result). */
  resolve: ((v: unknown) => void) | null = null;
  ask: SqAsk;
  // 輪盤
  rBet: C.RouletteBet = { kind: 'red' };
  wheel = new RouletteWheel();
  hit = -1;
  // 骰寶
  sBet = 'big';
  dice: number[] = [];
  cup: '' | 'shake' | 'up' = '';
  // 比大小
  deck: Deck = DECKS[Math.floor(Math.random() * DECKS.length)];
  hilo: { card: number; next: number | null; history: { card: number; guess?: string; right?: boolean }[]; pot: number; step: number; flip: boolean } =
    { card: -1, next: null, history: [], pot: 0, step: 0, flip: false };
  // 拉霸
  auto = 10;
  slot = new SlotShow();
  banner: { cls: string; title: string; amount: string; note: string } | null = null;
  caption = '';

  constructor(readonly ctx: ScreenContext, readonly kind: Kind, a: SqAsk, readonly watch = false) {
    this.ask = a;
    // (the 拉霸機: the last bet again — the user 2026-11-26 「bet 做一個記憶功能」)
    this.stake = Math.max(a.min, Math.min(a.max, Number((a as { stake?: number }).stake) || a.min));
  }

  open() {
    if (this.kind === 'slot') preloadSlot();
    this.scene = openScene(this.ctx, `sq-scene k-${this.kind}${this.watch ? ' sq-watch' : ''}`, portrait => (portrait ? [500, 880] : [880, 500]), s => { this.scene = s; this.render(); });
    audio.ui('click');
    return this;
  }
  close() { if (this.closed) return; this.closed = true; this.wheel.closed = true; this.slot.close(); this.scene.close(); if (live.get(this.ask.p) === this) live.delete(this.ask.p); }
  answer(v: unknown) { const r = this.resolve; this.resolve = null; this.render(); r?.(v); }
  wait<T>(a: SqAsk): Promise<T> { this.ask = a; this.render(); return new Promise<T>(r => { this.resolve = r as (v: unknown) => void; this.render(); }); }

  private get who() { return playerName(this.ctx.game.players[this.ask.p]); }

  render() {
    const s = this.scene;
    if (!s || this.closed) return;
    s.stage.replaceChildren();
    s.layer = s.stage;
    const a = this.ask, k = this.kind;
    const bg = k === 'slot' ? `${LUX}/r-lobby.webp` : `${LUX}/t-${k}.webp`;
    const root = s.box(`sq-root ${s.portrait ? 'por' : 'land'} k-${k}`, 0, 0, s.w, s.h,
      `<div class="sq-bg"><i style="background-image:url('${bg}')"></i></div>
      <div class="sq-head"><div class="sq-title"><b>${TITLE[k]}</b><small>${esc(SUB[k])}</small></div>
        <div class="sq-stats"><div class="sq-stat"><span>${esc(this.who)}・現金</span><b>${esc(money(a.cash))}</b></div>${poolHtml(a.pool)}</div></div>
      <div class="sq-main"></div><div class="sq-foot"></div><div class="sq-dim"></div>
      ${this.caption ? `<div class="sq-caption">${esc(this.caption)}</div>` : ''}
      ${this.banner ? `<div class="sq-banner ${this.banner.cls}"><b>${esc(this.banner.title)}</b><strong>${esc(this.banner.amount)}</strong><small>${esc(this.banner.note)}</small>${seatLocal.mine(a.p, this.ctx.game) ? '<em class="cs-tapnext">點一下繼續</em>' : ''}</div>` : ''}`);
    root.setAttribute('style', `${root.getAttribute('style') ?? ''};${PROP_VARS};${UI_VARS};--p-card-back:${deckBackVar(this.deck)}`);
    const main = root.querySelector<HTMLElement>('.sq-main')!, foot = root.querySelector<HTMLElement>('.sq-foot')!;
    if (k === 'roulette') this.drawRoulette(main);
    else if (k === 'sicbo') this.drawSicbo(main);
    else if (k === 'hilo') this.drawHilo(main);
    else this.drawSlot(main);
    foot.innerHTML = this.resolve ? this.footHtml() : this.kind === 'slot' && !this.watch ? `<div class="sq-busy">${this.footHtml()}</div>` : '';
    this.wire(root);
  }

  // ---------------------------------------------------------------- the stake and the buttons

  private chips(): number[] {
    const m = this.ask.min;
    return [m, m * 5, m * 10, m * 50].filter(v => v <= Math.max(m, this.ask.max));
  }
  private stakeHtml(): string {
    return `<div class="sq-tray">${this.chips().map((v, i) => `<button class="sq-chip c${i}" data-add="${v}"><span>${esc(chipLabel(v))}</span></button>`).join('')}
      <button class="sq-mini-btn" data-set="min">最低</button><button class="sq-mini-btn" data-set="max">全押</button></div>
      <div class="sq-plaque"><i>下注</i><b>${esc(money(this.stake))}</b><small>${esc(money(this.ask.min))} – ${esc(money(this.ask.max))}</small></div>`;
  }
  private footHtml(): string {
    const k = this.kind;
    if (k === 'roulette') return `${this.stakeHtml()}<div class="sq-acts"><button class="sq-btn ghost" data-act="leave">不玩</button><button class="sq-btn" data-act="go">轉輪盤</button></div>`;
    if (k === 'sicbo') return `${this.stakeHtml()}<div class="sq-acts"><button class="sq-btn ghost" data-act="leave">不玩</button><button class="sq-btn" data-act="go">搖骰子</button></div>`;
    if (k === 'hilo') {
      const h = this.ask as HiloAsk;
      if (h.step === 0) return `${this.stakeHtml()}<div class="sq-acts"><button class="sq-btn ghost" data-act="leave">不玩</button><button class="sq-btn lo" data-act="low">猜小</button><button class="sq-btn hi" data-act="high">猜大</button></div>`;
      const last = h.step >= h.max_steps;
      return `<div class="sq-plaque pot"><i>獎金</i><b>${esc(money(h.pot))}</b><small>第 ${h.step} / ${h.max_steps} 次猜對</small></div>
        <div class="sq-acts"><button class="sq-btn take" data-act="stop">收手 拿走 ${esc(money(h.pot))}</button>${last ? '' : `<button class="sq-btn lo" data-act="low">猜小</button><button class="sq-btn hi" data-act="high">猜大</button>`}</div>`;
    }
    const sa = this.ask as SlotAsk;
    const autos = sa.autos ?? [10, 30, 50, 100];
    const autoRow = `<div class="sq-autos"><i>自動轉</i>${autos.map(n => `<button class="sq-auto${n === this.auto ? ' on' : ''}" data-auto="${n}">${n}局</button>`).join('')}</div>`;
    if (sa.phase === 'running' && sa.run && !this.changing) {
      const r = sa.run;
      return `<div class="sq-plaque run"><i>自動轉中・每局 ${esc(money(r.stake))}</i><b>${r.left < 0 ? '無限局' : `還剩 ${r.left} 局`}</b><small>已轉 ${r.spins} 局・押 ${esc(money(r.paid))}・贏 ${esc(money(r.won))}</small></div>
        <div class="sq-acts"><button class="sq-btn" data-act="keep">繼續自動</button><button class="sq-btn stop" data-act="stop">停止拉霸</button></div>`;
    }
    // the console: the bet − / +, SPIN one game, 自動 (then the count), 離開 (the user 2026-11-26: 「應該有個 bet 的按鈕…
    // 左右調整壓多少 讓人一局一局的玩」)
    const bet = `<div class="sq-bet"><button class="sq-pm" data-bet="-1"${this.betIndex() <= 0 ? ' disabled' : ''}>−</button>
      <div class="sq-plaque"><i>每局下注 BET</i><b>${esc(money(this.stake))}</b><small class="sq-lines-n">${S.linesFor(this.stake, this.ask.min)} 條線${S.linesFor(this.stake, this.ask.min) < 20 ? '・20 倍全開' : '・全開'}</small></div>
      <button class="sq-pm" data-bet="1"${this.betIndex() >= this.betLevels().length - 1 ? ' disabled' : ''}>+</button></div>`;
    if (this.autoPick || sa.phase === 'running') {
      return `${bet}${autoRow}<div class="sq-acts"><button class="sq-btn ghost" data-act="${sa.phase === 'running' ? 'back' : 'noauto'}">返回</button><button class="sq-btn" data-act="go">開始自動轉</button></div>`;
    }
    return `${bet}<div class="sq-acts"><button class="sq-btn ghost" data-act="leave">離開</button><button class="sq-btn ghost" data-act="autopick">自動</button>
      <button class="sq-spin" data-act="spin"${this.stake > this.ask.cash ? ' disabled' : ''}><b>SPIN</b><small>轉一局</small></button></div>`;
  }
  /** The bets offered: the least × 1, 2, 3, 5, 10, 20, 30, 50, 100 (up to the most). */
  betLevels(): number[] {
    const m = this.ask.min, out = [1, 2, 3, 5, 10, 20, 30, 50, 100].map(k => k * m).filter(v => v <= this.ask.max);
    return out.length ? out : [m];
  }
  betIndex(): number { const l = this.betLevels(); let i = l.findIndex(v => v >= this.stake); if (i < 0) i = l.length - 1; return i; }
  autoPick = false;
  changing = false;

  private wire(root: HTMLElement) {
    root.querySelectorAll<HTMLButtonElement>('[data-add]').forEach(b => b.onclick = () => {
      const v = Number(b.dataset.add);
      this.stake = this.stake === this.ask.min && v !== this.ask.min ? Math.min(this.ask.max, v) : Math.min(this.ask.max, this.stake + v);
      audio.sfx(Sfx.points); this.render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-set]').forEach(b => b.onclick = () => {
      this.stake = b.dataset.set === 'max' ? this.ask.max : this.ask.min; audio.sfx(Sfx.points); this.render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-bet]').forEach(b => b.onclick = () => {
      const l = this.betLevels(), i = Math.max(0, Math.min(l.length - 1, this.betIndex() + Number(b.dataset.bet)));
      this.stake = l[i]; audio.sfx(Sfx.points); this.render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-auto]').forEach(b => b.onclick = () => { this.auto = Number(b.dataset.auto); audio.ui('click'); this.render(); });
    root.querySelectorAll<HTMLButtonElement>('[data-rb]').forEach(b => b.onclick = () => {
      if (!this.resolve) return;
      const key = b.dataset.rb!;
      this.rBet = key.startsWith('n') ? { kind: 'number', n: Number(key.slice(1)) } : ROULETTE_OUT.find(o => o.key === key)!.bet;
      audio.ui('click'); this.render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-sb]').forEach(b => b.onclick = () => { if (!this.resolve) return; this.sBet = b.dataset.sb!; audio.ui('click'); this.render(); });
    root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(b => b.onclick = () => {
      const act = b.dataset.act!;
      if (!this.resolve) return;
      if (act === 'change') { this.changing = true; const r = (this.ask as SlotAsk).run; if (r) { this.stake = r.stake; this.auto = Math.min(100, Math.max(10, r.left)); } audio.ui('click'); this.render(); return; }
      if (act === 'back') { this.changing = false; audio.ui('click'); this.render(); return; }
      if (act === 'autopick') { this.autoPick = true; audio.ui('click'); this.render(); return; }
      if (act === 'noauto') { this.autoPick = false; audio.ui('click'); this.render(); return; }
      audio.ui(act === 'leave' ? 'no' : 'yes');
      if (act === 'leave') { this.answer(null); this.close(); return; }
      if (this.kind === 'roulette') this.answer({ bet: this.rBet, stake: this.stake });
      else if (this.kind === 'sicbo') this.answer({ bet: this.sBet, stake: this.stake });
      else if (this.kind === 'hilo') {
        const h = this.ask as HiloAsk;
        if (h.step === 0) this.answer({ stake: this.stake, guess: act });
        else this.answer(act);
      } else {
        const sa = this.ask as SlotAsk;
        if (act === 'keep') { this.answer('keep'); this.close(); }
        else if (act === 'stop') { this.changing = false; this.answer('stop'); }
        else if (act === 'spin') this.answer({ spin: this.stake });
        else if (sa.phase === 'running') { this.answer({ stake: this.stake, auto: this.auto }); this.close(); }
        else { this.autoPick = false; this.answer({ stake: this.stake, auto: this.auto }); this.close(); }
      }
    });
  }

  // ---------------------------------------------------------------- 輪盤

  private drawRoulette(main: HTMLElement) {
    const on = betKey(this.rBet), hit = this.hit;
    const cell = (n: number) => {
      const col = n === 0 ? 'z' : C.RED.has(n) ? 'r' : 'b';
      return `<button class="sq-num ${col}${on === `n${n}` ? ' on' : ''}${hit === n ? ' hit' : ''}" data-rb="n${n}">${n}</button>`;
    };
    // the classic layout: 0 on the left, three rows of twelve (3 6 9 … on top)
    const rows = [3, 2, 1].map(r => Array.from({ length: 12 }, (_, c) => cell(c * 3 + r)).join('')).join('');
    const outs = ROULETTE_OUT.map(o => {
      const won = hit >= 0 && C.rouletteWins(o.bet, hit);
      return `<button class="sq-out k-${o.key}${on === o.key ? ' on' : ''}${won ? ' hit' : ''}" data-rb="${o.key}">${o.label}<small>${o.key[0] === 'd' ? '1賠2' : '1賠1'}</small></button>`;
    }).join('');
    main.innerHTML = `<div class="sq-wheel"></div>
      <div class="sq-board"><div class="sq-grid">${cell(0).replace('sq-num', 'sq-num zero')}${rows}</div><div class="sq-outs">${outs}</div>
      <div class="sq-bet-now">${esc(betWord(this.rBet))}・${esc(money(this.stake))}</div></div>`;
    this.wheel.mount(main.querySelector<HTMLElement>('.sq-wheel')!);
  }
  async rouletteResult(d: Record<string, unknown>) {
    const r = d.result as unknown as C.RouletteResult, stake = Number(d.stake), got = Number(d.got);
    this.rBet = r.bet; this.stake = stake; this.ask = { ...this.ask, pool: Number(d.pool ?? this.ask.pool) };
    this.caption = this.watch ? `${this.who} ${betWord(r.bet)} ${money(stake)}` : '';
    this.hit = -1; this.render();
    // the spin: the ball runs, drops and bounces in; the human's own with the camera in on the ball and the number
    // bursting out in gold (the user 2026-11-26: 「放大特效顯示…特別激動人心」)
    const root = this.scene.stage.querySelector<HTMLElement>('.sq-root') ?? undefined;
    audio.sfx(Sfx.slot, true);
    await this.wheel.spin(r.number, { ms: this.watch ? 2600 * Math.max(0.6, this.ctx.scale()) : 7200, drama: !this.watch, stage: this.scene.stage, root });
    audio.stop(Sfx.slot);
    if (!this.watch && !this.closed && root) {
      const rv = document.createElement('div');
      rv.innerHTML = revealHtml(r.number);
      const el = rv.firstElementChild as HTMLElement;
      root.append(el); root.classList.add('shake');
      revealSound();
      await this.scene.wait(1800);
      el.remove(); root.classList.remove('shake');
      await this.wheel.zoomOut(650, root);
    }
    this.hit = r.number; this.ask = { ...this.ask, cash: this.ctx.game.players[this.ask.p]?.cash ?? this.ask.cash };
    await this.end(got > 0, got, stake, `開出 ${r.number} 號${r.number === 0 ? '・零號通殺' : C.RED.has(r.number) ? '・紅' : '・黑'}`);
  }

  // ---------------------------------------------------------------- 骰寶

  private drawSicbo(main: HTMLElement) {
    const total = this.dice.reduce((s, x) => s + x, 0), triple = this.dice.length === 3 && this.dice[0] === this.dice[1] && this.dice[1] === this.dice[2];
    const zone = (key: string, label: string, sub: string, pay: string) => {
      const won = this.dice.length === 3 && (key === 'triple' ? triple : !triple && (key === 'big' ? total >= 11 : total <= 10));
      return `<button class="sq-zone k-${key}${this.sBet === key ? ' on' : ''}${won ? ' hit' : ''}" data-sb="${key}"><b>${label}</b><span>${sub}</span><small>${pay}</small></button>`;
    };
    main.innerHTML = `<div class="sq-dicebox"><div class="sq-plate"></div><div class="sq-cup ${this.cup}"></div>
        <div class="sq-dice">${this.cup === 'up' ? this.dice.map((n, i) => diceHtml(n, i)).join('') : ''}</div>
        ${this.cup === 'up' && this.dice.length ? `<div class="sq-total">${triple ? '豹子！' : `${total} 點・${total >= 11 ? '大' : '小'}`}</div>` : ''}</div>
      <div class="sq-zones">${zone('small', '小', '4 – 10 點', '1 賠 1')}${zone('triple', '豹子', '三顆一樣', `1 賠 ${SICBO_TRIPLE}`)}${zone('big', '大', '11 – 17 點', '1 賠 1')}</div>`;
  }
  async sicboResult(d: Record<string, unknown>) {
    const stake = Number(d.stake), got = Number(d.got);
    this.sBet = String(d.bet); this.stake = stake; this.ask = { ...this.ask, pool: Number(d.pool ?? this.ask.pool) };
    this.caption = this.watch ? `${this.who} 押${SIC_WORD[this.sBet] ?? ''} ${money(stake)}` : '';
    this.cup = 'shake'; this.dice = []; this.render();
    audio.sfx(Sfx.dice, true);
    await this.scene.wait(this.watch ? 900 : 1500);
    audio.stop(Sfx.dice);
    this.dice = (d.dice as number[]) ?? []; this.cup = 'up';
    this.ask = { ...this.ask, cash: this.ctx.game.players[this.ask.p]?.cash ?? this.ask.cash };
    this.render();
    await this.scene.wait(700);
    const total = Number(d.total);
    await this.end(!!d.win, got, stake, d.triple ? `豹子 ${this.dice[0]}${this.dice[0]}${this.dice[0]}` : `${total} 點・${total >= 11 ? '大' : '小'}`);
  }

  // ---------------------------------------------------------------- 比大小

  private drawHilo(main: HTMLElement) {
    useDeck(this.deck);
    const h = this.hilo;
    const hist = h.history.slice(0, -1).map((x, i) => `<div class="sq-hcard${x.right === false ? ' bad' : ''}">${cardHtml(x.card, 'sm', i)}${x.guess ? `<em>${x.guess === 'high' ? '大' : '小'}${x.right ? '✓' : '✗'}</em>` : ''}</div>`).join('');
    const cur = h.card >= 0 ? cardHtml(h.card, `big${h.flip ? ' flip' : ''}`) : cardHtml(null, 'big');
    main.innerHTML = `<div class="sq-hist">${hist}</div>
      <div class="sq-hilo"><div class="sq-cur">${cur}<i>這張</i></div><div class="sq-vs">${h.step > 0 || h.history.length > 1 ? `×2` : 'VS'}</div>
        <div class="sq-next">${h.next !== null ? cardHtml(h.next, 'big flip') : `<div class="cs-card back big" style="background-image:url('${deckBack(this.deck)}')"></div>`}<i>下一張</i></div></div>
      <div class="sq-hrule">A 最大・2 最小・一樣大算輸</div>`;
  }
  async hiloAsk(a: HiloAsk): Promise<unknown> {
    const h = this.hilo, prev = h.history.length;
    h.history = a.history; h.pot = a.pot; h.step = a.step;
    if (a.step === 0) { h.card = a.card; h.flip = prev === 0; }
    else if (a.history.length > prev) {
      // the card just guessed: turned over in the 下一張 spot, then moved to be the new 這張
      const last = a.history[a.history.length - 1];
      h.next = last.card; this.ask = a; this.render();
      audio.sfx(Sfx.cardFlip);
      await sleep(650);
      audio.sfx(Sfx.points);
      h.next = null; h.card = a.card; h.flip = false;
    }
    if (a.step > 0) this.stake = a.stake;
    return this.wait(a);
  }
  async hiloResult(d: Record<string, unknown>) {
    const cards = (d.cards as { card: number; guess?: string; right?: boolean }[]) ?? [], stake = Number(d.stake), got = Number(d.got);
    this.ask = { ...this.ask, pool: Number(d.pool ?? this.ask.pool) };
    const h = this.hilo;
    if (this.watch) {
      // a computer's run: each guess shown in turn
      this.caption = `${this.who} 押 ${money(stake)}`;
      h.history = cards.slice(0, 1); h.card = cards[0]?.card ?? -1; h.next = null; this.render();
      for (let i = 1; i < cards.length; i++) {
        this.caption = `${this.who}：猜${cards[i].guess === 'high' ? '大' : '小'}`;
        this.render(); await this.scene.wait(500);
        h.next = cards[i].card; this.render(); audio.sfx(Sfx.cardFlip); await this.scene.wait(600);
        h.history = cards.slice(0, i + 1); h.card = cards[i].card; h.next = null; h.step = i;
      }
    } else if (cards.length > h.history.length) {
      // the last guess (wrong, or the sixth): turned in place
      const last = cards[cards.length - 1];
      h.next = last.card; this.render(); audio.sfx(Sfx.cardFlip);
      await this.scene.wait(800);
      h.history = cards; h.card = last.card; h.next = null;
    }
    this.ask = { ...this.ask, cash: this.ctx.game.players[this.ask.p]?.cash ?? this.ask.cash };
    const last = cards[cards.length - 1];
    await this.end(got > 0, got, stake, got > 0 ? `猜對 ${cards.length - 1} 次・獎金 ×${2 ** (cards.length - 1)}` : last?.right === false ? `下一張是 ${'23456789TJQKA'[last.card % 13].replace('T', '10')}・猜錯了` : '');
  }

  // ---------------------------------------------------------------- 拉霸機

  private drawSlot(main: HTMLElement) {
    main.innerHTML = '<div class="sq-cab"></div>';
    const sa = this.ask as SlotAsk;
    // the jackpots on the marquee follow the bet while it is set (the user 2026-11-26: 「mini minor 不是應該隨著 bet 大小有變化嗎」)
    this.slot.lines = S.linesFor(this.stake, this.ask.min || 1);
    if (this.resolve || !this.slot.stake) this.slot.stake = (sa.phase === 'running' && sa.run && !this.changing ? sa.run.stake : this.stake);
    this.slot.mount(main.querySelector<HTMLElement>('.sq-cab')!, this.scene.stage.querySelector<HTMLElement>('.sq-root') ?? main);
  }
  /** Spins on the cabinet with every feature (slot-show.ts); `fast`: the plain ones quicker. */
  async playSpins(spins: SpinShow[], stake: number, fast = false) {
    this.render();
    for (const sp of spins) { if (this.closed) break; await this.slot.play(sp, stake, fast || spins.length > 1); await this.scene.wait(300); }
  }

  // ---------------------------------------------------------------- the end

  private async end(win: boolean, got: number, stake: number, note: string) {
    const pool = this.ask.pool < 0 ? '莊家' : '公共獎池';
    this.banner = win
      ? { cls: 'win', title: '贏了！', amount: `+${money(got - stake)}`, note: `${note}${note ? '・' : ''}從${pool}付出` }
      : { cls: 'lose', title: '沒中…', amount: `−${money(stake)}`, note: `${note}${note ? '・' : ''}輸的進了${pool}` };
    this.caption = this.watch ? this.caption : '';
    this.render();
    audio.sfx(win ? (got - stake >= stake * 5 ? Sfx.fireworks : Sfx.points) : Sfx.rent);
    // (every result its full time whatever the game speed — the user 2026-11-26: 「賭場結果顯示不能太快 不然大家都看不到結果
    // 還容易不認賬」; a tap ends it)
    await this.scene.wait(resultHold(this.ctx, [this.ask.p]) / Math.max(0.05, Math.min(1, this.ctx.scale())));
    this.close();
  }
}

/** The page of player `p` for a question (a new one, or the one still open for it). */
function pageFor(ctx: ScreenContext, kind: Kind, a: SqAsk): SquarePage {
  const old = live.get(a.p);
  if (old && !old.closed && old.kind === kind && !old.watch) return old;
  old?.close();
  const page = new SquarePage(ctx, kind, a).open();
  live.set(a.p, page);
  return page;
}
/** The page that plays a result: the human's own, or a quick replay. */
function resultPage(ctx: ScreenContext, kind: Kind, p: number, pool: number): SquarePage {
  const own = live.get(p);
  if (own && !own.closed && own.kind === kind) return own;
  own?.close();
  const q = ctx.game.players[p];
  const page = new SquarePage(ctx, kind, { t: kind, p, min: 0, max: 0, cash: q?.cash ?? 0, pool }, true).open();
  live.set(p, page);
  return page;
}

askScreens['casino-roulette'] = async (ctx, ask) => pageFor(ctx, 'roulette', ask as unknown as SqAsk).wait(ask as unknown as SqAsk);
askScreens['casino-sicbo'] = async (ctx, ask) => pageFor(ctx, 'sicbo', ask as unknown as SqAsk).wait(ask as unknown as SqAsk);
askScreens['casino-hilo'] = async (ctx, ask) => pageFor(ctx, 'hilo', ask as unknown as SqAsk).hiloAsk(ask as unknown as HiloAsk);
askScreens['casino-slot'] = async (ctx, ask) => {
  const a = ask as unknown as SlotAsk;
  const page = pageFor(ctx, 'slot', a);
  if (a.phase === 'running' && a.run) { page.stake = a.run.stake; page.auto = 10; }
  if (a.meter !== undefined) page.slot.points = a.meter;
  page.slot.stake = page.stake;
  return page.wait(a);
};

fxScreens['croulette-result'] = async (ctx, fx) => { const d = fx.data ?? {}; await resultPage(ctx, 'roulette', fx.p ?? 0, Number(d.pool)).rouletteResult(d); logSquare(ctx.game, fx.p ?? 0, '輪盤', Number(d.got) - Number(d.stake), Number(d.pool) >= 0); };
fxScreens['csicbo-result'] = async (ctx, fx) => { const d = fx.data ?? {}; await resultPage(ctx, 'sicbo', fx.p ?? 0, Number(d.pool)).sicboResult(d); logSquare(ctx.game, fx.p ?? 0, '骰寶', Number(d.got) - Number(d.stake), Number(d.pool) >= 0); };
fxScreens['chilo-result'] = async (ctx, fx) => { const d = fx.data ?? {}; await resultPage(ctx, 'hilo', fx.p ?? 0, Number(d.pool)).hiloResult(d); logSquare(ctx.game, fx.p ?? 0, '比大小', Number(d.got) - Number(d.stake), Number(d.pool) >= 0); };

fxScreens['cslot-spins'] = async (ctx, fx) => {
  const d = fx.data ?? {}, p = fx.p ?? 0, spins = (d.spins as SpinShow[]) ?? [];
  const run = d.run as SlotRun | undefined;
  // 牌局記錄: only a big win (×10 and more) of the 拉霸機, each on its own line (the user 2026-11-26: 「拉霸輸了多少就不要
  // 播報了 不然信息量太大了 拉霸只播報 big win 以上的贏」)
  {
    const st = Number(d.stake);
    for (const s of spins) {
      const t = tierOf(s, st);
      if (t) setTimeout(() => logSlot(ctx.game, p, 1, s.win - st, tierName(t)), d.manual ? 2500 : 600);
    }
  }
  slotMini.spins(ctx.game, p, spins, run, String(d.stopped ?? ''));
  const page = live.get(p);
  if (page && !page.closed && page.kind === 'slot') {
    // a game by hand (the console stays for the next), or the first games of 自動 (then the page goes)
    page.ask = { ...page.ask, pool: Number(d.pool), cash: ctx.game.players[p]?.cash ?? page.ask.cash };
    page.resolve = null;
    await page.playSpins(spins, Number(d.stake), !d.manual || !!d.auto);
    if (!d.manual) page.close();
    return;
  }
  // later turns: on the small window; a spin with a feature or a big win (a human's; anyone's 頭獎 / GRAND) also on
  // the cabinet, every feature at full length
  const stake = Number(d.stake);
  const notable = spins.filter(s => s.wildReels?.length || s.scatterFrees || s.hold || s.chest || s.wheel || s.jackpot || s.grand || s.win >= stake * 10);
  // Only on the owner's own turn do they pop up (to open the chests, watch the free games); in anyone else's turn they
  // play out by themselves — the small window and the congratulations show them (the user 2026-11-26: 「如果不是自己回合
  // 拉霸中了 bonus 或 free game 的話…讓他自動抽就行，除非輪到自己回合了」). (派對模式: only on this phone's own seat.)
  const ownTurn = ctx.game.current === p && slotLocal.mine(p, ctx.game);
  const show = ownTurn ? notable : [];
  if (show.length) {
    const page = resultPage(ctx, 'slot', p, Number(d.pool));
    await page.playSpins(show, stake);
    await page.scene.wait(600);
    page.close();
  }
  // everyone's congratulations for a big win not shown on the cabinet here (a computer's, a game in the background)
  await cheer(ctx, p, spins.filter(s => !show.includes(s)), stake);
};
/** 「恭喜 xxx 拉霸中 BIG WIN」 on this screen for each big win of `spins` (the user 2026-11-26: on everyone's screen). */
async function cheer(ctx: ScreenContext, p: number, spins: SpinShow[], stake: number) {
  const q = ctx.game.players[p];
  for (const s of spins) {
    const tier = tierOf(s, stake);
    if (tier && q) await congrats(ctx.shell.isConnected ? ctx.shell : document.body, playerName(q), q.character, tier, s.win, 2800);
  }
}

fxScreens['cslot-stop'] = async (ctx, fx) => {
  const d = (fx.data ?? {}) as unknown as SlotRun, p = fx.p ?? 0;
  slotMini.stop(p);
  if (!ctx.game.players[p]?.human || (fx.data as { quiet?: boolean } | undefined)?.quiet) return;
  const net = d.won - d.paid;
  await ctx.flash(`${playerName(ctx.game.players[p])} 停止拉霸\n\n共轉 ${d.spins} 局\n押 ${money(d.paid)}・贏 ${money(d.won)}\n${net >= 0 ? `淨賺 ${money(net)}` : `淨輸 ${money(-net)}`}`, 1800 / Math.max(0.05, Math.min(1, ctx.scale())));
};

// ------------------------------------------------------------------ the small slot window (over the calendar)

/**
 * The running 拉霸機 of the human players (the user 2026-11-26: 「小地圖或是日期窗口選一個變成拉霸查看縮略圖界面」): over
 * the calendar (the small map when the calendar is not shown), its reels, the stake, the spins left and the
 * balance; each turn's spins run on it without stopping the game.
 */
class SlotMini {
  private els: HTMLElement[] = [];
  private game: Game | null = null;
  private runs = new Map<number, { run: SlotRun; grid: number[][]; last: number }>();
  private timer = 0;

  mount(boxes: HTMLElement[], game: Game) {
    for (const e of this.els) e.remove();
    this.game = game; this.runs.clear();
    this.els = boxes.map((b, i) => { const e = document.createElement('div'); e.className = `sq-mini-slot${i ? ' alt' : ''}`; b.append(e); return e; });
    // a saved game: the machines already running
    const slots = (game.rules as unknown as { slots?: Record<number, SlotRun> } | undefined)?.slots ?? {};
    for (const [id, run] of Object.entries(slots)) this.runs.set(Number(id), { run: { ...run }, grid: [[3, 4, 5], [6, 7, 8], [2, 3, 4], [5, 6, 7], [8, 3, 4]], last: 0 });
    this.draw();
  }
  /** Whose machine the window shows: the human's whose turn it is, else the first human's. */
  private who(): number {
    const g = this.game;
    if (!g) return -1;
    const cur = g.players[g.current]?.id;
    if (cur !== undefined && this.runs.has(cur) && slotLocal.mine(cur, g)) return cur;
    for (const [id] of this.runs) if (slotLocal.mine(id, g)) return id;
    return -1;
  }
  private draw(grid?: number[][], flash = '') {
    const id = this.who(), r = id >= 0 ? this.runs.get(id) : undefined;
    for (const e of this.els) {
      e.classList.toggle('on', !!r);
      if (!r) { e.innerHTML = ''; continue; }
      const gr = grid ?? r.grid;
      const net = r.run.won - r.run.paid;
      e.innerHTML = `<div class="sqm-top"><b>拉霸中</b><span>${r.run.left < 0 ? '∞' : `剩 ${r.run.left} 局`}</span></div>
        <div class="sqm-reels">${gr.map(col => `<div>${col.map(k => `<i style="background-image:url('${symImg(k)}')"></i>`).join('')}</div>`).join('')}</div>
        <div class="sqm-bot"><span>每局 ${esc(money(r.run.stake))}</span><span class="sqm-net">輸贏 <b class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : '−'}${esc(money(Math.abs(net)))}</b></span></div>
        ${flash ? `<div class="sqm-flash">${esc(flash)}</div>` : ''}`;
    }
  }
  spins(game: Game, p: number, spins: SpinShow[], run: SlotRun | undefined, stopped: string) {
    if (game !== this.game) return;
    if (!run) return;
    const entry = this.runs.get(p) ?? { run, grid: spins[0]?.grid ?? [], last: 0 };
    entry.run = run;
    this.runs.set(p, entry);
    if (stopped) this.runs.delete(p);
    // the spins one after another on the window (no waiting: the game goes on)
    clearInterval(this.timer);
    let i = 0, sum = 0;
    const step = () => {
      if (i >= spins.length) { clearInterval(this.timer); if (spins.length) entry.grid = spins[spins.length - 1].grid; this.draw(undefined, sum > 0 ? `+${money(sum)}` : ''); return; }
      const sp = spins[i++];
      sum += sp.win;
      this.draw(sp.grid, sp.jackpot ? '頭獎！' : sp.grand ? 'GRAND！' : sp.scatterFrees ? '免費遊戲！' : sp.hold ? '聚寶盆！' : sp.chest ? '寶箱！' : sp.wheel ? '福神轉盤！' : sp.wildReels ? '財神降臨！' : sp.win > 0 ? `+${money(sp.win)}` : '');
    };
    step();
    this.timer = window.setInterval(step, 420);
  }
  stop(p: number) { this.runs.delete(p); this.draw(); }
  refresh() { this.draw(); }
}
export const slotMini = new SlotMini();
void HILO_MAX;
