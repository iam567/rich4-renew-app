/**
 * 大富翁城's casino (docs/rules/19 §5, core/finale.ts, core/modules/casino.ts): one toy-style page over the game for a
 * visit, in landscape and portrait. The human visitor picks one of the four games and a stake with chips (up to the
 * casino level's cap), plays the moves (21點: 要牌 / 停牌 / 加倍; 德州撲克: 跟注 / 棄牌), then sees the result
 * animated (the wheel turns, the cards come) and the payout. A computer's visit in the city on screen is replayed
 * in short; the 'casino-auto' fx (the banker away) is the gods' slot machine with 「莊家不在！」.
 *
 * Questions: { t: 'casino', phase: 'choose' | 'blackjack' | 'holdem', … } (finale.ts), answered with the choice or
 * the move. Results: fx 'casino-result' (data.result is the game's record), 'casino-auto' (data.digits, amount).
 */
import { playerName } from '../../core/characters';
import * as C from '../../core/modules/casino';
import * as Z from '../../core/modules/zjh';
import { askScreens, fxScreens, type ScreenContext } from './registry';
import { esc, face, openScene, type Scene } from './place-scene';
import { chipMode, fmtMoney } from '../finale';
/** Money as shown here: chips in the finale (19 §2), else 元 (no unit). */
const money = (n: number) => fmtMoney(n, false);
import { audio, Sfx } from '../audio';
import { ASSETS, cssUrl as pageUrl } from '../assets';
import { hallSeen } from '../casino-sprite';
import './casino.css';
import './casino-lux.css';
import { roadHtml, type RoadMark } from './baccarat-road';
import { casinoSfx } from '../casino-sfx';
import { logAuto, logHall } from '../casino-log';
import { WATER } from '../../core/casino-rules';

type Fx = { t: 'fx'; kind: string; p?: number; target?: number; node?: number; data?: Record<string, unknown> };
interface ChooseAsk { t: 'casino'; p: number; phase: 'choose'; game: C.CasinoGame; hall: string; banker: number; facility: number; name: string; level: number; cap: number; min: number; max?: number; mult?: number; cash: number; fee: number; godLine?: string; free?: boolean }
interface BjAsk { t: 'casino'; p: number; phase: 'blackjack'; player: number[]; up: number; canDouble: boolean; double?: number; stake: number }
interface HeAsk { t: 'casino'; p: number; phase: 'holdem'; hole: number[]; board: number[]; stake: number; call?: number }
/** 炸金花 (core/casino-rules.ts zjh): a move of `side` (the visitor's, or a human banker's in 真人對真人). */
interface ZjhAsk {
  t: 'casino'; p: number; phase: 'zjh'; side: 'guest' | 'banker'; guest: number; banker?: number; hand: number; hands: number; cards: number[] | null; seen: boolean;
  otherSeen: boolean; unit: number; cost: number; put: { guest: number; banker: number }; moves: string[]; history: { side: string; move: string; paid: number }[]; stake: number; net: number;
  game?: C.CasinoGame; hall?: string; facility?: number; name?: string; level?: number; cap?: number; fee?: number; cash?: number;
}
/** 牛牛 (core/casino-rules.ts niuniu): the visitor's ×bet on its four cards, or a human banker's double. */
interface NnAsk {
  t: 'casino'; p: number; phase: 'niuniu'; side: 'guest' | 'banker'; guest: number; banker?: number; four: number[]; stake: number; bets?: number[]; bet?: number;
  game?: C.CasinoGame; hall?: string; facility?: number; name?: string; level?: number; cap?: number; fee?: number; cash?: number;
}
type CasinoAsk = ChooseAsk | BjAsk | HeAsk | ZjhAsk | NnAsk;
const ZJH_WORD: Record<string, string> = { look: '看牌', call: '跟注', raise: '加注', fold: '棄牌', show: '開牌' };
/** 真人對真人 (core/casino-rules.ts duel): the banker's own questions — open the table, the house's 21點 hand, 德州 after a call. */
interface BankAsk {
  t: 'casino'; p: number; guest: number; phase: 'open' | 'bj-dealer' | 'he-banker'; game: C.CasinoGame; hall: string; banker: number; facility: number;
  name: string; level: number; cap: number; fee: number; cash: number; stake: number; bet?: unknown; dealer?: number[]; player?: number[]; doubled?: boolean; board?: number[]; call?: number;
}
const isBank = (a: { phase?: string }): a is BankAsk => a.phase === 'open' || a.phase === 'bj-dealer' || a.phase === 'he-banker';
const OPEN_WORD: Partial<Record<C.CasinoGame, string>> = { roulette: '轉動輪盤', sicbo: '搖骰子', baccarat: '發牌開牌' };

/** Table art (tools/tycoon-art/casino.py → maps/remake/casino/); the felt is drawn in CSS when it is missing. */
const ART: Record<string, string> = {
  lobby: `${ASSETS}/maps/remake/casino/lobby.webp`, roulette: `${ASSETS}/maps/remake/casino/roulette.webp`,
  blackjack: `${ASSETS}/maps/remake/casino/blackjack.webp`, baccarat: `${ASSETS}/maps/remake/casino/baccarat.webp`,
  holdem: `${ASSETS}/maps/remake/casino/holdem.webp`, sicbo: `${ASSETS}/maps/remake/casino/sicbo.webp`,
};
/** ui/assets.ts cssUrl (the tests load this file without a page). */
const cssUrl = (src: string) => (typeof document === 'undefined' ? `url('${src}')` : pageUrl(src));
/** The luxury hall's pictures (大富翁城 重做, tools/tycoon-art/casino_room.py): tables from above, rooms, props. */
const LUX_DIR = `${ASSETS}/maps/remake/casino/lux`;
const LUX_ROOM = (g: C.CasinoGame) => `${LUX_DIR}/r-${g === 'roulette' || g === 'sicbo' ? 'lobby' : g}.webp`;
/** The tables' cartoon props (tools/tycoon-art/props.py → maps/remake/casino/props/), set as CSS variables on the page. */
const PROP_NAMES = ['roulette-bowl', 'roulette-turret', 'roulette-ball', 'dice-cup', 'dice-plate', 'card-back', 'card-shoe', 'squeeze-frame',
  'chip-blue', 'chip-red', 'chip-green', 'chip-purple', 'felt-roulette', 'felt-blackjack', 'felt-baccarat', 'felt-holdem', 'felt-sicbo', 'felt-lobby'];
/** The luxury hall's photoreal props (casino_room.py props2) in place of the cartoon ones, where drawn. */
const LUX_PROPS = new Set(['chip-blue', 'chip-red', 'chip-green', 'chip-purple', 'card-shoe', 'dice-cup', 'dice-plate', 'squeeze-frame', 'roulette-turret', 'roulette-ball']);
const PROP = (n: string) => (LUX_PROPS.has(n) ? `${ASSETS}/maps/remake/casino/lux/p-${n}.webp` : `${ASSETS}/maps/remake/casino/props/${n}.webp`);
/**
 * The drawn UI parts (casino_room.py console / buttons) as CSS variables: --ui-btn-gold …
 * Every picture handed to the stylesheets through a variable goes through cssUrl (ui/assets.ts): in the app the bundled
 * CSS sits in assets/, and a relative address in a variable is read from there — 1.4.0's cards were plain white, its
 * chips, card backs and drawn buttons missing, in every installed app (issue #185; the browser preview was fine).
 */
export const UI_VARS = ['btn-gold', 'btn-red', 'btn-black', 'btn-off', 'btn-dark', 'btn-green', 'spin', 'bet-plate', 'minus', 'plus']
  .map(n => `--ui-${n}:${cssUrl(`${ASSETS}/maps/remake/casino/lux/ui-${n}.webp`)}`).join(';');
export const PROP_VARS = PROP_NAMES.map(n => `--p-${n}:${cssUrl(PROP(n))}`).join(';');
/** The halls' plates (the build picker's strip, tools/tycoon-art/casino.py): maps/remake/casino/plate-<type>.webp. */
export const PLATE = (type: number) => `${ASSETS}/maps/remake/casino/plate-${type}.webp`;
const TYPE_OF: Record<C.CasinoGame, number> = { roulette: 5, blackjack: 6, baccarat: 7, holdem: 8, sicbo: 9, zjh: 9, niuniu: 5 };
export const GAME_ICON: Record<C.CasinoGame, string> = { roulette: '🎡', blackjack: '🂡', baccarat: '🀄', holdem: '♠', sicbo: '🎲', zjh: '🃏', niuniu: '🐂' };
/** Each hall's rules as deliberate short lines (shown as chips, never wrapped mid-phrase). */
const GAME_RULE: Record<C.CasinoGame, string[]> = {
  roulette: ['紅黑・單雙・大小 1 賠 1', '押一打 1 賠 2', '押單號 1 賠 35', '開出 0 號莊家通吃'],
  blackjack: ['比莊家接近 21 點', '超過 21 點就爆牌', '黑傑克 1 賠 1.5', '頭兩張可加倍'],
  baccarat: ['押閒或押莊 1 賠 1', '莊贏抽水 5%', '押和 1 賠 8', '照標準補牌規則'],
  holdem: ['先下底注看翻牌', '跟注再押一份', '七張取最好五張', '贏了兩份 1 賠 1'],
  sicbo: ['莊家搖三顆骰子', '押大 11–17', '押小 4–10', '1 賠 1・豹子通殺'],
  zjh: ['跟莊家比三張牌', '連玩三局', '悶牌跟注只出一半', '豹子最大・235 吃豹子'],
  niuniu: ['五張牌湊三張成十', '剩兩張比點數', '看四張後押 1–3 倍', '牛牛 ×3・五花牛 ×5'],
};
/** Text cut at its natural breaks (，・→) into pieces that never wrap inside. */
/**
 * The numbers of a line stand out (the user 2026-11-26: 「1 賠 0.95、贏 285 籌碼…這些數字能不能著重顯示」): an odds
 * 「1 賠 0.95」 gold, an amount white and bold.
 */
const hlNum = (html: string) => html
  .replace(/(\d+\s*賠\s*[\d.]+|×\s*[\d.]+)/g, '\u0001$1\u0002')
  .replace(/(\d[\d,]*(?:\.\d+)?)(?![^\u0001]*\u0002)/g, '<b class="cs-n">$1</b>')
  .replace(/\u0001([^\u0002]*)\u0002/g, '<b class="cs-odds">$1</b>');
const pieces = (text: string, cls = '') => text.replace(/([，・])/g, '$1\u0000').replace(/ → /g, '\u0000 → ').split('\u0000').filter(Boolean).map(t => `<span class="cs-pc${cls ? ` ${cls}` : ''}">${hlNum(esc(t.trim()))}</span>`).join('');
/** The banker's big hands of a hall as rows: label and multiplier (BANKER_TABLE's 「…×5・…全部現金」). */
const bigRows = (game: C.CasinoGame) => C.BANKER_TABLE[game].replace(/現金/g, chipMode() ? '籌碼' : '現金').split('・').map(x => {
  const m = /^(.*?)\s*(×\d+(?:\.\d+)?|全部\S+)$/.exec(x.trim());
  return `<div class="cs-bigrow"><span>${esc(m ? m[1] : x)}</span><b>${esc(m ? m[2] : '')}</b></div>`;
}).join('');
/** Shrinks a one-line text until it fits its box (no wraps in names and titles). */
function fitText(root: HTMLElement) {
  for (const el of root.querySelectorAll<HTMLElement>('.fit')) {
    let size = parseFloat(getComputedStyle(el).fontSize);
    for (let k = 0; k < 24 && el.scrollWidth > el.clientWidth + 1 && size > 11; k++) el.style.fontSize = `${(size -= 1)}px`;
  }
}
/** The table art loaded before it is needed (no decode stall on the first table). */
let preloaded = false;
/** Kept alive so the decoded pictures stay in memory. */
const kept: HTMLImageElement[] = [];
export function preload() {
  if (preloaded) return;
  preloaded = true;
  // only the decks' backs kept ready: 265 decoded faces would hold some 250 MB (the iPhone memory limit, 1.3.0's
  // crash); a table's few faces decode as they are dealt
  const decks = DECKS.map(d => `${DECK_DIR(d)}/back.webp`);
  for (const u of [...Object.values(ART), ...[5, 6, 7, 8, 9].map(PLATE), ...PROP_NAMES.map(PROP), ...decks]) { const i = new Image(); i.decoding = 'async'; i.src = u; void i.decode?.().catch(() => 0); kept.push(i); }
}
hallSeen.fn = preload;
const ROULETTE_BETS: { key: string; label: string; bet: C.RouletteBet }[] = [
  { key: 'red', label: '紅', bet: { kind: 'red' } }, { key: 'black', label: '黑', bet: { kind: 'black' } },
  { key: 'odd', label: '單', bet: { kind: 'odd' } }, { key: 'even', label: '雙', bet: { kind: 'even' } },
  { key: 'low', label: '小 1–18', bet: { kind: 'low' } }, { key: 'high', label: '大 19–36', bet: { kind: 'high' } },
  { key: 'd1', label: '第1打', bet: { kind: 'dozen', n: 1 } }, { key: 'd2', label: '第2打', bet: { kind: 'dozen', n: 2 } },
  { key: 'd3', label: '第3打', bet: { kind: 'dozen', n: 3 } },
];
const SUIT_RED = (c: number) => C.suit(c) === 1 || C.suit(c) === 2;
const RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUIT = ['♠', '♥', '♦', '♣'];
/**
 * The five decks (大富翁城 重做, the user 2026-11-26: 「設計五套吧 21點 德州 炸金花 牛牛 百家樂 每家都用專用牌面和牌背，比大小
 * 隨機用就行」): each card game its own faces and back (tools/tycoon-art/casino_deck.py + casino_pips.py:
 * maps/remake/casino/deck/<deck>/<rank><suit>.webp, back.webp); 比大小 (core/casino-rules.ts hiloSquare) any of them.
 */
export type Deck = 'blackjack' | 'holdem' | 'baccarat' | 'zjh' | 'niuniu';
export const DECKS: readonly Deck[] = ['blackjack', 'holdem', 'baccarat', 'zjh', 'niuniu'];
const DECK_OF: Record<C.CasinoGame, Deck> = { roulette: 'blackjack', blackjack: 'blackjack', baccarat: 'baccarat', holdem: 'holdem', sicbo: 'zjh', zjh: 'zjh', niuniu: 'niuniu' };
const DECK_DIR = (d: Deck) => `${ASSETS}/maps/remake/casino/deck/${d}`;
const CARD_FILE = (c: number) => `${RANK[C.rank(c)]}${'shdc'[C.suit(c)]}`;
/**
 * How long a casino result stays (ms at normal speed; a tap ends it): one of this screen's own players' until tapped —
 * 10 s at most (派對模式 6 s: the others wait) — anyone else's 4 s. Shows 「點一下繼續」 on the screen's own.
 */
export function resultHold(ctx: ScreenContext, who: number[]): number {
  const own = who.some(p => seatLocal.mine(p, ctx.game));
  return own ? (ctx.game.settings.party ? 6000 : 10000) : 4000;
}
/** Whose seats this screen plays (派對模式: this phone's; else every human's) — main.ts sets it. */
export const seatLocal = { mine: (p: number, g?: { players: readonly ({ human?: boolean } | undefined)[] }) => !!g?.players[p]?.human };
/** The deck the tables draw now (set by the page as it draws). */
let deckNow: Deck = 'blackjack';
/** Another screen's cards from a deck (大富翁城's 比大小 square, casino-square.ts). */
export function useDeck(d: Deck) { deckNow = d; }
export const deckBack = (d: Deck) => `${DECK_DIR(d)}/back.webp`;
/** The same as a CSS variable's value (--p-card-back). */
export const deckBackVar = (d: Deck) => cssUrl(deckBack(d));

/** A playing card (CSS); `back` shows the back. */
export function cardHtml(c: number | null, cls = '', i = 0): string {
  const st = `style="--i:${i}"`;
  if (c === null || c < 0) return `<div class="cs-card back ${cls}" ${st}><i></i></div>`;
  const r = RANK[C.rank(c)], s = SUIT[C.suit(c)];
  // the deck's printed card (the index letters stay underneath for an engine without the pictures)
  return `<div class="cs-card img ${SUIT_RED(c) ? 'red' : ''} ${cls}" style="--i:${i};--face:${cssUrl(`${DECK_DIR(deckNow)}/${CARD_FILE(c)}.webp`)}"><b>${r}</b><s>${s}</s><em>${s}</em></div>`;
}

const name = (ctx: ScreenContext, p: number) => playerName(ctx.game.players[p]);
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** The page of one visit (kept open from the first question to the result). */
class CasinoPage {
  scene!: Scene;
  closed = false;
  phase: 'choose' | 'blackjack' | 'holdem' | 'zjh' | 'niuniu' | 'result' = 'choose';
  game: C.CasinoGame = 'blackjack';
  stake = 0;
  bet = 'red';
  number = 17;
  bacBet: C.BaccaratBet = 'banker';
  sicBet: C.SicboBet = 'big';
  dice: number[] = [];
  ask: CasinoAsk | null = null;
  choose: ChooseAsk;
  resolve: ((v: unknown) => void) | null = null;
  /** What the table shows now (rebuilt on rotation). */
  table: { dealer: (number | null)[]; player: (number | null)[]; board: (number | null)[]; note: string; dealerNote: string; playerNote: string } =
    { dealer: [], player: [], board: [], note: '', dealerNote: '', playerNote: '' };
  banner: { text: string; cls: string; sub: string; math?: string; amount?: string; amountCls?: string; water?: string } | null = null;
  /** A computer's replay: what it does now (「沙隆巴斯 押紅 2,000」「沙隆巴斯：要牌」). */
  caption = '';
  /** A tap on a replay: the rest at once (the result stays readable). */
  skip = false;
  /** Cards on the table at the last drawing (new ones are dealt in, turned ones flip). */
  seen: Record<'dealer' | 'player' | 'board', (number | null)[]> = { dealer: [], player: [], board: [] };
  wheelAt = 0;
  /** The ball has dropped into its pocket (kept over a redraw). */
  settled = false;
  /** The stake on the table: 'in' slides in once, 'on' stays, then to the winner. */
  pot: '' | 'in' | 'on' | 'guest' | 'banker' = '';
  /** The five cards of the winning hand (德州), lit at the showdown. */
  best: number[] = [];
  /** 百家樂: a side with a natural (天生 8/9) glows. */
  natural: { player: boolean; dealer: boolean } = { player: false, dealer: false };
  /** The banker's face at the result: happy when the visitor loses, sad when it wins. */
  mood: '' | 'happy' | 'sad' = '';
  /** The result on the table: the roulette number (-1 before), the winning 百家樂 / 骰寶 zone ('' before). */
  hitNum = -1;
  won = '';
  /** The dice have tumbled in once (a redraw shows them still). */
  diceShown = false;
  /** This phone plays the banker's question (真人對真人). */
  banking: BankAsk | null = null;
  /** Which side's hidden cards are being looked at by their own player now (看牌: peeled, not flipped). */
  peeking: '' | 'dealer' | 'player' = '';
  /** 咪牌: the side whose cards are squeezed open slowly, a corner at a time (one's own deciding cards). */
  squeezing: '' | 'dealer' | 'player' = '';
  /** The hand just seen: slammed down on the felt (a win) or tossed away (a loss). */
  react: { side: 'dealer' | 'player'; kind: 'slam' | 'toss' } | null = null;
  /**
   * 咪牌 then 摔牌 (the user 2026-11-26: 「捏起一個邊然後一點點看牌，中了的話往牌桌上一摔，不中的話往牌桌上洩氣的一扔」):
   * the hand on `side` slammed down or tossed away, with the table's thump or a soft slide; held one moment.
   */
  private async reactWith(side: 'dealer' | 'player', win: boolean, step: (ms: number) => Promise<void>) {
    this.react = { side, kind: win ? 'slam' : 'toss' };
    this.render();
    // the sound and the light (the user 2026-11-26: 「音效豐富一些 動畫光影 粒子啥的多一些」): a slam's thud, slap and
    // jumping chips, a shockwave and gold sparks; a toss's limp swish and a puff of dust
    if (win) {
      casinoSfx.slam(0.38);
      this.scene.stage.querySelector('.cs-felt')?.classList.add('thump');
      setTimeout(() => this.fxAt(`.cs-side.${side} .cs-cards`, `<i class="ring"></i><i class="ring r2"></i>${Array.from({ length: 18 }, (_, k) => `<b style="--a:${k * 20 + Math.random() * 10}deg;--d:${60 + Math.random() * 70}px;--s:${0.6 + Math.random() * 0.8}"></b>`).join('')}`, 'slam', 1200), 380);
    } else {
      casinoSfx.toss(0.15);
      setTimeout(() => this.fxAt(`.cs-side.${side} .cs-cards`, Array.from({ length: 8 }, (_, k) => `<b style="--a:${k * 45 + Math.random() * 30}deg;--d:${24 + Math.random() * 30}px;--s:${0.7 + Math.random() * 0.7}"></b>`).join(''), 'dust', 1300), 520);
    }
    await step(900);
    this.react = null;
  }
  /** A burst of light / dust over an element of the table, in the page's own units. */
  private fxAt(sel: string, html: string, cls: string, ms: number) {
    const root = this.scene?.stage.querySelector<HTMLElement>('.cs-root'), el = this.scene?.stage.querySelector<HTMLElement>(sel);
    if (!root || !el || this.closed) return;
    const rr = root.getBoundingClientRect(), r = el.getBoundingClientRect(), k = rr.width / (root.offsetWidth || 1);
    const fx = document.createElement('div');
    fx.className = `cs-fx ${cls}`;
    fx.style.left = `${(r.left + r.width / 2 - rr.left) / k}px`; fx.style.top = `${(r.top + r.height / 2 - rr.top) / k}px`;
    fx.innerHTML = html;
    root.append(fx);
    setTimeout(() => fx.remove(), ms);
  }
  /** The squeeze's heartbeat, once per squeeze. */
  private squeezeSound = '';
  /** Replay of a computer's visit (no controls). */
  constructor(readonly ctx: ScreenContext, a: ChooseAsk, readonly watch = false) {
    this.choose = a;
    this.game = a.game;
    this.stake = Math.min(this.max, Math.max(a.min, Math.round(Math.min(a.cash, a.cap) / 2 / 1000) * 1000));
  }

  /** The highest stake: the cap, or less when the visitor holds less (19 §5.1). */
  get max(): number { return Math.max(this.choose.min, Math.min(this.choose.cap, this.choose.max ?? this.choose.cap)); }

  open() {
    preload();
    this.scene = openScene(this.ctx, 'cs-scene', portrait => (portrait ? [500, 880] : [880, 500]), s => { this.scene = s; this.render(); });
    if (this.watch) this.scene.root.addEventListener('pointerdown', () => { this.skip = true; }, { capture: true });
    audio.ui('click');
  }

  /** The human is the banker of this table (a computer's visit to the human's hall). */
  private get youBank(): boolean { return !!this.ctx.game.players[this.choose.banker]?.human; }

  close() { if (this.closed) return; this.closed = true; this.scene.close(); }

  private head(): string {
    const a = this.choose, ctx = this.ctx;
    const bk = ctx.game.players[a.banker];
    const you = seatLocal.mine(a.banker, ctx.game) && !seatLocal.mine(a.p, ctx.game);
    // One line each, never wrapped: the name shrinks to fit; the cap and the 水錢 (no 門票 any more) two tidy lines.
    return `<div class="cs-plate"><span class="cs-sign fit">${esc(a.name)}${esc(a.hall)}</span><span class="cs-lv">Lv${a.level}</span>
      <span class="cs-caps"><span>贏錢上限 <b>${money(a.cap)}</b></span><span>贏了抽水錢 <b>${Math.round(WATER * 100)}%</b></span></span></div>
      <div class="cs-people">
        <div class="cs-banker${you ? ' you' : ''}${this.mood ? ` mood-${this.mood}` : ''}">${this.mood ? `<em class="cs-bubble">${this.mood === 'happy' ? '哈哈！' : '嗚…'}</em>` : ''}${face(ctx, bk?.character ?? 0, 'cs-face')}<span class="cs-np"><i>${you ? '你是莊家' : '莊家'}</i><b class="nm">${esc(name(ctx, a.banker))}</b></span></div>
        <div class="cs-guest">${face(ctx, ctx.game.players[a.p]?.character ?? 0, 'cs-face')}<span class="cs-np"><i>${esc(name(ctx, a.p))}</i><b>${money(a.cash)}</b></span>${a.godLine ? `<em class="cs-god">${esc(a.godLine)}</em>` : ''}</div>
      </div>`;
  }

  render() {
    const s = this.scene;
    if (!s || this.closed) return;
    s.stage.replaceChildren();
    s.layer = s.stage;
    s.root.classList.toggle('cs-watch', this.watch);
    const bg = this.phase === 'choose' ? ART.lobby : ART[this.game];
    // the luxury hall (tools/tycoon-art/casino_room.py): its VIP room while choosing, its table from above in play
    const lux = this.phase === 'choose' ? LUX_ROOM(this.game) : `${LUX_DIR}/t-${this.game}.webp`;
    const root = s.box(`cs-root lux ${s.portrait ? 'por' : 'land'} ph-${this.phase} g-${this.game}`, 0, 0, s.w, s.h,
      `<div class="cs-bg" style="background-image:url('${bg}')"><i style="background-image:url('${lux}')"></i></div><div class="cs-head">${this.head()}</div><div class="cs-main"></div>`);
    deckNow = DECK_OF[this.game] ?? 'blackjack';
    root.setAttribute('style', `${root.getAttribute('style') ?? ''};${PROP_VARS};${UI_VARS};--p-card-back:${deckBackVar(deckNow)};--lux-felt:${cssUrl(`${LUX_DIR}/t-${this.game}.webp`)}`);
    const main = root.querySelector<HTMLElement>('.cs-main')!;
    // (a squeeze's heartbeat, once as it starts)
    if (this.squeezing && this.squeezeSound !== this.squeezing + this.table.dealer.length + this.table.player.length) { this.squeezeSound = this.squeezing + this.table.dealer.length + this.table.player.length; casinoSfx.squeeze(1600); }
    else if (!this.squeezing) this.squeezeSound = '';
    if (this.phase === 'choose') this.renderChoose(main);
    else this.renderTable(main);
    fitText(root);
  }

  // ---------------------------------------------------------------- choose: game and stake

  private renderChoose(main: HTMLElement) {
    const a = this.choose, mult = a.mult ?? 1, por = !!this.scene?.portrait, g = this.game;
    const maxLabel = this.max < a.cap ? '全押' : '上限';
    // Left: the hall's own velvet panel (its colours, its room behind, gold trim, a slow shimmer; the wheel for 輪盤).
    // Right: the hall's table layout with the chips on the chosen zone, the chip tray and the gold plaque.
    main.innerHTML = `<div class="cs-hallcard t-${g}"><div class="cs-hc-art" style="background-image:url('${LUX_ROOM(g)}'), url('${ART[g]}')"></div><div class="cs-hc-shine"></div>
        <div class="cs-hc-top">${hallPlate(TYPE_OF[g], g)}<div class="cs-hc-name"><b class="cs-hname fit">${esc(a.hall)}</b><span class="cs-hgame">${C.GAME_NAMES[g]}</span></div></div>
        ${g === 'roulette' ? `<div class="cs-hc-wheel">${wheelHtml()}<div class="cs-pointer">▼</div></div>` : ''}
        <div class="cs-big"><i>莊家大牌・不設上限</i>${bigRows(g)}</div>
        ${g === 'baccarat' ? `<div class="cs-road">${this.roadBoard(true)}</div>` : ''}
        <div class="cs-rule">${GAME_RULE[g].map(l => `<span>${esc(l)}</span>`).join('')}</div>
      </div>
      <div class="cs-play t-${g}">
        <div class="cs-hint1">${this.stake < a.min ? `點下面的<b>籌碼</b>加注（最低 ${money(a.min)}）` : g === 'roulette' ? `點<b>桌上的格子</b>換押注・好了按<b>開始！</b>` : g === 'baccarat' ? `點<b>閒／莊／和</b>換押注・好了按<b>開始！</b>` : g === 'sicbo' ? `點<b>小／大</b>換押注・好了按<b>開始！</b>` : `點<b>籌碼</b>加注・好了按<b>開始！</b>`}</div>
        <div class="cs-layout">${g === 'roulette' ? this.rouletteLayout(por) : this.tableLayout(g)}</div>
        <div class="cs-tray${a.free ? ' off' : ''}">${trayChips(mult)}
          <button class="cs-tbtn" data-set="clear">清除</button><button class="cs-tbtn" data-set="min">最低</button><button class="cs-tbtn max" data-set="max">${maxLabel}</button></div>
        <div class="cs-betbar"><div class="cs-plaque"><i>${a.free ? '免費注' : '下注'}${chipMode() ? '・籌碼' : ''}</i><b>${money(this.stake)}</b><small>${money(a.min)} – ${money(this.max)}</small></div>
          <button class="candy yes cs-go"${this.stake < a.min ? ' disabled' : ''}>開始！</button></div>
      </div>`;
    main.querySelectorAll<HTMLButtonElement>('[data-set], [data-d]').forEach(b => b.onclick = () => {
      if (a.free) return;
      const set = b.dataset.set;
      this.stake = set === 'clear' ? 0 : set === 'min' ? a.min : set === 'max' ? this.max : Math.min(this.max, this.stake + Number(b.dataset.d));
      audio.sfx(Sfx.points);
      this.render();
    });
    main.querySelectorAll<HTMLButtonElement>('[data-bet]').forEach(b => b.onclick = () => { this.bet = b.dataset.bet!; audio.ui('click'); this.render(); });
    main.querySelectorAll<HTMLButtonElement>('[data-sic]').forEach(b => b.onclick = () => { this.sicBet = b.dataset.sic as C.SicboBet; audio.ui('click'); this.render(); });
    main.querySelectorAll<HTMLButtonElement>('[data-bac]').forEach(b => b.onclick = () => { this.bacBet = b.dataset.bac as C.BaccaratBet; audio.ui('click'); this.render(); });
    main.querySelectorAll<HTMLButtonElement>('[data-num]').forEach(b => b.onclick = () => { this.bet = 'num'; this.number = Number(b.dataset.num); audio.ui('click'); this.render(); });
    main.querySelector<HTMLButtonElement>('.cs-go')!.onclick = () => {
      if (this.stake < a.min) return;
      audio.ui('yes');
      const bet = g === 'roulette' ? (this.bet === 'num' ? { kind: 'number', n: this.number } : ROULETTE_BETS.find(r => r.key === this.bet)!.bet)
        : g === 'baccarat' ? this.bacBet : g === 'sicbo' ? this.sicBet : undefined;
      this.answer({ game: g, stake: this.stake, bet });
    };
  }

  /**
   * The other halls' tables as printed felts (cartoon): 百家樂 the 和 / 閒 / 莊 arcs and the two card boxes; 骰寶 the big
   * 小 / 大 zones with the house's 豹子 band and the cup on its plate; 21點 / 德州 the dealer's arc, the shoe and the betting
   * circle(s). Each zone says what it pays; the stake sits on the chosen zone as a chip stack.
   */
  private tableLayout(g: C.CasinoGame): string {
    const stack = this.stake > 0 ? chipStack(this.stake) : '';
    if (g === 'baccarat') {
      const arc = (b: C.BaccaratBet, label: string, pay: string) =>
        `<button class="cs-arc k-${b}${this.bacBet === b ? ' on' : ''}" data-bac="${b}"><span>押${label}</span><small>${pay}</small>${this.bacBet === b ? stack : ''}</button>`;
      return `<div class="cs-felt-l cs-tbl t-baccarat"><div class="cs-boxes"><div class="cs-cbox p"><b>閒</b><i></i><i></i><i></i></div><div class="cs-cbox b"><b>莊</b><i></i><i></i><i></i></div></div>
        ${arc('tie', '和', '贏 8 倍')}${arc('player', '閒', '贏 1 倍')}${arc('banker', '莊', '贏 0.95 倍')}</div>`;
    }
    if (g === 'sicbo') {
      const zone = (b: C.SicboBet, label: string, range: string) =>
        `<button class="cs-sz k-${b}${this.sicBet === b ? ' on' : ''}" data-sic="${b}"><span>押${label}</span><em>${range}</em><small>贏 1 倍</small>${this.sicBet === b ? stack : ''}</button>`;
      return `<div class="cs-felt-l cs-tbl t-sicbo"><div class="cs-sic-top"><span class="cs-mini-plate"></span><span class="cs-mini-cup"></span></div>
        <div class="cs-sic-zones">${zone('small', '小', '4 – 10 點')}${zone('big', '大', '11 – 17 點')}</div>
        <div class="cs-leopard">豹子（三顆一樣）莊家通殺</div></div>`;
    }
    if (g === 'niuniu') {
      return `<div class="cs-felt-l cs-tbl t-niuniu"><span class="cs-tshoe"></span>
      <div class="cs-darc"><span>跟莊家比五張牌的「牛」</span></div>
      <div class="cs-circles"><div class="cs-circle on"><span>底注</span>${stack}</div><div class="cs-circle later"><span>押 1–3 倍</span><small>看四張牌後決定</small></div></div>
      <div class="cs-pays"><span>牛七到牛九 ×2・牛牛 ×3</span><span>五花牛・炸彈・五小牛 ×5</span></div></div>`;
    }
    if (g === 'zjh') {
      return `<div class="cs-felt-l cs-tbl t-zjh"><span class="cs-tshoe"></span>
      <div class="cs-darc"><span>跟莊家比三張牌・連玩三局</span></div>
      <div class="cs-circles"><div class="cs-circle on"><span>底注</span>${stack}</div><div class="cs-circle later"><span>跟注・加注</span><small>看牌後決定</small></div></div>
      <div class="cs-pays"><span>豹子＞同花順＞同花＞順子＞對子＞單張</span><span>悶牌跟注只出一半</span></div></div>`;
    }
    const bj = g === 'blackjack';
    return `<div class="cs-felt-l cs-tbl t-${g}"><span class="cs-tshoe"></span>
      <div class="cs-darc"><span>${bj ? '莊家拿到 17 點以上就停牌' : '莊家　與你比最好的五張牌'}</span></div>
      <div class="cs-circles"><div class="cs-circle on"><span>${bj ? '下注' : '底注'}</span>${stack}</div>${bj ? '' : '<div class="cs-circle later"><span>跟注</span><small>看翻牌後決定</small></div>'}</div>
      <div class="cs-pays">${bj ? '<span>黑傑克 贏 1.5 倍</span><span>其他贏 1 倍</span><span>頭兩張可加倍</span>' : '<span>贏了兩份 1 賠 1</span><span>棄牌只輸底注</span>'}</div></div>`;
  }

  /**
   * 輪盤's betting layout as printed on a real table: the 0, the 3 × 12 numbers (red / black), the dozens, then
   * 1–18 / 雙 / 紅◆ / 黑◆ / 單 / 19–36; landscape as seen from the side, portrait from the end (12 rows of 3).
   * The stake sits as a chip stack on the chosen zone.
   */
  private rouletteLayout(por: boolean, mini = false): string {
    const stack = this.stake > 0 ? chipStack(this.stake, !mini) : '';
    // Selected (glowing) and, at the result, every zone the number wins lit up.
    const cls = (sel: boolean, b: C.RouletteBet) => `${sel ? ' on' : ''}${this.hitNum >= 0 && C.rouletteWins(b, this.hitNum) ? ' hit' : ''}`;
    const tag = mini ? 'div' : 'button';
    const cell = (n: number) => {
      const r = Math.floor((n - 1) / 3), c = (n - 1) % 3;
      const pos = por ? `grid-row:${r + 2};grid-column:${c + 3}` : `grid-row:${3 - c};grid-column:${r + 2}`;
      const sel = this.bet === 'num' && this.number === n;
      return `<${tag} class="cs-z n ${C.RED.has(n) ? 'r' : 'b'}${cls(sel, { kind: 'number', n })}" data-num="${n}" style="${pos}"><span>${n}</span>${sel ? stack : ''}</${tag}>`;
    };
    const z0 = this.bet === 'num' && this.number === 0;
    const zero = `<${tag} class="cs-z n z${cls(z0, { kind: 'number', n: 0 })}" data-num="0" style="${por ? 'grid-row:1;grid-column:3 / 6' : 'grid-row:1 / 4;grid-column:1'}"><span>0</span><small>單號 贏 35 倍</small>${z0 ? stack : ''}</${tag}>`;
    const dozens = [1, 2, 3].map(k => `<${tag} class="cs-z o${cls(this.bet === `d${k}`, { kind: 'dozen', n: k })}" data-bet="d${k}" style="${por ? `grid-row:${(k - 1) * 4 + 2} / ${k * 4 + 2};grid-column:2` : `grid-row:4;grid-column:${(k - 1) * 4 + 2} / ${k * 4 + 2}`}"><span>第${['一', '二', '三'][k - 1]}打</span><small>贏 2 倍</small>${this.bet === `d${k}` ? stack : ''}</${tag}>`).join('');
    const outs: [C.RouletteBet['kind'], string][] = [['low', '1–18'], ['even', '雙'], ['red', ''], ['black', ''], ['odd', '單'], ['high', '19–36']];
    const outside = outs.map(([k, label], i) => `<${tag} class="cs-z o${cls(this.bet === k, { kind: k } as C.RouletteBet)}" data-bet="${k}" style="${por ? `grid-row:${i * 2 + 2} / ${i * 2 + 4};grid-column:1` : `grid-row:5;grid-column:${i * 2 + 2} / ${i * 2 + 4}`}">${k === 'red' || k === 'black' ? `<i class="cs-dia ${k}"></i>` : `<span>${label}</span>`}<small>贏 1 倍</small>${this.bet === k ? stack : ''}</${tag}>`).join('');
    return `<div class="cs-rl ${por ? 'por' : 'land'}${mini ? ' mini' : ''}">${zero}${Array.from({ length: 36 }, (_, i) => cell(i + 1)).join('')}${dozens}${outside}</div>`;
  }

  /** 百家樂 / 骰寶 in play: the betting zones printed on the felt, the stake on the chosen one, the winner lit. */
  private playZones(): string {
    const stack = this.stake > 0 ? chipStack(this.stake, false) : '';
    const zone = (k: string, label: string, pay: string, sel: boolean) =>
      `<div class="cs-zn k-${k}${sel ? ' on' : ''}${this.won === k ? ' win' : ''}"><span>${label}</span><small>${pay}</small>${sel ? stack : ''}</div>`;
    if (this.game === 'baccarat') return `<div class="cs-zones bac">${zone('player', '閒', '贏 1 倍', this.bacBet === 'player')}${zone('tie', '和', '贏 8 倍', this.bacBet === 'tie')}${zone('banker', '莊', '贏 0.95 倍', this.bacBet === 'banker')}</div>`;
    if (this.game === 'sicbo') return `<div class="cs-zones sic">${zone('small', '小', '4–10 點', this.sicBet === 'small')}${zone('big', '大', '11–17 點', this.sicBet === 'big')}<div class="cs-zn k-triple${this.won === 'triple' ? ' win' : ''}"><span>豹子</span><small>莊家通殺</small></div></div>`;
    return '';
  }

  // ---------------------------------------------------------------- the table

  private renderTable(main: HTMLElement) {
    const t = this.table;
    // Only the cards new since the last drawing fly in (a card turned over flips).
    const row = (cards: (number | null)[], cls: 'dealer' | 'player' | 'board') => {
      const was = this.seen[cls];
      let k = 0;
      // a card turned over: flipped for everyone to see, or peeked at (看牌: lifted from a corner) by its own player
      const turn = (i: number) => (was[i] === null && this.squeezing === cls ? 'squeeze' : was[i] === null && this.peeking === cls ? 'peek' : 'flip');
      const html = `<div class="cs-cards ${cls}${this.best.length ? ' show' : ''}${this.react?.side === cls ? ` ${this.react.kind}` : ''}">${cards.map((c, i) => cardHtml(c, `${i >= was.length ? 'deal' : was[i] !== c ? turn(i) : ''}${c !== null && this.best.includes(c) ? ' best' : ''}`, i >= was.length ? k++ : 0)).join('')}</div>`;
      this.seen[cls] = [...cards];
      return html;
    };
    let center = '';
    // 輪盤: the wheel beside (portrait: above) the betting layout with the stake on its zone, the winners lit.
    if (this.game === 'roulette') center = `<div class="cs-wheel-box">${wheelHtml()}<div class="cs-orbit${this.settled ? ' settle' : ''}"><div class="cs-ball"></div></div><div class="cs-pointer">▼</div><div class="cs-wheel-num"></div></div><div class="cs-mini">${this.rouletteLayout(false, true)}</div>`;
    else if (this.game === 'sicbo') {
      center = `<div class="cs-dice-box"><div class="cs-cup${this.dice.length ? ' up' : ''}"></div><div class="cs-dice${this.diceShown ? ' still' : ''}">${this.dice.map((n, i) => diceHtml(n, i)).join('')}</div></div>`;
      if (this.dice.length) this.diceShown = true;
    } else if (this.game === 'holdem') center = row(t.board, 'board');
    const bk = this.choose.banker, p = this.choose.p;
    const dealerLabel = this.game === 'baccarat' ? '莊' : `莊家 ${esc(name(this.ctx, bk))}`;
    const playerLabel = this.game === 'baccarat' ? '閒' : esc(name(this.ctx, p));
    const cards = this.game !== 'roulette' && this.game !== 'sicbo';
    // 21點 / 德州: the stake in the betting circle; the other halls have it on their zone (it slides to the winner).
    const zoned = this.game === 'roulette' || this.game === 'baccarat' || this.game === 'sicbo';
    const pot = this.pot && !zoned ? `<div class="cs-pot ${this.pot}"><i></i><i></i><i></i><span>${money(this.stake)}</span></div>` : '';
    if (this.pot === 'in') this.pot = 'on';
    // The one who plays on this screen sits at the bottom (the user 2026-11-26: 「只要是玩家對電腦 玩家永遠在下面…在線模式
    // …操作者永遠在下面」): a human banker against a computer — or this phone's banker online — swaps the two sides; two
    // humans on one screen keep the banker on top. (百家樂's 閒 / 莊 are hands, not people: never swapped.)
    const g = this.ctx.game;
    const flip = this.game !== 'baccarat' && seatLocal.mine(bk, g) && !seatLocal.mine(p, g);
    const dealerSide = cards ? `<div class="cs-side dealer${this.natural.dealer ? ' natural' : ''}"><span class="cs-who">${dealerLabel}</span>${row(t.dealer, 'dealer')}<span class="cs-total">${esc(t.dealerNote)}</span></div>` : '';
    const playerSide = cards ? `<div class="cs-side player${this.natural.player ? ' natural' : ''}"><span class="cs-who">${playerLabel}</span>${row(t.player, 'player')}<span class="cs-total">${esc(t.playerNote)}</span></div>` : '';
    main.innerHTML = `${this.game === 'baccarat' ? `<div class="cs-road">${this.roadBoard(false)}</div>` : ''}<div class="cs-felt${flip ? ' flip' : ''} t-${this.game}${this.pot === 'guest' || this.pot === 'banker' ? ` pay-${this.pot}` : ''}">
        ${cards ? '<div class="cs-shoe"></div>' : ''}
        ${flip ? playerSide : dealerSide}
        <div class="cs-center">${center}<div class="cs-note">${esc(t.note)}</div>${this.playZones()}</div>
        ${flip ? dealerSide : playerSide}
        ${pot}
      </div>
      <div class="cs-bar">${this.caption ? `<span class="cs-on cs-cap2">${pieces(this.caption)}</span>` : `<span class="cs-on">${esc(this.betText())}</span>`}<div class="cs-moves"></div></div>
      ${this.banner ? `<div class="cs-bwrap"><div class="cs-banner ${this.banner.cls}">${this.banner.cls === 'win' ? `<div class="cs-burst">${Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * (360 / 18)}deg;--d:${(i % 3) * 60}ms"></i>`).join('')}</div>` : ''}<b class="fit">${esc(this.banner.text)}${this.banner.amount ? ` <em class="cs-amt ${this.banner.amountCls ?? ''}">${esc(this.banner.amount)}</em>` : ''}</b>${this.banner.math ? `<div class="cs-math">${pieces(this.banner.math)}</div>` : ''}${this.banner.water ? `<div class="cs-water">${this.banner.water}</div>` : ''}<span>${hlNum(esc(this.banner.sub))}</span>${this.phase === 'result' && [this.choose.p, this.choose.banker].some(q => seatLocal.mine(q, this.ctx.game)) ? '<em class="cs-tapnext">點一下繼續</em>' : ''}</div></div>` : ''}`;
    const moves = main.querySelector<HTMLElement>('.cs-moves')!;
    if (this.banking) {
      const b = this.banking;
      main.querySelector('.cs-bar')!.classList.add('asking');
      moves.innerHTML = b.phase === 'open' ? `<button class="candy yes" data-m="open">${OPEN_WORD[b.game] ?? '開局'}</button>`
        : b.phase === 'bj-dealer' ? '<button class="candy yes" data-m="hit">要牌</button><button class="candy no" data-m="stand">停牌</button>'
        : '<button class="candy yes" data-m="call">開牌比大小</button><button class="candy no" data-m="fold">認輸（只賠底注）</button>';
    } else if (this.ask?.phase === 'niuniu' && this.resolve) {
      // 牛牛: the visitor's ×bet, or a human banker's double
      const a = this.ask;
      main.querySelector('.cs-bar')!.classList.add('asking');
      moves.innerHTML = a.side === 'guest'
        ? (a.bets ?? [1]).map(b => `<button class="candy yes" data-m="${b}">押 ${b} 倍 ${money(a.stake * b)}</button>`).join('')
        : '<button class="candy yes" data-m="double">加倍</button><button class="candy no" data-m="keep">不加倍</button>';
    } else if (this.ask?.phase === 'zjh' && this.resolve) {
      // 炸金花: this phone's move (the visitor's, or a human banker's); what a follow costs on its button
      const a = this.ask;
      main.querySelector('.cs-bar')!.classList.add('asking');
      moves.innerHTML = a.moves.map(m => `<button class="candy${m === 'fold' ? ' no' : m === 'look' ? '' : ' yes'}" data-m="${m}">${ZJH_WORD[m] ?? m}${m === 'call' || m === 'show' ? ` ${money(a.cost)}` : m === 'raise' ? ` ${money(a.seen ? a.unit * 2 : a.unit)}` : ''}</button>`).join('')
        // (棄牌 greyed until the cards are looked at — the user 2026-11-26)
        + (a.moves.includes('fold') ? '' : '<button class="candy no" disabled title="看牌後才能棄牌">棄牌</button>');
    } else if (this.phase === 'blackjack' && this.ask?.phase === 'blackjack' && !this.watch) {
      const a = this.ask;
      main.querySelector('.cs-bar')!.classList.add('asking');
      moves.innerHTML = `<button class="candy yes" data-m="hit">要牌</button><button class="candy no" data-m="stand">停牌</button>${a.canDouble ? `<button class="candy" data-m="double">加倍 +${money(a.double ?? this.stake)}</button>` : ''}`;
    } else if (this.phase === 'holdem' && this.ask?.phase === 'holdem' && !this.watch) {
      const call = this.ask.call ?? this.stake;
      main.querySelector('.cs-bar')!.classList.add('asking');
      moves.innerHTML = `<button class="candy yes" data-m="call">${call < this.stake ? '全押' : '跟注'} +${money(call)}</button><button class="candy no" data-m="fold">棄牌</button>`;
    }
    this.dealFrom(main);
    moves.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(b => b.onclick = () => { audio.ui(b.dataset.m === 'stand' || b.dataset.m === 'fold' ? 'no' : 'yes'); moves.innerHTML = ''; this.answer(b.dataset.m); });
    if (this.game === 'roulette') this.placeWheel(false);
  }

  /**
   * 發牌: every card dealt this drawing flies out of the shoe (where the shoe stands on this table; from the top
   * corner when there is none), one after the other, with the slide's sound.
   */
  private dealFrom(main: HTMLElement) {
    const dealt = [...main.querySelectorAll<HTMLElement>('.cs-card.deal')];
    if (!dealt.length) return;
    const shoe = main.querySelector<HTMLElement>('.cs-shoe')?.getBoundingClientRect(), box = main.getBoundingClientRect();
    const sx = shoe ? shoe.left + shoe.width / 2 : box.right - 40, sy = shoe ? shoe.top + shoe.height / 2 : box.top + 30;
    const k = main.offsetWidth ? box.width / main.offsetWidth : 1;   // the stage's scale (CSS px on screen per stage px)
    dealt.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--dx', `${(sx - (r.left + r.width / 2)) / k}px`);
      el.style.setProperty('--dy', `${(sy - (r.top + r.height / 2)) / k}px`);
      casinoSfx.deal((60 + i * 110) / 1000);
    });
  }

  private betText(): string {
    const g = C.GAME_NAMES[this.game];
    if (this.game === 'roulette') return `${g}・押${this.bet === 'num' ? `${this.number}號` : ROULETTE_BETS.find(r => r.key === this.bet)?.label ?? ''}・${money(this.stake)}`;
    if (this.game === 'baccarat') return `${g}・押${C.BACCARAT_NAMES[this.bacBet]}・${money(this.stake)}`;
    if (this.game === 'sicbo') return `${g}・押${C.SICBO_NAMES[this.sicBet]}・${money(this.stake)}`;
    return `${g}・下注 ${money(this.stake)}`;
  }

  private answer(v: unknown) { const r = this.resolve; this.resolve = null; this.banking = null; r?.(v); }

  /** The visitor's bet on the table (roulette / 百家樂 / 骰寶 zones) from a choice. */
  private setBet(bet: unknown) {
    if (!bet) return;
    if (this.game === 'roulette') { const b = bet as C.RouletteBet; this.bet = b.kind === 'number' ? 'num' : b.kind === 'dozen' ? `d${b.n}` : b.kind; if (b.kind === 'number') this.number = b.n; }
    if (this.game === 'baccarat') this.bacBet = bet as C.BaccaratBet;
    if (this.game === 'sicbo') this.sicBet = bet as C.SicboBet;
  }

  /** The table as a banker's question shows it; `mine`: this phone is the banker (its own cards, the guest's hidden). */
  private showBank(a: BankAsk, mine: boolean) {
    const guest = name(this.ctx, a.guest), bk = name(this.ctx, a.banker);
    this.ask = null;
    this.stake = a.stake;
    if (a.phase === 'open') {
      this.phase = 'result'; this.game = a.game; this.setBet(a.bet);
      this.table = { dealer: [], player: [], board: [], note: '', dealerNote: '', playerNote: '' };
      this.caption = mine ? `${guest} ${this.betText().split('・').slice(1).join(' ')}：輪到你開局` : `莊家 ${bk} 準備${OPEN_WORD[a.game] ?? '開局'}…`;
    } else if (a.phase === 'bj-dealer') {
      const dealer = a.dealer ?? [], player = a.player ?? [], dv = C.bjValue(dealer).total, pv = C.bjValue(player).total;
      this.phase = 'blackjack'; this.game = 'blackjack'; this.pot = this.pot || 'in';
      this.table = { ...this.table, dealer: [...dealer], player: [...player], board: [], note: '', dealerNote: `${dv} 點`, playerNote: `${pv} 點${a.doubled ? '（加倍）' : ''}` };
      this.caption = mine ? `你 ${dv} 點，${guest} ${pv} 點：要牌還是停牌？` : `莊家 ${bk} ${dv} 點，正在想要不要牌…`;
      this.peeking = mine ? 'dealer' : '';
    } else {
      this.phase = 'holdem'; this.game = 'holdem'; this.pot = this.pot || 'in';
      const board = a.board ?? [], own = mine ? [...(a.dealer ?? [])] : [null, null];
      const hole = !mine && !this.watch && this.table.player.length ? this.table.player : [null, null];
      this.table = { ...this.table, dealer: own, player: hole, board: [...board, null, null], note: '', dealerNote: mine ? C.bestHand([...(a.dealer ?? []), ...board]).name : '', playerNote: '' };
      this.caption = mine ? `${guest} 跟注了：開牌比大小，還是認輸只賠底注？` : `${guest} 跟注了，莊家 ${bk} 正在想開牌還是認輸…`;
      this.peeking = mine ? 'dealer' : '';
    }
  }

  /** Hands of the 路單 held back (the one being played out, until its result shows). */
  roadLag = 0;
  /** The map's 路單 (baccarat-road.ts), sized for where it hangs: the hall's card while choosing, over the table in play. */
  private roadBoard(card: boolean): string {
    const all = (this.ctx.game.rules as unknown as { road?: RoadMark[] } | undefined)?.road ?? [];
    const road = this.roadLag ? all.slice(0, Math.max(0, all.length - this.roadLag)) : all;
    const por = !!this.scene?.portrait;
    return card ? (por ? roadHtml(road, 8, 21, 8) : roadHtml(road, 5, 8, 10)) : (por ? roadHtml(road, 7, 19, 12) : roadHtml(road, 14, 34, 13));
  }
  /** The banker's first sight of a computer's visit has been played (the deal, the computer's moves). */
  introDone = false;
  /**
   * This phone is the banker: the table with the banker's buttons, until tapped. A computer's visit to this screen's
   * hall opens with the deal from the shoe and the computer's moves one by one before the buttons (the user 2026-11-26:
   * 「電腦來我的館，我當莊」 — 「為啥不讓我看發牌的動畫呢」).
   */
  async bank(a: BankAsk): Promise<unknown> {
    if (!this.introDone) { this.introDone = true; await this.bankIntro(a); }
    this.showBank(a, true);
    this.banking = a;
    this.render();
    return new Promise(resolve => { this.resolve = resolve; });
  }
  private async bankIntro(a: BankAsk) {
    const guest = name(this.ctx, a.guest), step = (ms: number) => sleep(ms);
    if (a.phase === 'bj-dealer') {
      const dealer = a.dealer ?? [], player = a.player ?? [];
      this.phase = 'blackjack'; this.game = 'blackjack'; this.stake = a.stake; this.pot = 'in';
      this.caption = `${guest} 下注 ${money(a.stake)}`;
      this.table = { dealer: [dealer[0], null], player: player.slice(0, 2), board: [], note: '', dealerNote: '', playerNote: `${C.bjValue(player.slice(0, 2)).total} 點` };
      this.render(); await step(1300);
      for (let i = 2; i < player.length; i++) {
        this.caption = `${guest}：${a.doubled && i === player.length - 1 ? '加倍' : '要牌'}`;
        this.table = { ...this.table, player: player.slice(0, i + 1), playerNote: `${C.bjValue(player.slice(0, i + 1)).total} 點` };
        this.render(); await step(900);
      }
      this.caption = `${guest}：停牌`; this.render(); await step(700);
    } else if (a.phase === 'he-banker') {
      this.phase = 'holdem'; this.game = 'holdem'; this.stake = a.stake; this.pot = 'in';
      this.caption = `${guest} 下底注 ${money(a.stake)}`;
      this.table = { dealer: [null, null], player: [null, null], board: [], note: '', dealerNote: '', playerNote: '' };
      this.render(); await step(1100);
      this.table = { ...this.table, dealer: [...(a.dealer ?? [])], board: [...(a.board ?? []), null, null], note: '翻牌', dealerNote: C.bestHand([...(a.dealer ?? []), ...(a.board ?? [])]).name };
      this.render(); await step(1300);
      this.caption = `${guest}：跟注 +${money(a.call ?? a.stake)}`; this.render(); await step(800);
    } else if (a.phase === 'open') {
      this.showBank(a, true);
      this.caption = `${guest} ${this.betText().split('・').slice(1).join(' ')}`;
      this.render(); await step(1100);
    }
  }

  /** 炸金花 hands already shown at their end (zjh-hand): the result then shows only the total. */
  handsShown = 0;
  /** A 炸金花 hand's end: both hands turned over, who won and how much, the winner's slam; a moment to see it. */
  async zjhHandEnd(h: C.ZjhHandRecord, n: number, of: number, total: number) {
    if (this.closed) return;
    this.handsShown = n;
    const who = name(this.ctx, this.choose.p);
    const bv = !this.watch && seatLocal.mine(this.choose.banker, this.ctx.game) && !seatLocal.mine(this.choose.p, this.ctx.game);
    this.ask = null; this.resolve = null; this.peeking = '';
    this.phase = 'zjh'; this.game = 'zjh';
    // (the line under each hand is its 牌型; how the hand was decided is the middle line — the user 2026-11-26: 「我不是同花
    // 贏的，為啥下面還顯示我是同花」: a fold decides without comparing the hands)
    const gN = zjhName(h.guest), bN = zjhName(h.banker), winner = h.winner === 'guest' ? who : '莊家';
    const how = h.winner === 'push' ? `比牌・${gN}對${bN}・平手`
      : h.how === 'fold' ? `${h.winner === 'guest' ? '莊家' : who}棄牌，沒比牌・${winner}贏`
        : `比牌・${h.winner === 'guest' ? gN : bN} 贏 ${h.winner === 'guest' ? bN : gN}・${winner}贏`;
    this.table = { dealer: [...h.banker], player: [...h.guest], board: [], dealerNote: `牌型：${bN}`, playerNote: `牌型：${gN}`,
      note: `${how}${h.why ? `・${h.why} ×${h.mult}` : ''}　${h.net >= 0 ? '+' : '−'}${money(Math.abs(h.net))}` };
    this.caption = `第 ${n}／${of} 局結束・${who}累計 ${total >= 0 ? '+' : '−'}${money(Math.abs(total))}`;
    casinoSfx.flip(); this.render();
    await sleep(700);
    if (h.winner !== 'push') {
      const step = (ms: number) => sleep(ms);
      await this.reactWith(bv ? 'dealer' : 'player', bv ? h.winner === 'banker' : h.winner === 'guest', step);
    }
    await sleep(1400);
  }
  /** The 炸金花 hand last announced (ROUND n). */
  private roundShown = 0;
  /**
   * 「ROUND 1」 big over the table as a 炸金花 hand begins (the user 2026-11-26: 「每一局前面要出一個 round1 round2 round3
   * 不然我都不知道哪局是哪局」); on the scene's own layer, so a redraw of the table leaves it be.
   */
  private roundSplash(n: number, of: number) {
    if (!this.scene || this.closed) return;
    const el = document.createElement('div');
    el.className = 'cs-round-splash';
    el.innerHTML = `<b>ROUND ${n}</b><small>第 ${n} 局・共 ${of} 局</small>`;
    this.scene.root.append(el);
    casinoSfx.chips(0.05, 4);
    setTimeout(() => el.remove(), 1700);
  }
  /** 炸金花's table at a move (`mine`: this phone decides): its own cards once looked at, the other's face down. */
  private zjhTable(a: ZjhAsk, mine: boolean) {
    if (a.hand !== this.roundShown) { this.roundShown = a.hand; this.roundSplash(a.hand, a.hands); }
    const who = name(this.ctx, a.side === 'guest' ? a.guest : (a.banker ?? this.choose.banker));
    const back = [null, null, null];
    this.phase = 'zjh'; this.game = 'zjh'; this.stake = a.stake; this.pot = this.pot || 'in';
    const own = mine && a.cards ? [...a.cards] : back;
    this.peeking = mine ? (a.side === 'banker' ? 'dealer' : 'player') : '';
    this.table = { dealer: a.side === 'banker' ? own : back, player: a.side === 'guest' ? own : back, board: [], note: `第 ${a.hand}／${a.hands} 局・底注 ${money(a.stake)}`, dealerNote: `已下 ${money(a.put.banker)}`, playerNote: `已下 ${money(a.put.guest)}` };
    const last = a.history[a.history.length - 1];
    const did = last ? `${last.side === 'guest' ? name(this.ctx, a.guest) : '莊家'}${ZJH_WORD[last.move] ?? last.move}${last.paid ? ` ${money(last.paid)}` : ''}・` : '';
    this.caption = mine ? `${did}${a.seen ? `你的牌：${zjhName(a.cards)}` : '你還沒看牌（悶牌跟注只要一半）'}` : `${did}${who} 正在想…`;
  }

  /** 牛牛's table at a decision (`mine`: this phone decides): its own four cards, the other's face down. */
  private nnTable(a: NnAsk, mine: boolean) {
    const who = name(this.ctx, a.side === 'guest' ? a.guest : (a.banker ?? this.choose.banker));
    const back = [null, null, null, null, null];
    this.phase = 'niuniu'; this.game = 'niuniu'; this.stake = a.stake; this.pot = this.pot || 'in';
    const own = mine ? [...a.four, null] : back;
    this.peeking = mine ? (a.side === 'banker' ? 'dealer' : 'player') : '';
    this.table = { dealer: a.side === 'banker' ? own : back, player: a.side === 'guest' ? own : back, board: [], note: a.side === 'banker' ? `閒家押 ${a.bet ?? 1} 倍` : `底注 ${money(a.stake)}`, dealerNote: '', playerNote: '' };
    this.caption = mine ? (a.side === 'guest' ? '看了四張牌：押幾倍？' : `閒家押 ${a.bet ?? 1} 倍：要不要加倍？`) : `${who} 正在想…`;
  }

  /** Waits for the player's answer to `a`. */
  wait(a: CasinoAsk): Promise<unknown> {
    this.ask = a;
    if (a.phase === 'niuniu') {
      this.nnTable(a, true);
      const p = new Promise(resolve => { this.resolve = resolve; });
      this.render();
      return p.then(v => (a.side === 'guest' ? Number(v) : v));
    }
    if (a.phase === 'zjh') {
      this.zjhTable(a, true);
      const p = new Promise(resolve => { this.resolve = resolve; });
      this.render();   // (after the promise: the buttons show while an answer is awaited)
      return p;
    }
    if (a.phase === 'blackjack') {
      this.phase = 'blackjack'; this.game = 'blackjack';
      this.table = { ...this.table, dealer: [a.up, null], player: [...a.player], note: a.canDouble ? '要牌・停牌・還是加倍？' : '再要一張，還是停牌？', playerNote: `${C.bjValue(a.player).total} 點`, dealerNote: '' };
    } else if (a.phase === 'holdem') {
      this.phase = 'holdem'; this.game = 'holdem';
      this.table = { ...this.table, dealer: [null, null], player: [...a.hole], board: [...a.board, null, null], note: '牌不錯就跟注，不好就棄牌', playerNote: C.bestHand([...a.hole, ...a.board]).name, dealerNote: '' };
    }
    this.render();
    return new Promise(resolve => { this.resolve = resolve; });
  }

  /**
   * 派對模式: another phone's player at this table (the user 2026-11-26: 「圍觀…我肯定得看他們的賭局怎麼賭的」). The
   * question is the same on every phone, so the others and the spectators see the table as it is played: the hall
   * while the stake is chosen, the cards dealt so far and what is being decided; the result then plays on this page.
   */
  peek(a: CasinoAsk | BankAsk) {
    const who = name(this.ctx, this.choose.p);
    if (isBank(a)) { this.showBank(a, false); this.render(); return; }
    if (a.phase === 'zjh') { this.ask = null; this.zjhTable(a, false); this.render(); return; }
    if (a.phase === 'niuniu') { this.ask = null; this.nnTable(a, false); this.render(); return; }
    this.ask = null;
    if (a.phase === 'choose') {
      this.phase = 'result';
      this.table = { dealer: [], player: [], board: [], note: '', dealerNote: '', playerNote: '' };
      this.caption = `${who} 正在下注…`;
    } else if (a.phase === 'blackjack') {
      this.phase = 'blackjack'; this.game = 'blackjack'; this.stake = a.stake; this.pot = this.pot || 'in';
      this.table = { ...this.table, dealer: [a.up, null], player: [...a.player], board: [], note: '', playerNote: `${C.bjValue(a.player).total} 點`, dealerNote: '' };
      this.caption = `${who} 正在想：${a.canDouble ? '要牌・停牌・加倍' : '要牌還是停牌'}…`;
    } else {
      this.phase = 'holdem'; this.game = 'holdem'; this.stake = a.stake; this.pot = this.pot || 'in';
      // (a human banker decides after the call: the visitor's cards are not shown to the table before the showdown)
      const hidden = !!this.ctx.game.players[this.choose.banker]?.human;
      this.table = { ...this.table, dealer: [null, null], player: hidden ? [null, null] : [...a.hole], board: [...a.board, null, null], note: '', playerNote: C.bestHand([...a.hole, ...a.board]).name, dealerNote: '' };
      this.caption = `${who} 正在想：跟注還是棄牌…`;
    }
    this.render();
  }

  // ---------------------------------------------------------------- the result

  /** Plays the result of the visit (fast for a computer), then the payout banner; closes after it. */
  async result(fx: Fx) {
    const d = fx.data ?? {}, r = d.result as unknown as C.CasinoResult, net = Number(d.net), cap = Number(d.cap);
    this.phase = 'result';
    this.ask = null;
    this.roadLag = 1;   // (the 路單 without this hand until its result is out)
    this.peeking = ''; this.squeezing = ''; this.react = null;
    this.game = r.game;
    this.stake = Number(d.stake);
    if (typeof d.godLine === 'string' && d.godLine) this.choose = { ...this.choose, godLine: d.godLine };
    if (r.game === 'roulette') { this.bet = r.bet.kind === 'number' ? 'num' : r.bet.kind === 'dozen' ? `d${r.bet.n}` : r.bet.kind; if (r.bet.kind === 'number') this.number = r.bet.n; }
    if (r.game === 'baccarat') this.bacBet = r.bet;
    if (r.game === 'sicbo') this.sicBet = r.bet;
    this.best = []; this.natural = { player: false, dealer: false }; this.mood = ''; this.settled = false;
    this.hitNum = -1; this.won = ''; this.diceShown = false;
    this.pot = 'in';
    // A computer's visit is played at a readable pace (19 §7): its bet first, its moves one by one; a tap skips ahead.
    // (the reveal at its own pace whatever the game speed: the user 2026-11-26 「所有的牌局對結果展示的都太快了」)
    const step = (ms: number) => (this.skip ? Promise.resolve() : sleep(ms));
    const show = () => this.render();
    const who = name(this.ctx, this.choose.p), extra = Number(d.extra ?? this.stake);
    // This screen plays the banker against someone else's visitor: its own cards are squeezed open (碾牌) and slammed
    // or tossed (the user 2026-11-26: 「還要有翻牌碾牌的動畫效果才行」), as a visitor's are on its own table.
    const bv = !this.watch && seatLocal.mine(this.choose.banker, this.ctx.game) && !seatLocal.mine(this.choose.p, this.ctx.game);
    const mySide: 'dealer' | 'player' = bv ? 'dealer' : 'player';
    if (this.watch) {
      this.caption = `${who} ${r.game === 'blackjack' || r.game === 'holdem' ? '下注' : C.betLabel(r)} ${money(this.stake)}${Number(d.fee) ? `・門票 ${money(Number(d.fee))}` : ''}`;
      this.table = { dealer: [], player: [], board: [], note: '', dealerNote: '', playerNote: '' };
      show();
      await step(1100);
    }
    if (r.game === 'roulette') {
      this.table = { dealer: [], player: [], board: [], note: '', dealerNote: '', playerNote: '' };
      show();
      audio.sfx(Sfx.wheel, true);
      await this.spinWheel(r.number, this.skip ? 300 : (this.watch ? 2200 : 2600) * this.ctx.scale());
      audio.stop(Sfx.wheel);
      this.table.note = `${r.number} 號${r.number === 0 ? '' : C.RED.has(r.number) ? '・紅' : '・黑'}`;
      this.hitNum = r.number;
      show();
      this.placeWheel(true, r.number);
    } else if (r.game === 'blackjack') {
      // (this screen's banker has the house's cards in front of it already: they stay)
      const dealer: (number | null)[] = bv ? [...r.dealer] : [r.dealer[0], null];
      this.table = { dealer, player: [...r.player], board: [], note: '', dealerNote: '', playerNote: `${C.bjValue(r.player).total} 點${r.doubled ? '（加倍）' : ''}` };
      if (this.watch) {
        // The computer's moves one by one (要牌 / 停牌 / 加倍), each with a short pause.
        let dealt = 2;
        this.table.player = r.player.slice(0, 2);
        this.table.playerNote = `${C.bjValue(this.table.player as number[]).total} 點`;
        casinoSfx.flip(); show(); await step(700);
        for (const m of r.moves) {
          this.caption = `${who}：${m === 'hit' ? '要牌' : m === 'stand' ? '停牌' : `加倍 +${money(extra)}`}`;
          show(); await step(750);
          if (m === 'stand') continue;
          dealt += 1;
          this.table.player = r.player.slice(0, dealt);
          this.table.playerNote = `${C.bjValue(this.table.player as number[]).total} 點${m === 'double' ? '（加倍）' : ''}`;
          casinoSfx.flip(); show(); await step(500);
        }
        this.caption = '';
      }
      show();
      await step(420);
      if (bv) {
        // (this screen's banker drew the house's cards by hand: they stay as they are, not dealt again — the user
        // 2026-11-26 「我18點的時候要牌，下一把爆牌，但他為啥還要把牌重新發一遍呢」)
        this.table.dealer = [...r.dealer];
        this.table.dealerNote = `${C.bjValue(r.dealer).total} 點${C.bjValue(r.dealer).total > 21 ? '・爆牌' : ''}`;
        show(); await step(500);
      } else for (let i = 1; i < r.dealer.length; i++) {
        this.table.dealer = r.dealer.slice(0, i + 1);
        this.table.dealerNote = `${C.bjValue(r.dealer.slice(0, i + 1)).total} 點`;
        casinoSfx.flip(); show(); await step(480);
      }
      this.table.note = ({ blackjack: '黑傑克！', win: '贏了', push: '平手', lose: '輸了', bust: '爆牌', 'dealer-blackjack': '莊家黑傑克' } as const)[r.outcome];
      show();
      if (r.outcome !== 'push') {
        const guestWon = r.outcome === 'blackjack' || r.outcome === 'win';
        await this.reactWith(mySide, bv ? !guestWon : guestWon, step);
      }
    } else if (r.game === 'baccarat') {
      this.table = { dealer: [], player: [], board: [], note: '', dealerNote: '', playerNote: '' };
      const order: ['player' | 'dealer', number][] = [['player', r.player[0]], ['dealer', r.banker[0]], ['player', r.player[1]], ['dealer', r.banker[1]]];
      if (r.player[2] !== undefined) order.push(['player', r.player[2]]);
      if (r.banker[2] !== undefined) order.push(['dealer', r.banker[2]]);
      // Each card is dealt face down, then squeezed open (a slow peel; the side bet on: 咪牌, a corner at a time).
      const mine: 'player' | 'dealer' = r.bet === 'banker' ? 'dealer' : 'player';
      this.squeezing = r.bet === 'tie' ? '' : mine;
      for (const [k, [side, c]] of order.entries()) {
        const hand = side === 'player' ? this.table.player : this.table.dealer;
        hand.push(null); show(); await step(260);
        hand[hand.length - 1] = c;
        this.table.playerNote = `${C.bacTotal(this.table.player.filter((x): x is number => x !== null))} 點`;
        this.table.dealerNote = `${C.bacTotal(this.table.dealer.filter((x): x is number => x !== null))} 點`;
        casinoSfx.flip(); show(); await step(side === this.squeezing ? 1700 : 560);
        if (k === 3) {
          // 天生 8 / 9 on the first two cards glow.
          const nat = (h: (number | null)[]) => C.bacTotal(h.slice(0, 2) as number[]) >= 8;
          this.natural = { player: nat(this.table.player), dealer: nat(this.table.dealer) };
          if (this.natural.player || this.natural.dealer) { this.table.note = '天生贏家！'; show(); await step(500); }
        }
      }
      this.table.note = r.winner === 'tie' ? '和局' : `${C.BACCARAT_NAMES[r.winner]}贏`;
      this.won = r.winner;
      this.squeezing = '';
      show();
      if (r.bet !== 'tie' && r.winner !== 'tie') await this.reactWith(mine, r.winner === r.bet, step);
    } else if (r.game === 'sicbo') {
      this.table = { dealer: [], player: [], board: [], note: '搖骰中…', dealerNote: '', playerNote: '' };
      this.dice = [];
      show();
      const cup = this.scene.stage.querySelector<HTMLElement>('.cs-cup');
      cup?.classList.add('shake');
      audio.sfx(Sfx.dice);
      await step(1400);
      this.dice = [...r.dice];
      this.table.note = r.triple ? `豹子 ${r.dice[0]}${r.dice[0]}${r.dice[0]}！` : `${r.total} 點・${r.total >= 11 ? '大' : '小'}`;
      this.won = r.triple ? 'triple' : r.total >= 11 ? 'big' : 'small';
      show();
    } else if (r.game === 'niuniu') {
      // 牛牛: four cards each, the bets, then the fifth cards and the hands
      this.table = { dealer: [...r.banker.slice(0, 4), null], player: [...r.guest.slice(0, 4), null], board: [], note: '', dealerNote: '', playerNote: '' };
      casinoSfx.flip(); show(); await step(700);
      this.caption = `${who}押 ${r.bet} 倍${r.double ? '・莊家加倍' : ''}`;
      show(); await step(900);
      this.caption = '';
      // the visitor's fifth card squeezed open (咪牌), then the banker's turned over (this screen's banker: the
      // visitor's turned, its own squeezed)
      this.squeezing = bv ? '' : 'player';
      this.table.player = [...r.guest];
      this.table.playerNote = r.guestHand;
      casinoSfx.flip(); show(); await step(bv ? 700 : 1800);
      this.squeezing = bv ? 'dealer' : '';
      this.table.dealer = [...r.banker];
      this.table.dealerNote = r.bankerHand;
      this.table.note = `${r.winner === 'guest' ? who : '莊家'}贏・${r.winner === 'guest' ? r.guestHand : r.bankerHand} ×${r.mult}`;
      casinoSfx.flip(); show(); await step(bv ? 1800 : 700);
      this.squeezing = '';
      await this.reactWith(mySide, bv ? r.winner !== 'guest' : r.winner === 'guest', step);
    } else if (r.game === 'zjh' && this.handsShown >= r.hands.length) {
      // 炸金花 seen hand by hand (zjh-hand): the last hand stays, the total follows
      const h = r.hands[r.hands.length - 1];
      this.table = { dealer: [...h.banker], player: [...h.guest], board: [], note: `共 ${r.hands.length} 局`, dealerNote: zjhName(h.banker), playerNote: zjhName(h.guest) };
      this.caption = ''; show(); await step(300);
    } else if (r.game === 'zjh') {
      // 炸金花: each hand's moves in order, then both hands turned over
      for (const [i, h] of r.hands.entries()) {
        this.table = { dealer: [null, null, null], player: [null, null, null], board: [], note: `第 ${i + 1}／${r.hands.length} 局`, dealerNote: '', playerNote: '' };
        this.caption = ''; show();
        // (a table seen move by move already announced its rounds; a replay announces each)
        if (this.watch || this.roundShown === 0) { this.roundSplash(i + 1, r.hands.length); await step(1300); } else await step(500);
        for (const m of h.moves) {
          this.caption = `${m.side === 'guest' ? who : '莊家'}：${ZJH_WORD[m.move] ?? m.move}${m.paid ? ` ${money(m.paid)}` : ''}`;
          show(); await step(this.watch ? 650 : 420);
        }
        this.caption = '';
        if (bv) { this.squeezing = 'dealer'; }
        this.table.dealer = [...h.banker]; this.table.player = [...h.guest];
        this.table.dealerNote = zjhName(h.banker); this.table.playerNote = zjhName(h.guest);
        this.table.note = h.winner === 'push' ? '平手' : `${h.winner === 'guest' ? who : '莊家'}贏${h.how === 'fold' ? '（對方棄牌）' : ''}${h.why ? `・${h.why} ×${h.mult}` : ''}　${h.net >= 0 ? '+' : '−'}${money(Math.abs(h.net))}`;
        casinoSfx.flip(); show(); await step(bv ? 1400 : 700);
        this.squeezing = '';
        if (h.winner !== 'push') await this.reactWith(mySide, bv ? h.winner === 'banker' : h.winner === 'guest', step);
      }
    } else {
      this.table = { dealer: [null, null], player: [...r.hole], board: [...r.board.slice(0, 3), null, null], note: this.watch ? '翻牌' : r.called ? '跟注' : '棄牌', dealerNote: '', playerNote: C.bestHand([...r.hole, ...r.board.slice(0, 3)]).name };
      show();
      if (this.watch) {
        await step(800);
        this.caption = `${who}：${r.called ? `${extra < this.stake ? '全押' : '跟注'} +${money(extra)}` : '棄牌'}`;
        this.table.note = r.called ? '跟注' : '棄牌';
        show(); await step(850);
        this.caption = '';
      }
      if (r.bankerFold) {
        // a human banker conceded after the call: the house's cards turn over, no turn, no river
        await step(450);
        this.table.dealer = [...r.dealer];
        this.table.playerNote = r.playerHand;
        this.table.note = '莊家認輸';
        casinoSfx.flip(); show();
      } else if (r.called) {
        for (let i = 3; i < 5; i++) { await step(450); this.table.board[i] = r.board[i]; casinoSfx.flip(); show(); }
        await step(400);
        if (bv) this.squeezing = 'dealer';
        this.table.dealer = [...r.dealer];
        this.table.playerNote = r.playerHand; this.table.dealerNote = r.dealerHand;
        this.table.note = r.outcome === 'win' ? '贏了' : r.outcome === 'lose' ? '輸了' : '平手';
        // The winning five light up (the others dim).
        this.best = C.bestHand(r.outcome === 'lose' ? [...r.dealer, ...r.board] : [...r.hole, ...r.board]).five;
        casinoSfx.flip(); show();
        if (bv) { await step(1400); this.squeezing = ''; }
        if (r.outcome !== 'push') await this.reactWith(mySide, bv ? r.outcome === 'lose' : r.outcome === 'win', step);
      } else { this.table.note = '棄牌，輸掉底注'; show(); }
    }
    await step(500);
    const clipped = !!d.clipped, why = typeof d.why === 'string' ? d.why : '';
    const big = why ? `${why}${d.all ? `：全部${chipMode() ? '籌碼' : '現金'}` : ` ×${Number(d.mult)}`}・` : '';
    const bk = this.youBank ? '你（莊家）' : `莊家${name(this.ctx, this.choose.banker)}`;
    const math = typeof d.line === 'string' ? d.line : '';
    this.caption = '';
    this.pot = net > 0 || net === 0 ? 'guest' : 'banker';
    this.mood = net < 0 ? 'happy' : net > 0 ? 'sad' : '';
    // (a win: what the visitor gets after the hall's 水錢)
    const water = Number(d.water) || 0;
    // (the visitor named on a watched table and on this screen's banker's)
    const named = this.watch || (seatLocal.mine(this.choose.banker, this.ctx.game) && !seatLocal.mine(this.choose.p, this.ctx.game));
    this.roadLag = 0;
    // From this screen's side (the user 2026-11-26: 「應該寫誰輸給你多少錢或誰贏了你多少錢…贏錢了數字用綠色 +，輸了用紅色 −」):
    // its banker — 「阿土伯 輸給你 +500」 / 「阿土伯 贏了你 −500」; its visitor — 「你贏了 +X」 / 「你輸給約翰喬 −X」; a
    // table it only watches — who won or lost what, uncoloured
    const iBank = seatLocal.mine(this.choose.banker, this.ctx.game) && !seatLocal.mine(this.choose.p, this.ctx.game);
    const iPlay = seatLocal.mine(this.choose.p, this.ctx.game) && !this.watch;
    const bkName = name(this.ctx, this.choose.banker);
    // the 水錢 as a sum of its own: the win − the cut = what changes hands
    const waterLine = '';
    const gainCls = iBank ? 'down' : iPlay ? 'up' : '';
    const waterSum = water && net > 0
      ? `<span>${iBank ? `${esc(who)}贏` : iPlay ? '你贏' : `${esc(who)}贏`} <b class="cs-n">${esc(money(net))}</b></span><span>− 水錢 ${Math.round((water / net) * 100)}% <b class="cs-w">${esc(money(water))}</b><small>（歸${iBank ? '你' : esc(bkName)}）</small></span><span>= ${iBank ? '你付' : iPlay ? '你實得' : '實得'} <b class="cs-amt ${gainCls}">${esc(money(net - water))}</b></span>`
      : '';
    const clipLine = clipped && !math ? `超過上限，以 ${money(cap)} 計` : '';
    const subOf = (...xs: string[]) => xs.filter(Boolean).join('・');
    let mine = 0;   // what this screen's player gained (+) or lost (−); 0: not this screen's table
    if (net === 0) this.banner = { text: '平手', cls: 'push', math, sub: '退回賭注' };
    else if (iBank) {
      mine = net > 0 ? -(net - water) : -net;
      this.banner = net > 0
        ? { text: `${who} 贏了你`, amount: `−${money(net - water)}`, amountCls: 'down', cls: 'lose', math, sub: subOf(clipLine, waterLine, '你（莊家）付出') }
        : { text: `${who} 輸給你`, amount: `+${money(-net)}`, amountCls: 'up', cls: `win${why ? ' big' : ''}`, math, sub: subOf(math ? '' : big.replace(/・$/, ''), '你（莊家）收下') };
    } else if (iPlay) {
      mine = net > 0 ? net - water : net;
      this.banner = net > 0
        ? { text: '你贏了', amount: `+${money(net - water)}`, amountCls: 'up', cls: 'win', math, sub: subOf(clipLine, waterLine, `${bk}付出`) }
        : { text: `你輸給${bkName}`, amount: `−${money(-net)}`, amountCls: 'down', cls: `lose${why ? ' big' : ''}`, math, sub: subOf(math ? '' : big.replace(/・$/, ''), `付給${bk}`) };
    } else {
      this.banner = net > 0 ? { text: `${named ? `${who} ` : ''}贏 +${money(net - water)}`, cls: 'win', math, sub: subOf(clipLine, waterLine, `${bk}付出`) }
        : { text: `${named ? `${who} ` : ''}輸 −${money(-net)}`, cls: `lose${why ? ' big' : ''}`, math, sub: `${math ? '' : big}付給${bk}` };
    }
    if (this.banner && waterSum) this.banner.water = waterSum;
    // the sound from this screen's side too: its own gain sounds like a win
    const good = mine ? mine > 0 : net > 0;
    if (net === 0) audio.sfx(Sfx.couponFlip);
    else if (good) { casinoSfx.win(Math.abs(net) >= cap / 2); casinoSfx.chips(0.3, 10); if (Math.abs(net) >= cap / 2) audio.sfx(Sfx.fireworks); }
    else casinoSfx.lose();
    show();
    // The banner pops in the middle, then slides down to the bottom so the table's result stays in view.
    void this.scene.sleep(this.watch ? 700 : 1000).then(() => this.dockBanner());
    // (every result its full time whatever the game speed: everyone sees it, nobody can say they didn't — the user
    // 2026-11-26 「賭場結果顯示不能太快 不然大家都看不到結果 還容易不認賬」「所有的牌局對結果展示的都太快了」): one of this
    // screen's own (its player the visitor or the banker) stays until tapped (10 s at most; 派對模式 6 s, the others wait);
    // anyone else's at least 4 s; a tap ends it)
    await this.scene.wait(resultHold(this.ctx, [this.choose.p, this.choose.banker]) / Math.max(0.05, Math.min(1, this.ctx.scale())));
    this.close();
  }

  /** Slides the result banner from the middle down onto the bar (no redraw: the table keeps its state). */
  private dockBanner() {
    if (this.closed) return;
    const wrap = this.scene.stage.querySelector<HTMLElement>('.cs-bwrap'), ban = wrap?.querySelector<HTMLElement>('.cs-banner');
    if (!wrap || !ban) return;
    // Scaled about the middle, then moved so its bottom sits just above the page's bottom edge (scene units).
    // Landscape: to the bottom right, beside the bet line (the felt's zones stay in view).
    const por = this.scene.portrait, s = por ? 0.86 : 0.68, rh = wrap.offsetHeight, rw = wrap.offsetWidth, bh = ban.offsetHeight, bw = ban.offsetWidth;
    const dx = por ? 0 : Math.max(0, rw / 2 - 14 - (bw * s) / 2);
    wrap.style.transform = `translate(${dx}px, ${Math.max(0, rh / 2 - (por ? 10 : 6) - (bh * s) / 2)}px) scale(${s})`;
    wrap.classList.add('docked');
  }

  // ---------------------------------------------------------------- the wheel

  private placeWheel(done: boolean, n?: number) {
    const box = this.scene.stage.querySelector<HTMLElement>('.cs-wheel-box');
    if (!box) return;
    const wheel = box.querySelector<HTMLElement>('.w-rotor')!;
    wheel.style.transform = `rotate(${this.wheelAt}deg)`;
    if (done && n !== undefined) {
      const num = box.querySelector<HTMLElement>('.cs-wheel-num')!;
      num.textContent = String(n);
      num.className = `cs-wheel-num on ${n === 0 ? 'z' : C.RED.has(n) ? 'r' : 'b'}`;
    }
  }

  /** Turns the wheel so that pocket `n` stops under the ball at the top. */
  private async spinWheel(n: number, ms: number) {
    const i = C.WHEEL.indexOf(n), per = 360 / 37;
    const target = -(i * per) - 360 * 5;
    this.wheelAt = 0;
    this.placeWheel(false);
    const wheel = this.scene.stage.querySelector<HTMLElement>('.cs-wheel-box .w-rotor');
    if (wheel) {
      wheel.style.transition = 'none';
      wheel.style.transform = 'rotate(0deg)';
      void wheel.getBoundingClientRect();
      wheel.style.transition = `transform ${Math.max(300, ms)}ms cubic-bezier(.12,.6,.18,1)`;
      wheel.style.transform = `rotate(${target}deg)`;
    }
    // The ball runs the other way round the rim, slows down later than the wheel, then drops in at the top.
    const orbit = this.scene.stage.querySelector<HTMLElement>('.cs-orbit');
    if (orbit) {
      orbit.classList.remove('settle');
      orbit.style.transition = 'none';
      orbit.style.transform = 'rotate(0deg)';
      void orbit.getBoundingClientRect();
      orbit.style.transition = `transform ${Math.max(300, ms)}ms cubic-bezier(.2,.7,.25,1)`;
      orbit.style.transform = `rotate(${360 * 7}deg)`;
    }
    this.wheelAt = target;
    await sleep(Math.max(300, ms));
    this.settled = true;
    orbit?.classList.add('settle');
  }
}

/** A chip's face value as printed: chips in the finale, 千 / 萬 elsewhere. */
const chipLabel = (v: number) => (chipMode() ? (v / 100).toLocaleString('en-US') : v >= 10000 ? `${v / 10000}萬` : `${v / 1000}千`);
/** The chip tray (19 §5.1): four denominations, × the finale's blinds (19 §5.5); a tap adds one to the bet. */
function trayChips(mult = 1): string {
  return [1000, 5000, 10000, 50000].map((v, k) => `<button class="cs-chip v${k}" data-d="${v * mult}"><span>${chipLabel(v * mult)}</span></button>`).join('');
}
/** The bet as a little stack of chips with its amount, set on the chosen zone. */
function chipStack(amount: number, drop = true): string {
  const n = Math.min(4, 1 + Math.floor(Math.log10(Math.max(1, amount / 1000)) * 1.5));
  return `<span class="cs-stack${drop ? '' : ' still'}">${Array.from({ length: n }, (_, i) => `<i style="--k:${i}"></i>`).join('')}<b>${esc(money(amount))}</b></span>`;
}

/** A die face (CSS pips). */
export function diceHtml(n: number, i = 0): string {
  const pips: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  return `<div class="cs-die${n === 1 || n === 4 ? ' red' : ''}" style="--i:${i}">${Array.from({ length: 9 }, (_, i) => `<i${pips[n]?.includes(i) ? ' class="on"' : ''}></i>`).join('')}</div>`;
}

/** A hall's plate (the picker's art), or its emoji on a coloured tile while the art is missing. */
export function hallPlate(type: number, game: C.CasinoGame): string {
  return `<span class="cs-hplate t${type}"><img src="${PLATE(type)}" alt="" onerror="this.remove()"><em>${GAME_ICON[game]}</em></span>`;
}

/**
 * The roulette wheel in layers: the rotor (SVG: the 37 pockets in the exact European order, crisp numbers, under the
 * art turret) turns inside the static bowl art (its middle cut out), the ball (art) runs on the bowl's track.
 */
export function wheelHtml(): string {
  const R = 108, r2 = 70, per = (2 * Math.PI) / 37;
  const parts: string[] = [];
  C.WHEEL.forEach((n, i) => {
    const a0 = i * per - per / 2 - Math.PI / 2, a1 = a0 + per;
    const p = (a: number, rr: number) => `${(110 + rr * Math.cos(a)).toFixed(2)},${(110 + rr * Math.sin(a)).toFixed(2)}`;
    const col = n === 0 ? 'url(#cs-pz)' : C.RED.has(n) ? 'url(#cs-pr)' : 'url(#cs-pb)';
    parts.push(`<path d="M${p(a0, r2)} L${p(a0, R)} A${R},${R} 0 0 1 ${p(a1, R)} L${p(a1, r2)} A${r2},${r2} 0 0 0 ${p(a0, r2)}Z" fill="${col}" stroke="#ffd23f" stroke-width="1.6"/>`);
    const am = a0 + per / 2, tx = 110 + 92 * Math.cos(am), ty = 110 + 92 * Math.sin(am);
    parts.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" transform="rotate(${(am * 180) / Math.PI + 90} ${tx.toFixed(1)} ${ty.toFixed(1)})" text-anchor="middle" dominant-baseline="central">${n}</text>`);
  });
  const grad = (id: string, a: string, b: string) => `<radialGradient id="${id}" cx="110" cy="110" r="108" gradientUnits="userSpaceOnUse"><stop offset=".62" stop-color="${b}"/><stop offset=".86" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;
  return `<div class="cs-wheel3"><div class="w-rotor"><svg viewBox="0 0 220 220" class="cs-wheel"><defs>${grad('cs-pr', '#ff6b7a', '#d0102f')}${grad('cs-pb', '#5a5a80', '#22223a')}${grad('cs-pz', '#5cf08a', '#139a40')}
    <radialGradient id="cs-cone"><stop offset="0" stop-color="#fff2b0"/><stop offset=".7" stop-color="#e2a92a"/><stop offset="1" stop-color="#9a5a10"/></radialGradient></defs>
    <circle cx="110" cy="110" r="109" fill="#2a1250"/>${parts.join('')}<circle cx="110" cy="110" r="${r2}" fill="url(#cs-cone)" stroke="#2a1250" stroke-width="3"/></svg>
    <span class="w-turret"></span></div><span class="w-bowl"></span></div>`;
}

/** 炸金花 hand name of three cards (「同花順」「對子」…; empty while hidden). */
function zjhName(cards: (number | null)[] | null): string {
  if (!cards || cards.length !== 3 || cards.some(c => c === null)) return '';
  return Z.zjhHand(cards as number[]).name;
}

/** The page of the human's visit, from the first question to the result fx. */
let live: CasinoPage | null = null;

askScreens.casino = async (ctx, ask) => {
  const b = ask as unknown as BankAsk;
  if (isBank(b)) {
    // this phone is the banker (真人對真人): the table it watched, its buttons now
    if (!live || live.closed || live.choose.p !== b.guest) { live?.close(); live = pageFor(ctx, b, false); }
    else live.introDone = true;   // (a table this phone has been watching: the deal already seen)
    return live.bank(b);
  }
  const a = ask as unknown as CasinoAsk;
  if (a.phase === 'niuniu') {
    if (!live || live.closed || live.choose.p !== a.guest) { live?.close(); live = a.hall ? pageFor(ctx, a as unknown as BankAsk, a.side !== 'banker') : null; }
    if (!live) return a.side === 'guest' ? 1 : 'keep';
    return live.wait(a);
  }
  if (a.phase === 'zjh') {
    // the visitor's page; a human banker's own (the table it watched, or a new one from the duel's fields)
    if (!live || live.closed || live.choose.p !== a.guest) { live?.close(); live = a.hall ? pageFor(ctx, a as unknown as BankAsk, a.side !== 'banker') : null; }
    if (!live) return 'call';
    return live.wait(a);
  }
  if (a.phase === 'choose') {
    live?.close();
    live = new CasinoPage(ctx, a);
    live.open();
    return live.wait(a);
  }
  // (a watched table this phone took over midway — 接手: its moves are the computer's, its page goes)
  if (live?.watch) { live.close(); live = null; }
  if (!live || live.closed) return a.phase === 'blackjack' ? C.bjBasic(a.player, a.up) : 'call';
  return live.wait(a);
};

/**
 * 派對模式: another phone's player is asked at a table — this phone (a player waiting, a spectator) shows it as it is
 * played; the 'casino-result' fx then plays the end on the same page. Returns the closer for when the wait ends badly.
 */
export function watchCasino(ctx: ScreenContext, ask: unknown) {
  const a = ask as CasinoAsk | BankAsk;
  if (a.phase === 'choose') {
    live?.close();
    live = new CasinoPage(ctx, a, true);
    live.open();
  }
  const guest = isBank(a) || a.phase === 'zjh' || a.phase === 'niuniu' ? a.guest : a.p;
  if (isBank(a) && (!live || live.closed || live.choose.p !== guest)) { live?.close(); live = pageFor(ctx, a); }
  if (!live || live.closed || live.choose.p !== guest) return;
  live.peek(a);
}

/** A watching page for a banker's question when none is open (this phone came in midway). */
function pageFor(ctx: ScreenContext, a: BankAsk, watch = true): CasinoPage {
  // (`watch` false: this screen plays the banker — the result then shows the end, not the whole game again)
  const page = new CasinoPage(ctx, { t: 'casino', p: a.guest, phase: 'choose', game: a.game, hall: a.hall, banker: a.banker, facility: a.facility, name: a.name, level: a.level, cap: a.cap, min: 0, cash: a.cash, fee: a.fee }, watch);
  page.open();
  return page;
}

fxScreens['zjh-hand'] = async (_ctx, fx) => {
  const d = fx.data ?? {};
  const page = live && !live.closed && live.choose.p === fx.p ? live : null;
  if (page) await page.zjhHandEnd(d.rec as unknown as C.ZjhHandRecord, Number(d.hand), Number(d.hands), Number(d.net));
};

fxScreens['casino-result'] = async (ctx, fx) => {
  const d = fx.data ?? {};
  let page = live && !live.closed && live.choose.p === fx.p ? live : null;
  live = null;
  const net = Number(d.net), water = Number(d.water) || 0, game = String((d.result as { game?: string })?.game ?? '');
  // Computers among themselves: no table, the result at once (the user 2026-11-26: 「電腦和電腦之間賭博的話 動畫就不必讓我看了
  // 直接出結果就行」)
  if (!page && !seatLocal.mine(fx.p ?? 0, ctx.game) && !seatLocal.mine(fx.target ?? 0, ctx.game)) {
    const bk = name(ctx, fx.target ?? 0), word = C.GAME_NAMES[game as C.CasinoGame] ?? '賭場';
    await quickResult(ctx, fx.p ?? 0, `${name(ctx, fx.p ?? 0)}在${bk}的${String(d.name ?? '')}${word}館`,
      net > 0 ? `贏 +${money(net - water)}` : net < 0 ? `輸 −${money(-net)}` : '平手', net > 0 ? 'win' : net < 0 ? 'lose' : '',
      net > 0 ? `${water ? `抽水錢 ${money(water)}・` : ''}${bk}付出` : net < 0 ? `付給${bk}` : '退回賭注');
    logHall(ctx.game, fx.p ?? 0, fx.target ?? 0, game, net > 0 ? net - water : net);
    return;
  }
  if (!page) {
    // A computer's visit (or the human's on autopilot): the same table, replayed fast without controls.
    const p = ctx.game.players[fx.p ?? 0];
    page = new CasinoPage(ctx, {
      t: 'casino', p: fx.p ?? 0, phase: 'choose', game: ((d.result as { game?: C.CasinoGame })?.game ?? 'roulette'), hall: String(d.hall ?? ''),
      banker: fx.target ?? 0, facility: Number(d.facility), name: String(d.name ?? ''),
      level: Number(d.level), cap: Number(d.cap), min: 0, cash: (p?.cash ?? 0) + (p?.bank ?? 0), fee: Number(d.fee ?? 0),
    }, true);
    page.open();
  }
  await page.result(fx as Fx);
  // 牌局記錄 (ui/casino-log.ts): once shown, never before (no spoiler on the strip)
  logHall(ctx.game, fx.p ?? 0, fx.target ?? 0, game, net > 0 ? net - water : net);
};

/**
 * A result card on its own (computers among themselves: no table): the player's face, where, the outcome, a line under
 * it; 3 s whatever the game speed, a tap ends it.
 */
export async function quickResult(ctx: ScreenContext, p: number, where: string, outcome: string, cls: string, sub: string, ms = 3000) {
  const el = document.createElement('div');
  el.className = `cs-quick ${cls}`;
  const pl = ctx.game.players[p];
  el.innerHTML = `<div class="cs-quick-box">${pl ? face(ctx, pl.character, 'cs-quick-face') : ''}<div class="cs-quick-text"><small>${esc(where)}</small><b>${esc(outcome)}</b><span>${esc(sub)}</span></div></div>`;
  (ctx.shell.isConnected ? ctx.shell : document.body).append(el);
  audio.sfx(cls === 'win' ? Sfx.points : cls === 'lose' ? Sfx.monthlyLow : Sfx.couponFlip);
  await new Promise<void>(done => {
    const end = () => { clearTimeout(t); el.removeEventListener('pointerdown', end); done(); };
    const t = setTimeout(end, ms);
    el.addEventListener('pointerdown', end);
  });
  el.classList.add('out');
  setTimeout(() => el.remove(), 300);
}

// ------------------------------------------------------------------ 莊家不在！ the gods' slot machine (19 §5.4)

fxScreens['casino-auto'] = async (ctx, fx) => {
  const d = fx.data ?? {};
  const digits = (d.digits as number[]) ?? [0, 1, 0, 0], amount = Number(d.amount), level = Number(d.level);
  await new Promise<void>(done => {
    let reels: HTMLElement[] = [], text: HTMLElement | null = null;
    const stopped = [false, false, false, false];
    const top = [0, 1, 2, 3, 5, 8][Math.max(1, Math.min(5, level))];
    const shown = [0, 0, 0, 0];
    const paint = () => {
      reels.forEach((r, i) => {
        const st = r.firstElementChild as HTMLElement, H = r.clientHeight || 36;
        st.style.transform = `translateY(${-shown[i] * H}px)`;
        r.classList.toggle('fast', !stopped[i]);
      });
      if (text) text.innerHTML = stopped[3]
        ? `<span>自動獲勝</span><b class="cs-auto-win">${esc(fmtMoney(amount))}</b>`
        : `<span>莊家${esc(String(d.away ?? ''))}</span><span>拉霸決定彩金</span><small>最高 ${esc(fmtMoney(Number(d.cap)))}</small>`;
    };
    const s = openScene(ctx, 'cs-auto sm-scene', portrait => (portrait ? [272, 384] : [505, 199]), sc => {
      const side = !sc.portrait;
      const g1 = sc.box('sm-group', side ? 8 - 97 : -88, side ? 14 - 39 : -30, 0, 0);
      const g2 = sc.box('sm-group', side ? 8 + 249 + 16 - 124 : -88, side ? 8 - 222 : -30, 0, 0);
      // The remake's message box (style.css .msg: blue, orange border, dashed frame, ribbon title), not the original's board.
      void g1;
      const box = sc.box('msg cs-auto-msg', side ? 20 : 26, side ? 52 : 34, side ? 222 : 220, side ? 128 : 128, '<div class="ribbon">莊家不在！</div><div class="msg-text cs-auto-text"></div>');
      text = box.querySelector<HTMLElement>('.cs-auto-text');
      sc.art('Panel', 67, 0, 220, 320, 'sm-body spin', g2);
      const strip = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(x => `<b>${x}</b>`).join('');
      // Four reels and the fixed last 0 as a fifth, static reel of the same look (amount = the four digits × 10).
      // The original's four reel windows (145…292) hold five narrower reels.
      reels = [146, 175.5, 205, 234.5].map(x => sc.box('sm-reel fast cs-auto-reel', x, 320, 27, 36, `<div class="sm-strip">${strip}</div>`, g2));
      sc.box('sm-reel cs-auto-reel cs-auto-zero', 264, 320, 27, 36, '<div class="sm-strip"><b>0</b></div>', g2);
      sc.art('Panel', 67, 3, 317, 240, 'sm-lever', g2);
      paint();
    });
    audio.sfx(Sfx.slot, true);
    const t0 = performance.now(), scale = ctx.scale();
    const timer = window.setInterval(() => {
      const t = performance.now() - t0;
      for (let i = 0; i < 4; i++) {
        if (stopped[i]) continue;
        if (t > (700 + i * 380) * scale) { stopped[i] = true; shown[i] = digits[i]; audio.ui('click'); }
        else shown[i] = i === 0 ? Math.floor(Math.random() * (top + 1)) : Math.floor(Math.random() * 10);
      }
      paint();
      if (stopped[3]) {
        clearInterval(timer);
        audio.stop(Sfx.slot);
        audio.sfx(amount >= Number(d.cap) / 2 ? Sfx.fireworks : Sfx.points);
        void s.wait(1800).then(() => { s.close(); done(); logAuto(ctx.game, fx.p ?? 0, fx.target ?? 0, amount); });
      }
    }, 60);
  });
};

// ------------------------------------------------------------------ 過路稅 / 籌碼券 (19 §4.4)

fxScreens['finale-square'] = async (ctx, fx) => {
  const d = fx.data ?? {}, amount = Number(d.amount), tax = d.kind === 'tax';
  const el = document.createElement('div');
  el.className = `cs-toast ${tax ? 'tax' : 'coupon'}`;
  el.innerHTML = `<b>${tax ? '過路稅' : '籌碼券'}</b><span>${tax ? '−' : '+'}${esc(fmtMoney(amount))}</span><small>${esc(name(ctx, fx.p ?? 0))}${Number(d.mult) > 1 ? `・盲注 ×${Number(d.mult)}` : ''}</small>`;
  document.body.append(el);
  audio.sfx(tax ? Sfx.rent : Sfx.points);
  await sleep(900 * Math.max(0.5, ctx.scale()));
  el.classList.add('out');
  setTimeout(() => el.remove(), 400);
};

// ------------------------------------------------------------------ 盲注遞增 (19 §5.5)

fxScreens['finale-blinds'] = async (ctx, fx) => {
  const d = fx.data ?? {};
  const caps = (d.caps as number[]) ?? [], mins = (d.mins as number[]) ?? [];
  audio.sfx(Sfx.fireworks);
  await ctx.flash(`加注時間！\n賭注上限翻倍 ×${Number(d.mult)}\n\n贏錢上限 ${fmtMoney(caps[0] ?? 0, false)}–${fmtMoney(caps[4] ?? 0)}\n最低下注 ${fmtMoney(mins[0] ?? 0, false)}–${fmtMoney(mins[4] ?? 0)}\n下次加注：第 ${Number(d.next) + 1} 天`, 2200 * Math.max(0.5, ctx.scale()));
};

// ------------------------------------------------------------------ 門票 (19 §5.0)

fxScreens['casino-fee'] = async (ctx, fx) => {
  const d = fx.data ?? {};
  preload();
  audio.sfx(Sfx.rent);
  await ctx.flash(`${name(ctx, fx.p ?? 0)}進入${String(d.name ?? '')}${String(d.hall ?? '賭場')}\n\n門票 ${fmtMoney(Number(d.fee))}\n（付給莊家${name(ctx, fx.target ?? 0)}）`, (ctx.game.players[fx.p ?? 0]?.human ? 1100 : 750) * Math.max(0.5, ctx.scale()));
};
