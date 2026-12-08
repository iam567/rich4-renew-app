/**
 * 盛世起航, at sea: the computers' judgement (the user 2026-12-06: 「三四種難度你要能區分開才行……出海之後才是真正考驗電腦
 * AI 的判斷力的」). ShengshiSeaRules asks here whenever a computer's ship has something to decide; nothing is done here,
 * only decided — the rules carry it out as for a player.
 *
 * Every level knows what its ship is for: a gate it can pay for, 麻林 once every sea is open, the five kinds of goods and
 * 長崎關 home once its 聲望 is enough, a letter's port, the boxes a 行會 asked for. The levels differ in how well the
 * rest is done — SS_SAILORS, 簡單 / 中級 / 困難 / 地獄:
 *  - `wander`: of a hundred course choices, how many are taken at random;
 *  - `plan`: the voyage planned — ports entered only for a reason, the course by what each port in reach is worth;
 *  - `sight`: how much of the world's prices its trading looks at (the user 2026-12-06: 「越往高等級的越知道怎麼觀察全球
 *    的物價，然後根據物價去進行買賣」): 0 none — it buys what a port makes itself and sells at a tenth over cost; 1 the
 *    lists of the sea it is in — bought when a port there pays a quarter more, sold there at about the best of them;
 *    2 every list known on the whole chart, by the way there — sold where a box fetches most, the hold filled with what
 *    earns most; 3 the same and one leg further — a port is also worth what its own goods will earn after;
 *  - `spend`: the share of its cash one port call may put into goods; `save`: the price of a pass it can pay is not spent;
 *  - `supplies`: 補給 kept aboard (each takes a box's room);
 *  - `dice`: 0 any number of dice at random, 1 all its sail gives (after 聲望: as 2), 2 the number whose landing is worth most (a 學院 with
 *    發現物 aboard, a 行會 with a quest done, a village not yet anyone's, a yard it can pay) — and the lane with more of them;
 *  - `choice`: of a hundred 遭遇, how many are answered at random (the rest: the option worth most by its 幸運值);
 *  - `quest`: the 行會's quest it can finish and that pays most (else a letter or boxes at random);
 *  - `yard`: an upgrade is bought with this many times its price in cash; `parts`: the parts of the ship it upgrades
 *    at all, in its order (the user 2026-12-06: 簡單 only the 貨倉, 中級 and 困難 never the 媽祖像, 地獄 everything);
 *  - `balance`: money against 聲望 (the user 2026-12-06: 「等級越高的電腦需要保持賺錢和賺聲望的平衡，而不是總想著賺錢」) —
 *    0 never weighed: it trades, and 聲望 comes as it comes; 1 by its next check: the money for it in hand and only 聲望
 *    short, the ship goes after 聲望 (more 補給 for the villages, every village feasted, its 發現物 kept for a 學院, a
 *    glance at the villages on a lane when choosing its course — SS_SEEK_LANE) until both are there; 2 all of it: lanes
 *    and dice chosen for villages, 學院 and 行會, the nearest 學院 made for with 發現物 aboard, and past the next check too
 *    (the money for every pass left in hand: 聲望 for 長崎關 is all that is still to earn).
 * A shut gate's pass is offered on passing it too (the user 2026-12-06), so no level counts its dice there.
 *
 * Fair: what a captain could know — the chart's lanes, the price lists of ports someone has entered, its own ship; no
 * price of a port nobody has entered, nothing of what the dice or an event will bring.
 */
import type { Game } from './game';
import type { Player } from './types';
import type { ShengshiSeaRules, Ship, SsQuest } from './shengshi';
import { SS_FAR_PORT, SS_GATES, SS_GOODS, SS_HOME, SS_HOME_KINDS, SS_HOME_REP, SS_HOME_WEALTH, SS_PASSES, SS_PORTS, SS_QUEST_STARS, SS_REP_CASH, ssRepCashCap, SS_SUPPLY_PRICE, type SsUpgrade, SS_MALL_FEE, SS_RESORT_FEE, SS_VILLAGE_BUILD, SS_VILLAGE_SEIZE, SS_VILLAGE_TOP_REP, type SsVillageKind } from './shengshi-data';
import { SS_DISCOVERIES, SS_FEAST_COST, SS_GRADES, SS_REPORT } from './shengshi-finds';

export interface SsSailor { wander: number; plan: boolean; sight: 0 | 1 | 2 | 3; spend: number; save: boolean; supplies: number; dice: 0 | 1 | 2; choice: number; quest: boolean; yard: number; parts: SsUpgrade[]; balance: 0 | 1 | 2 }
export const SS_SAILORS: SsSailor[] = [
  { wander: 45, plan: false, sight: 0, spend: 0.35, save: false, supplies: 5, dice: 0, choice: 100, quest: false, yard: 3, parts: ['hold'], balance: 0 },                  // 簡單
  { wander: 10, plan: false, sight: 1, spend: 0.7, save: true, supplies: 5, dice: 1, choice: 50, quest: true, yard: 3, parts: ['hold', 'sail'], balance: 0 },             // 中級
  { wander: 0, plan: true, sight: 2, spend: 0.9, save: true, supplies: 3, dice: 1, choice: 10, quest: true, yard: 2, parts: ['sail', 'hold'], balance: 1 },               // 困難
  { wander: 0, plan: true, sight: 3, spend: 1, save: true, supplies: 3, dice: 2, choice: 0, quest: true, yard: 1.5, parts: ['sail', 'hold', 'mazu'], balance: 2 },        // 地獄
];
/**
 * What a point of 聲望 is worth to a captain, in money (SsSailor.balance): [聲望 alone holds the ship up — the money for
 * its next check is there; both are short; 聲望 enough for now, more needed later]. From SS_SEEK on the ship goes after
 * 聲望 (SeaCaptain.seeking) rather than after money.
 */
export const SS_REP_WORTH = [12000, 4000, 2000] as const;
export const SS_SEEK = 8000;
/** …and how much of a lane's villages, 學院 and 行會 a captain of balance 1 sees when choosing its course after 聲望 (balance 2: all of it, always). */
export const SS_SEEK_LANE = 0.15;
/** 補給 a ship after 聲望 keeps for the villages: this share of its hold, at most so many. */
export const SS_SEEK_SUPPLIES = [0.4, 8] as const;

/**
 * Cash every captain keeps in hand — a quarter of what the ship is worth, between these two (a village's box, an
 * event's fee: with no cash the ship is bankrupt, goods aboard or not).
 */
export const SS_AI_CASH = [20000, 80000] as const;
/** What ending a roll right on its 目的港 is worth to a captain choosing its dice (against what the squares before it bring or cost). */
export const SS_AI_PORT = 20000;

type Way = { to: number; path: number[] };
type Reach = Map<number, { d: number; hop: number }>;
const GOOD = Object.fromEntries(SS_GOODS.map(x => [x.name, x]));
const PASSES = ['西洋', '西域', '東非'] as const;

/** Probability of each total of `n` dice, index = total. */
function diceDist(n: number): number[] {
  let d = [1];
  for (let k = 0; k < n; k++) {
    const next = new Array(d.length + 6).fill(0);
    d.forEach((pr, s) => { if (pr) for (let f = 1; f <= 6; f++) next[s + f] += pr / 6; });
    d = next;
  }
  return d;
}
const DIST = [diceDist(0), diceDist(1), diceDist(2), diceDist(3)];
/** 全速前進: three dice × 1–1.5, rounded up. */
const FULL = (() => {
  const out = new Array(28).fill(0);
  for (let s = 3; s <= 18; s++) for (let m = 0; m <= 1000; m++) out[Math.ceil(s * (1 + m / 2000))] += DIST[3][s] / 1001;
  return out as number[];
})();

export class SeaCaptain {
  constructor(private readonly g: Game, private readonly r: ShengshiSeaRules) {}

  dial(p: Player): SsSailor { return SS_SAILORS[this.g.aiLevel(p)] ?? SS_SAILORS[0]; }
  private code(n: number): string { return this.r.code.get(n) ?? ''; }
  private nodes(pred: (c: string) => boolean): number[] { return [...this.r.code].filter(([, c]) => pred(c)).map(([n]) => n); }

  // ---------------------------------------------------------------- what the ship still has to do

  /** The next sea nobody has opened yet. */
  nextShut(): typeof PASSES[number] | undefined { return PASSES.find(x => !this.r.s.open.includes(x)); }
  canPay(p: Player, reg: typeof PASSES[number]): boolean {
    const pass = SS_PASSES[reg];
    // (with something left in hand: a ship with no cash is one village's box from bankruptcy)
    return p.cash + p.bank >= pass.price + SS_AI_CASH[0] && this.r.repFor(p, pass.rep) >= pass.rep;
  }
  /**
   * Going for the next pass: its 聲望 would do (the cash's share counted as if the price were in hand) and its cash with
   * the cargo at cost would pay — so nothing more is bought, the cargo is sold where it at least pays for itself, and
   * the gate is made for (the first through a gate earns 100 聲望: the next two passes and half of 長崎關's).
   */
  bids(p: Player): typeof PASSES[number] | undefined {
    const shut = this.nextShut();
    if (!shut || !this.dial(p).save) return undefined;
    const pass = SS_PASSES[shut], ship = this.r.ship(p);
    const rep = ship.rep + Math.min(Math.floor(pass.price / SS_REP_CASH), ssRepCashCap(pass.rep));
    const cargo = Object.values(ship.paid).reduce((a, b) => a + b, 0);
    return rep >= pass.rep && p.cash + p.bank + cargo >= pass.price + SS_AI_CASH[0] ? shut : undefined;
  }
  /** What the ship is short of for its next check (a pass, or 長崎關 once every sea is open), its cargo counted as sold at cost. */
  private lacks(p: Player): { rep: number; money: number } {
    const shut = this.nextShut(), ship = this.r.ship(p);
    const level = shut ? SS_PASSES[shut].rep : SS_HOME_REP, price = shut ? SS_PASSES[shut].price + SS_AI_CASH[0] : SS_HOME_WEALTH;   // (長崎關: its 總資產)
    const worth = p.cash + p.bank + Object.values(ship.paid).reduce((a, b) => a + b, 0);
    const share = Math.min(Math.floor(Math.max(0, worth) / SS_REP_CASH), ssRepCashCap(level));
    return { rep: Math.max(0, level - ship.rep - share), money: Math.max(0, price - worth) };
  }
  /** 聲望 a point is worth to this ship now, in money (SS_REP_WORTH, by its `balance`). */
  repWorth(p: Player): number {
    const d = this.dial(p), ship = this.r.ship(p), earned = SS_HOME_REP - ssRepCashCap(SS_HOME_REP);
    if (!d.balance) {
      const shut = this.nextShut(), level = shut ? SS_PASSES[shut].rep : SS_HOME_REP;
      if (this.r.repFor(p, level) < level) return SS_REP_WORTH[1];
      return ship.rep < earned ? 1500 : 0;
    }
    const l = this.lacks(p);
    if (l.rep > 0) return l.money > 0 ? SS_REP_WORTH[1] : SS_REP_WORTH[0];
    if (ship.rep >= earned) return 0;
    if (d.balance > 1) {
      // the money for every pass still to buy in hand already: 聲望 for 長崎關 is all that is left to earn
      const left = PASSES.filter(x => !this.r.s.open.includes(x)).reduce((a, x) => a + SS_PASSES[x].price, 0) + SS_AI_CASH[1];
      if (p.cash + p.bank + Object.values(ship.paid).reduce((a, b) => a + b, 0) >= left * 1.5) return SS_REP_WORTH[0];
    }
    return SS_REP_WORTH[2];
  }
  /** The ship is after 聲望 now rather than after money. */
  seeking(p: Player): boolean { return this.dial(p).balance > 0 && this.repWorth(p) >= SS_SEEK; }
  private kinds(ship: Ship): number { return Object.values(ship.cargo).filter(n => n > 0).length; }
  /** Every sea open and 麻林 seen: the ship is on its way home (five kinds of goods kept, the cash its 聲望 counts on kept). */
  homeward(p: Player): boolean { return !this.nextShut() && this.r.ship(p).ports.includes(SS_FAR_PORT); }
  /**
   * Nothing left to do but get home: every sea open, 麻林 seen, 聲望 enough — the first home wins, so the cargo is only
   * the five kinds 長崎關 asks for: all else is sold whatever it fetches, and nothing is bought but a kind still missing.
   */
  racing(p: Player): boolean {
    if (!this.homeward(p) || this.r.repFor(p, SS_HOME_REP) < SS_HOME_REP) return false;
    // …and the wealth it asks for, with what the points still short cost there: a ship short of it goes on trading
    return this.g.wealth(p) - SS_REP_CASH * Math.max(0, SS_HOME_REP - this.r.ship(p).rep) >= SS_HOME_WEALTH;
  }
  /** Boxes of a good that are not for sale: a 行會's order, and one of each kind for 長崎關. */
  private kept(p: Player, good: string): number {
    const ship = this.r.ship(p);
    return Math.min(ship.cargo[good] ?? 0, this.r.questBoxes(ship, good) + (this.homeward(p) ? 1 : 0));
  }
  /** Cash not to be put into goods or the ship: what is kept in hand (SS_AI_CASH), a pass it is going for, what its 聲望 counts on at 長崎關. */
  private holdBack(p: Player): number { return Math.max(this.inHand(p), this.kept4(p)); }
  private inHand(p: Player): number {
    const worth = p.cash + Object.values(this.r.ship(p).paid).reduce((a, b) => a + b, 0);
    // (a poor ship never more than half of what it has: with all of it held back it could not trade its way up again)
    return Math.min(Math.round(worth / 2), Math.max(SS_AI_CASH[0], Math.min(SS_AI_CASH[1], Math.round(worth / 4))));
  }
  private kept4(p: Player): number {
    const shut = this.nextShut(), ship = this.r.ship(p);
    if (shut) return this.bids(p) ? SS_PASSES[shut].price + SS_AI_CASH[0] : 0;
    if (!this.homeward(p)) return 0;
    return SS_REP_CASH * Math.max(0, Math.min(ssRepCashCap(SS_HOME_REP), SS_HOME_REP - ship.rep));
  }

  // ---------------------------------------------------------------- the chart

  /** The lanes on from station `x` for this ship: none through a gate still shut, never 南京 → 長崎關. */
  private ways(p: Player, x: number): Way[] {
    const c = this.code(x);
    if (SS_GATES[c] && !this.r.gateOpen(x, p)) return [];
    return this.r.routes(x).filter(w => !(c === SS_HOME && this.code(w.to) === 'G5'));
  }
  /** The squares to every station in reach by way of `starts`, and which of them is the first leg. */
  reach(p: Player, starts: Way[]): Reach {
    const out: Reach = new Map();
    const open = starts.map((s, hop) => ({ n: s.to, d: s.path.length, hop }));
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i].d < open[k].d) k = i;
      const [x] = open.splice(k, 1);
      if (out.has(x.n)) continue;
      out.set(x.n, { d: x.d, hop: x.hop });
      for (const w of this.ways(p, x.n)) if (!out.has(w.to)) open.push({ n: w.to, d: x.d + w.path.length, hop: x.hop });
    }
    return out;
  }
  /** …from where the ship is: along its lane first, or any way out of the station it lies at. */
  private around(p: Player): Reach {
    const ship = this.r.ship(p);
    return this.reach(p, ship.path.length ? [{ to: ship.path[ship.path.length - 1], path: ship.path }] : this.r.choices(p, p.node, 0));
  }

  /** A station the ship has to make for now. */
  private must(p: Player, reach: Reach): { to: number; why: 'home' | 'gate' | 'far' | 'kinds' | 'letter' | 'boxes' | 'report' } | undefined {
    const r = this.r, ship = r.ship(p), shut = this.nextShut(), d = this.dial(p);
    const nearest = (pred: (c: string) => boolean) => this.nodes(pred).filter(n => reach.has(n)).sort((a, b) => reach.get(a)!.d - reach.get(b)!.d)[0];
    if (r.homeCheck(p).ok) { const n = nearest(c => c === (this.code(p.node) === 'G5' ? SS_HOME : 'G5')); if (n) return { to: n, why: 'home' }; }
    if (shut && this.canPay(p, shut)) { const n = nearest(c => SS_GATES[c]?.opens === shut); if (n) return { to: n, why: 'gate' }; }
    if (!shut && !ship.ports.includes(SS_FAR_PORT)) { const n = nearest(c => c === SS_FAR_PORT); if (n) return { to: n, why: 'far' }; }
    if (this.racing(p) && this.kinds(ship) < SS_HOME_KINDS) {
      // a port known to sell a kind not aboard yet, else one whose list nobody has seen, else any other
      const here = this.code(p.node), other = (c: string) => !!SS_PORTS[c] && c !== SS_HOME && c !== here;
      const n = nearest(c => other(c) && r.s.known.includes(c) && r.forSale(c).some(x => !ship.cargo[x] && r.stockLeft(c, x) > 0))
        ?? nearest(c => other(c) && !r.s.known.includes(c)) ?? nearest(other);
      if (n) return { to: n, why: 'kinds' };
    }
    const q = ship.quests[0];
    if (q?.kind === 'letter' && !q.done) { const n = nearest(c => c === q.port); if (n) return { to: n, why: 'letter' }; }
    // 運貨 with its boxes aboard: to its port, as a letter (short of them: after the boxes first, below)
    if (q?.kind === 'haul' && !q.done && (ship.cargo[q.good!] ?? 0) >= q.n!) { const n = nearest(c => c === q.port); if (n) return { to: n, why: 'letter' }; }
    // after 聲望 with 發現物 aboard that would cover what is short (or three of them): the nearest lane with a 學院 on it —
    // its near end, or its far end from the near one (the dice then try to stop on it)
    if (ship.finds.length && d.balance > 1 && this.seeking(p)) {
      const gain = ship.finds.reduce((a, id) => a + SS_REPORT.academy[SS_DISCOVERIES[id].grade][0], 0);
      if (ship.finds.length >= 3 || gain >= this.lacks(p).rep) {
        let to = -1, top = Infinity;
        for (const [a, b] of this.academyLanes()) {
          const t = a === p.node && !ship.path.length ? b : a, dist = reach.get(t)?.d;
          if (dist !== undefined && dist < top) { top = dist; to = t; }
        }
        if (to >= 0) return { to, why: 'report' };
      }
    }
    if ((q?.kind === 'cargo' || (q?.kind === 'haul' && !q.done)) && (ship.cargo[q.good!] ?? 0) < q.n! && r.free(ship) >= q.n! - (ship.cargo[q.good!] ?? 0)) {
      const n = nearest(c => r.s.known.includes(c) && c !== this.code(p.node) && r.forSale(c).includes(q.good!) && r.stockLeft(c, q.good!) >= q.n!);
      if (n) return { to: n, why: 'boxes' };
    }
    return undefined;
  }

  /** Every lane with a 學院 on it, as [the station it starts from, the station it runs to] (both ways). */
  private lanes?: [number, number][];
  private academyLanes(): [number, number][] {
    if (!this.lanes) {
      this.lanes = [];
      for (const [n] of this.r.code) for (const w of this.r.routes(n)) if (w.path.some(x => this.g.board.specials?.[x] === 'academy')) this.lanes.push([n, w.to]);
    }
    return this.lanes;
  }

  // ---------------------------------------------------------------- buying and selling

  /** Ports in reach nobody has entered yet (their prices unknown). */
  private unseen(reach: Reach): number { return [...reach.keys()].filter(n => SS_PORTS[this.code(n)] && !this.r.s.known.includes(this.code(n))).length; }

  /** What a box of `good` should fetch somewhere else: the best known port in reach (a little off for the way), or — with ports still unseen — the middle of what ports pay. */
  private fetch(p: Player, good: string, here: string, reach: Reach, knownOnly = false): number {
    let best = 0;
    for (const [n, { d }] of reach) {
      const c = this.code(n);
      if (c !== here && SS_PORTS[c] && this.r.s.known.includes(c)) best = Math.max(best, this.r.sellPrice(c, good, p) * (1 - Math.min(0.3, d / 250)));
    }
    return knownOnly ? best : Math.max(best, this.unseen(reach) > 2 ? GOOD[good].price * 1.45 : 0);
  }

  /** The best price a known port (not `here`) pays for `good` — of the sea `here` lies in (sight 1): 0 with sight 0. */
  private bestKnown(p: Player, good: string, here: string): number {
    if (!this.dial(p).sight) return 0;
    let best = 0;
    for (const k of this.r.s.known) if (k !== here && SS_PORTS[k].region === SS_PORTS[here].region) best = Math.max(best, this.r.sellPrice(k, good, p));
    return best;
  }

  /** What to sell at port `c`: [good, boxes]. */
  sells(p: Player, c: string): [string, number][] {
    const r = this.r, ship = r.ship(p), d = this.dial(p), out: [string, number][] = [];
    const reach = d.sight >= 2 ? this.reach(p, r.choices(p, p.node, 0)) : undefined, bid = !!this.bids(p) && !this.canPay(p, this.nextShut()!);
    const racing = this.racing(p);
    for (const x of Object.keys(ship.cargo)) {
      const n = ship.cargo[x] - this.kept(p, x), pr = r.sellPrice(c, x, p), avg = (ship.paid[x] ?? 0) / ship.cargo[x];
      if (n <= 0 || !pr) continue;
      if (racing) out.push([x, n]);
      else if (reach) {
        // sold where it fetches about the most a known port in reach pays (with lists still unseen: a fair price at
        // least); under what it cost only when nowhere is left that pays better
        const best = this.fetch(p, x, c, reach, true), unseen = this.unseen(reach) > 2;
        if (bid ? pr >= avg : pr >= avg * 1.03 ? pr >= Math.max(best * 0.9, unseen ? GOOD[x].price * 1.2 : 0) : pr >= best && !unseen) out.push([x, n]);
      } else if (bid ? pr >= avg : d.sight ? pr >= avg * 1.1 || pr >= this.bestKnown(p, x, c) * 0.95 : pr >= avg * 1.1 || (r.free(ship) === 0 && pr >= avg)) out.push([x, n]);
    }
    return out;
  }

  /** The hold filled at port `c` for the most it should earn: [good, boxes][] and that gain. */
  private shopping(p: Player, c: string, room: number, budget: number, reach: Reach): { buys: [string, number][]; gain: number } {
    const r = this.r;
    const opts = r.forSale(c).map(x => { const price = r.buyPrice(c, x, p); return { x, price, gain: this.fetch(p, x, c, reach) - price, left: r.stockLeft(c, x) }; })
      .filter(o => o.gain >= o.price * 0.12 && o.left > 0);
    const fill = (order: typeof opts) => {
      let space = room, money = budget, gain = 0;
      const buys: [string, number][] = [];
      for (const o of order) {
        const n = Math.min(space, o.left, Math.floor(money / o.price));
        if (n <= 0) continue;
        buys.push([o.x, n]); space -= n; money -= n * o.price; gain += n * o.gain;
      }
      return { buys, gain };
    };
    // the hold is the limit (most a box), or the money is (most a coin): whichever fills it better
    const a = fill([...opts].sort((u, v) => v.gain - u.gain)), b = fill([...opts].sort((u, v) => v.gain / v.price - u.gain / u.price));
    return b.gain > a.gain ? b : a;
  }

  /** What to buy at port `c` (after its selling): [good, boxes]. */
  buys(p: Player, c: string): [string, number][] {
    const r = this.r, g = this.g, ship = r.ship(p), d = this.dial(p), out: [string, number][] = [];
    let cash = p.cash, room = Math.max(0, r.free(ship) - Math.max(0, this.supplies(p) - ship.supplies));
    const take = (x: string, want: number) => {
      const price = r.buyPrice(c, x, p), n = Math.max(0, Math.min(want, room, r.stockLeft(c, x), Math.floor(cash / price)));
      if (n > 0) { out.push([x, n]); cash -= n * price; room -= n; }
    };
    // the boxes a 行會 asked for; one each of five kinds for 長崎關
    const q = ship.quests[0];
    if ((q?.kind === 'cargo' || (q?.kind === 'haul' && !q.done)) && r.forSale(c).includes(q.good!)) take(q.good!, q.n! - (ship.cargo[q.good!] ?? 0));
    if (this.homeward(p)) {
      let kinds = this.kinds(ship) + out.filter(([x]) => !ship.cargo[x]).length;
      for (const x of r.forSale(c).filter(x => !ship.cargo[x] && !out.some(o => o[0] === x)).sort((a, b) => r.buyPrice(c, a, p) - r.buyPrice(c, b, p))) {
        if (kinds >= SS_HOME_KINDS) break;
        const before = out.length;
        take(x, 1);
        if (out.length > before) kinds++;
      }
    }
    const budget = Math.min(cash, p.cash * d.spend) - this.holdBack(p);
    if (budget <= 0 || room <= 0 || this.racing(p)) return out;
    if (d.sight >= 2) {
      for (const [x, n] of this.shopping(p, c, room, budget, this.reach(p, r.choices(p, p.node, 0))).buys) {
        const k = out.find(o => o[0] === x);
        if (k) k[1] += n; else out.push([x, n]);
      }
      return out;
    }
    let money = budget;
    const add = (x: string, n: number) => { const k = out.find(o => o[0] === x); if (k) k[1] += n; else out.push([x, n]); money -= n * r.buyPrice(c, x, p); room -= n; };
    const fits = (x: string) => Math.min(room, Math.floor(money / r.buyPrice(c, x, p)), r.stockLeft(c, x) - (out.find(o => o[0] === x)?.[1] ?? 0));
    if (!d.sight) {
      // no list looked at: what the port makes itself (its cheap goods), a few boxes of each as they come
      for (const x of r.forSale(c).filter(x => r.buyPrice(c, x, p) <= GOOD[x].price * 1.05).sort(() => g.rng.below(3) - 1)) {
        const n = Math.min(fits(x), 2 + g.rng.below(4));
        if (n > 0) add(x, n);
      }
      return out;
    }
    // the lists of this sea: what a port here pays a quarter more for; with few lists known, a guess now and then
    const options = r.forSale(c).map(x => ({ x, ratio: this.bestKnown(p, x, c) / r.buyPrice(c, x, p) })).sort((a, b) => b.ratio - a.ratio);
    for (const { x, ratio } of options) {
      const known = r.s.known.filter(k => SS_PORTS[k].region === SS_PORTS[c].region).length;
      const speculate = known < 4 && g.rng.below(2) === 0;
      if (ratio < 1.25 && !speculate) continue;
      const n = fits(x);
      if (n > 0) add(x, n);
    }
    return out;
  }

  /** 補給 to have aboard when leaving a port or the 補給島. */
  supplies(p: Player): number {
    const d = this.dial(p), more = this.villageNeeds(p);   // (what its villages' next level costs comes on top: built first)
    if (this.seeking(p)) return more + Math.max(d.supplies, Math.min(SS_SEEK_SUPPLIES[1], Math.floor(this.r.ship(p).hold * SS_SEEK_SUPPLIES[0])));
    return more + (d.plan && this.repWorth(p) >= SS_REP_WORTH[1] ? Math.max(d.supplies, 5) : d.supplies);
  }

  // ---------------------------------------------------------------- the course

  /** What port `c` is worth sailing to: what the cargo earns there, what its goods would earn after, a list not seen yet. */
  private portWorth(p: Player, c: string, reach: Reach): number {
    const r = this.r, ship = r.ship(p), known = r.s.known.includes(c);
    let v = 0;
    for (const x of Object.keys(ship.cargo)) {
      const n = ship.cargo[x] - this.kept(p, x), avg = (ship.paid[x] ?? 0) / ship.cargo[x];
      if (n <= 0) continue;
      v += known ? Math.max(0, r.sellPrice(c, x, p) - avg) * n : Math.max(0, GOOD[x].price * 1.45 - avg) * n * 0.6;
    }
    if (!known) v += 15000;
    else if (this.dial(p).sight >= 3) v += this.shopping(p, c, ship.hold - this.supplies(p), Math.max(0, p.cash - this.holdBack(p)), reach).gain * 0.4;
    if (this.homeward(p) && SS_PORTS[c].region === '回程') v = v * 1.5 + 5000;
    return v;
  }

  /**
   * The port this ship makes for — its 目的港, named before every roll (the user 2026-12-08: 「港口不要路過就提示了，而是必須
   * 踩上才會登港」: a port is entered only by stopping on its square, so a captain names one and sails to and fro
   * round it until the dice end there). What `must` asks comes first; else the port named before, while there is a
   * way; else a new one — a planner's by what it brings and how far it is, the others' the nearest they would have
   * gone into (`enter`), a wanderer's any of the nearest. Undefined: none (a gate, 南京, a 學院's lane: `course`).
   */
  aim(p: Player): string | undefined {
    const g = this.g, r = this.r, ship = r.ship(p), d = this.dial(p), here = this.code(p.node);
    const reach = this.reach(p, r.choices(p, p.node, 0)), m = this.must(p, reach);
    if (m) { const c = this.code(m.to); return m.why !== 'report' && SS_PORTS[c] && c !== SS_HOME ? c : undefined; }
    if (ship.nav && ship.nav !== here && r.navWay(p, p.node, ship.nav)) return ship.nav;
    const ports = [...reach].filter(([n]) => SS_PORTS[this.code(n)] && this.code(n) !== here && this.code(n) !== SS_HOME).sort((a, b) => a[1].d - b[1].d).map(([n, v]) => ({ c: this.code(n), d: v.d }));
    if (!ports.length) return undefined;
    if (d.wander && g.rng.below(100) < d.wander) return ports[g.rng.below(Math.min(4, ports.length))].c;
    if (d.plan) {
      let best = '', top = 0;
      for (const x of ports) { const v = this.portWorth(p, x.c, reach) / (x.d + 12); if (v > top) { top = v; best = x.c; } }
      if (best) return best;
    } else for (const x of ports.slice(0, 6)) if (this.enter(p, x.c)) return x.c;
    return ports[0].c;
  }

  /** The way on from a station. */
  course(p: Player, opts: Way[]): Way {
    const g = this.g, d = this.dial(p);
    if (opts.length < 2) return opts[0];
    if (d.wander && g.rng.below(100) < d.wander) return opts[g.rng.below(opts.length)];
    const reach = this.reach(p, opts), m = this.must(p, reach);
    if (m) return opts[reach.get(m.to)!.hop];
    if (d.plan) {
      let best = -1, top = 0;
      for (const [n, { d: dist, hop }] of reach) {
        const c = this.code(n);
        if (!SS_PORTS[c] || c === this.code(p.node)) continue;
        const lane = d.dice === 2 ? this.laneWorth(p, opts[hop].path) : this.seeking(p) ? this.laneWorth(p, opts[hop].path) * SS_SEEK_LANE : 0;
        const v = (this.portWorth(p, c, reach) + lane) / (dist + 12);
        if (v > top) { top = v; best = hop; }
      }
      if (best >= 0) return opts[best];
    }
    return this.drift(p, opts);
  }

  /** The simple rules' course: a port not seen yet, one that pays for the cargo, an open gate — and some chance. */
  private drift(p: Player, opts: Way[]): Way {
    const g = this.g, r = this.r, ship = r.ship(p);
    const score = (o: Way) => {
      const c = this.code(o.to);
      if (SS_GATES[c] && !r.gateOpen(o.to, p)) return -40;
      let s = g.rng.below(10);
      if (SS_PORTS[c] && !r.s.known.includes(c)) s += 12;
      if (SS_PORTS[c]) for (const x of Object.keys(ship.cargo)) if (r.s.known.includes(c) && r.sellPrice(c, x, p) > (ship.paid[x] ?? 0) / ship.cargo[x] * 1.15) s += 8;
      if (SS_GATES[c]) s += 6;
      return s - o.path.length / 6;
    };
    const scored = opts.map(o => ({ o, s: score(o) }));
    return scored.reduce((a, b) => (b.s > a.s ? b : a)).o;
  }

  /** Is port `c` worth going into (for `aim`; until 2026-12-08 asked when passing it)? */
  enter(p: Player, c: string): boolean {
    const r = this.r, g = this.g, ship = r.ship(p), q = ship.quests[0], d = this.dial(p), known = r.s.known.includes(c);
    if (r.homeCheck(p).ok) return false;
    if (c === SS_FAR_PORT && !ship.ports.includes(c)) return true;
    if (q?.kind === 'letter' && !q.done && q.port === c) return true;
    if (q?.kind === 'haul' && !q.done && q.port === c && (ship.cargo[q.good!] ?? 0) >= q.n!) return true;
    if ((q?.kind === 'cargo' || (q?.kind === 'haul' && !q.done)) && (ship.cargo[q.good!] ?? 0) < q.n! && known && r.forSale(c).includes(q.good!)) return true;
    if (this.homeward(p) && this.kinds(ship) < SS_HOME_KINDS) return true;
    if (!known) return true;
    if (!d.plan) {
      for (const x of Object.keys(ship.cargo)) if (r.sellPrice(c, x, p) > (ship.paid[x] ?? 0) / ship.cargo[x] * 1.15) return true;
      if (!Object.keys(ship.cargo).length) return r.forSale(c).some(x => this.bestKnown(p, x, c) > r.buyPrice(c, x, p) * 1.25) || g.rng.below(3) === 0;
      return g.rng.below(4) === 0;
    }
    let gain = 0, freed = 0;
    for (const [x, n] of this.sells(p, c)) { gain += (r.sellPrice(c, x, p) - (ship.paid[x] ?? 0) / ship.cargo[x]) * n; freed += n; }
    if (gain >= 4000) return true;
    const room = r.free(ship) + freed - Math.max(0, this.supplies(p) - ship.supplies);
    if (room >= 3 && this.shopping(p, c, room, Math.max(0, p.cash * d.spend - this.holdBack(p)), this.reach(p, r.choices(p, p.node, 0))).gain >= 6000) return true;
    return ship.supplies === 0 && r.free(ship) > 0;
  }

  // ---------------------------------------------------------------- the dice

  /** What stopping on square `n` is worth to this ship, in money. */
  private stopWorth(p: Player, n: number): number {
    const r = this.r, g = this.g, ship = r.ship(p), rv = this.repWorth(p);
    const key = g.board.seaKeys?.[n] ?? '', sp = g.board.specials?.[n];
    if (key.startsWith('V')) {
      const id = Number(key.slice(1)), v = r.s.villages[id], d = SS_DISCOVERIES[id];
      if (!d) return 0;
      if (v?.owner !== undefined) {
        // a 船商渡口 whose boat goes to the port it is making for: as good as ending the roll on that port, less the fare
        if (v.kind === 'coach' && v.owner === p.id && this.ride(p, r.coachPorts(id, n), true)) return SS_AI_PORT;
        // his own village with the 補給 to build a level more: built only stopped on it (the user 2026-12-08: 「停在村莊才算」)
        if (v.owner === p.id) { const lv = v.kind ? v.lv ?? 1 : 0; return lv < 3 && ship.supplies >= SS_VILLAGE_BUILD[lv] ? 4000 + (lv === 2 ? rv * SS_VILLAGE_TOP_REP : 0) : 0; }
        const lv = v.lv ?? 1;
        // the 補給 to take it aboard: its own from then on, and the 聲望 its 村長 has from it
        if (ship.supplies >= SS_VILLAGE_SEIZE[v.kind ? lv : 0]) return 4000 + rv * r.villageRep(id);
        // somebody's 船商渡口: its boat must be taken (rideMust) — as good as ending the roll on its 目的港 when it goes there, a detour otherwise; less the fare
        if (v.kind === 'coach') {
          const o = this.rideMust(p, r.coachPorts(id, n).filter(x => x.fee <= p.cash || p.cards.includes(20) || p.cards.includes(19)));
          return o ? (o.code === ship.nav ? SS_AI_PORT : -1500) - o.fee : 0;
        }
        // somebody's 度假村 (2.5 days on average, and the turns lost), 購物中心 (3.5 times, a box back)
        return v.kind === 'resort' ? -SS_RESORT_FEE[lv - 1] * 2.5 - 4000 : v.kind === 'mall' ? -SS_MALL_FEE[lv - 1] * 3.5 + 1500 : -1500;
      }
      const cost = SS_FEAST_COST[d.grade];
      if (r.findsFull(p) || ship.supplies < cost) return 0;
      const [rep, cash] = SS_REPORT.academy[d.grade];
      return r.feastOdds(id, (v?.n ?? 0) + 1) / 100 * (rep * rv + cash + 8000) - cost * SS_SUPPLY_PRICE;
    }
    if (sp === 'academy') return ship.finds.reduce((a, id) => { const [rep, cash] = SS_REPORT.academy[SS_DISCOVERIES[id].grade]; return a + rep * rv + cash; }, 0);
    if (sp === 'quest') {
      const q = ship.quests[0];
      if (!q) return 4000 + 5 * rv;
      const done = r.questReady(p) || (q.kind === 'find' && ship.finds.some(x => r.questFits(q, x)));
      return done ? q.reward + SS_QUEST_STARS[q.star - 1].rep * Math.max(rv, 500) : 0;
    }
    if (sp === 'yard') { const k = this.upgrade(p); return k ? r.nextUpgrade(p, k)!.price * 0.4 : 0; }
    if (sp === 'encounter') return (r.luck(p) - 55) * 150;
    return 0;
  }

  /** What a lane's squares are worth to a ship sailing it (it stops on about one in a roll's length). */
  private laneWorth(p: Player, path: number[]): number {
    let v = 0;
    for (let i = 0; i < path.length - 1; i++) v += Math.max(0, this.stopWorth(p, path[i]));
    return v / (3.5 * this.r.maxDice(p));
  }

  /** How many dice this roll (its course set): sets p.dice and the ship's 全速前進. */
  dice(p: Player): void {
    const r = this.r, g = this.g, ship = r.ship(p), d = this.dial(p), n = r.maxDice(p), L = ship.path.length;
    const dest = ship.path[L - 1], c = this.code(dest), canFull = ship.sail >= 3;
    // (a gate still shut and not to be had turns the ship back: the squares past it are sailed back)
    const gate = SS_GATES[c] && !r.gateOpen(dest, p) ? PASSES.find(x => x === SS_GATES[c].opens) ?? 'home' : undefined;
    const shut = !!gate && (gate === 'home' || !this.canPay(p, gate));
    ship.full = false;
    // its 目的港 at the end of this lane and within the dice's reach: the number of dice likeliest to end right on it
    // (a port is entered only by stopping on its square) — every level counts that far
    // — and what the squares before it would bring or cost (somebody's 度假村: a ship sailing to and fro meets them often)
    if (ship.nav && c === ship.nav && L <= 6 * n && !r.questPort(p, c)) {   // (a quest's port is entered in passing)
      let best = 1, top = -Infinity;
      for (let k = 1; k <= n; k++) {
        let v = (DIST[k][L] ?? 0) * SS_AI_PORT;
        for (let t = 1; t < L && t < DIST[k].length; t++) if (DIST[k][t]) v += DIST[k][t] * this.stopWorth(p, ship.path[t - 1]);
        if (v > top) { top = v; best = k; }
      }
      p.dice = best;
      return;
    }
    if (d.dice === 0) { p.dice = 1 + g.rng.below(n); return; }
    if (d.dice === 1 || !L) {
      // all its dice — unless somebody's 度假村 or 購物中心 lies in their reach: then the number least likely to end on one
      p.dice = n; ship.full = canFull && (L >= 10 || !L);
      const cost = (k: number) => { let v = 0; for (let t = 1; t <= L && t < DIST[k].length; t++) if (DIST[k][t]) v += DIST[k][t] * Math.min(0, this.stopWorth(p, ship.path[t - 1])); return v; };
      if (L && n > 1) {
        let best = n, top = cost(n);
        for (let k = n - 1; k >= 1; k--) if (cost(k) > top + 500) { top = cost(k); best = k; }
        if (best !== n) { p.dice = best; ship.full = false; }
      }
      return;
    }
    // the number whose landing is worth most: each square on the way by what stopping there brings, and the way made
    const reach = this.around(p), port = SS_PORTS[c] ? this.portWorth(p, c, reach) / (L + 12) : 0;
    const speed = (this.must(p, reach) ? 1200 : 400) + port;
    const value = (dist: number[]) => {
      let v = 0;
      for (let t = 1; t < dist.length; t++) {
        if (!dist[t]) continue;
        v += dist[t] * (t < L ? this.stopWorth(p, ship.path[t - 1]) + t * speed : shut ? -L * speed : (L + (t - L) * 0.5) * speed);
      }
      return v;
    };
    let best = n, top = -Infinity;
    for (let k = 1; k <= n; k++) { const v = value(DIST[k]); if (v > top) { top = v; best = k; } }
    p.dice = best;
    if (canFull && value(FULL) > top) { p.dice = 3; ship.full = true; }
  }

  // ---------------------------------------------------------------- the places stopped on

  /** A yard: the upgrade to buy at this stop (one a stop, as for everybody), or none. */
  upgrade(p: Player): SsUpgrade | undefined {
    const r = this.r, d = this.dial(p), spare = p.cash - this.holdBack(p);
    const open = d.parts.map(k => ({ k, nx: r.nextUpgrade(p, k) })).filter(o => o.nx && spare >= o.nx.price * (o.k === 'mazu' ? Math.max(3, d.yard) : d.yard));
    if (!open.length) return undefined;
    // a planner takes the cheapest step first (the sail before the hold at one price); the simple rules the hold, then the sail
    return d.plan ? [...open].sort((a, b) => a.nx!.price - b.nx!.price)[0].k : open[0].k;
  }

  /** His own village: build, or raise it a level, for `cost` 補給? Whenever they are aboard (the user 2026-12-07: 「電腦應該是優先建設村莊的」). */
  builds(p: Player, cost: number): boolean { return this.r.ship(p).supplies >= cost; }
  /** Somebody's village stopped on: take it for `cost` 補給? Whenever they are aboard — a computer is after ground first. */
  seizes(p: Player, _id: number, cost: number): boolean { return this.r.ship(p).supplies >= cost; }
  /** The 補給 its own villages wait for: the cheapest level still to build on one of them (0: none). */
  private villageNeeds(p: Player): number {
    let need = 0;
    for (const v of Object.values(this.r.s.villages)) {
      if (v.owner !== p.id) continue;
      const lv = v.kind ? v.lv ?? 1 : 0;
      if (lv < 3 && (!need || SS_VILLAGE_BUILD[lv] < need)) need = SS_VILLAGE_BUILD[lv];
    }
    return need;
  }

  /**
   * …and what to build (the user 2026-12-08: 「渡口和度假村和購物中心都隨機弄一點 不要光建度假村也別光建購物中心」): the
   * kind this captain has fewest of — its first three villages one of each — and among those any, fixed for the
   * village and the captain.
   */
  villageKind(p: Player, id: number): SsVillageKind {
    const kinds: SsVillageKind[] = ['resort', 'mall', 'coach'], h = ((this.g.settings.seed + id * 7 + p.id * 3) >>> 0) % 3;
    const has = (k: SsVillageKind) => Object.values(this.r.s.villages).filter(v => v.owner === p.id && v.kind === k).length;
    return [kinds[h], kinds[(h + 1) % 3], kinds[(h + 2) % 3]].reduce((a, b) => (has(b) < has(a) ? b : a));
  }

  /**
   * A 船商渡口 stopped on (the user 2026-12-08: 「讓AI也聰明一點，知道用渡口去進行必要的移動」): its boat taken to the port
   * this ship is making for (its 目的港) when it sails there — its own for nothing; somebody's when the fare leaves the
   * cash it keeps in hand and is no more than a fifth of its cash (5,000 at least). Undefined: it sails on by itself.
   */
  ride<T extends { code: string; steps: number; fee: number }>(p: Player, ports: T[], free: boolean): T | undefined {
    const nav = this.r.ship(p).nav, o = nav ? ports.find(x => x.code === nav) : undefined;
    if (!o || o.steps < 2) return undefined;
    if (free) return o;
    return p.cash - o.fee >= this.inHand(p) && o.fee <= Math.max(5000, p.cash * 0.2) ? o : undefined;
  }

  /**
   * Somebody else's 船商渡口 stopped on: its boat MUST be taken (the user 2026-12-08: 「只要對手 踩進去 就必須讓他們選一個想去的
   * 地方收費」). `ports`: those it may be sent to (its cash pays them, or it holds a 免費卡 / 嫁禍卡), nearest first. To its 目的港
   * when `ride` would have taken that anyway; else the nearest its cash pays — the least paid.
   */
  rideMust<T extends { code: string; steps: number; fee: number }>(p: Player, ports: T[]): T | undefined {
    const pays = ports.filter(o => o.fee <= p.cash);
    return this.ride(p, pays, false) ?? pays[0] ?? ports[0];
  }

  /** A village: feast (its `cost` in 補給)? */
  feasts(p: Player, id: number, cost: number): boolean {
    const r = this.r, ship = r.ship(p), v = r.s.villages[id];
    if (r.findsFull(p) || ship.supplies < cost) return false;
    const odds = r.feastOdds(id, (v?.n ?? 0) + 1);
    if (this.seeking(p)) return odds > 0;
    if (this.dial(p).plan) return odds >= 20 || ship.supplies - cost >= 2;
    return ship.supplies - cost >= 1 || (!!v?.n && odds >= 30);
  }

  /** A 行會's three offers (of a letter, the 行會's boxes to carry, boxes to buy, a 發現物): which to take, -1 none. */
  quest(p: Player, offers: SsQuest[]): number {
    const r = this.r, g = this.g, ship = r.ship(p), d = this.dial(p);
    // (運貨 only with room for the 行會's boxes: the 行會 does not hand it over otherwise)
    // (the simple captain takes no 運貨: since a port is entered only by stopping on it — 2026-12-08 — it is too often late, and the boxes are paid for)
    if (!d.quest) { const k = g.rng.below(2); return offers[k]?.kind === 'haul' ? -1 : k; }
    const reach = this.around(p), rv = d.plan ? Math.max(1000, this.repWorth(p)) : 1000, pace = 3.5 * r.maxDice(p) * 0.6;
    let best = -1, top = 2000;
    offers.forEach((q, i) => {
      const rep = r.questRep(q), days = q.due - g.daysElapsed;
      let odds = 0;
      if (q.kind === 'haul' && r.free(ship) < q.n!) return;
      if (q.kind === 'letter' || q.kind === 'haul') {
        const n = this.nodes(c => c === q.port).find(x => reach.has(x));
        // (…and some six rolls more to end right on the port's square)
        odds = n === undefined ? 0.1 : reach.get(n)!.d / pace + 6 <= days * 0.6 ? 0.9 : 0.3;
      } else if (q.kind === 'cargo') {
        const have = (ship.cargo[q.good!] ?? 0) >= q.n!;
        const near = this.nodes(c => r.s.known.includes(c) && r.forSale(c).includes(q.good!)).filter(x => reach.has(x)).sort((a, b) => reach.get(a)!.d - reach.get(b)!.d)[0];
        odds = have ? 0.9 : near !== undefined && reach.get(near)!.d / pace <= days * 0.4 && r.free(ship) >= q.n! ? 0.7 : 0.1;
      } else {
        const need = SS_GRADES.indexOf((q.grade ?? 'D') as typeof SS_GRADES[number]);
        odds = ship.finds.some(x => r.questFits(q, x)) ? 0.9 : (need === 0 ? 0.4 : need === 1 ? 0.25 : 0.05) * (q.dkind ? 0.4 : 1);
      }
      const v = (q.reward + rep * rv) * odds - rep * rv * (1 - odds);
      if (v > top) { top = v; best = i; }
    });
    return best;
  }

  /** At a 行會: the 發現物 to hand in there (more money, little 聲望) — the rest wait for a 學院. */
  guildFinds(p: Player): number[] {
    const r = this.r, ship = r.ship(p), q = ship.quests[0];
    const fit = q?.kind === 'find' ? ship.finds.find(x => r.questFits(q, x)) : undefined;
    const out = fit !== undefined ? [fit] : [];
    if (!this.dial(p).plan) return out;
    const rest = ship.finds.filter(x => x !== fit).sort((a, b) => SS_GRADES.indexOf(SS_DISCOVERIES[a].grade) - SS_GRADES.indexOf(SS_DISCOVERIES[b].grade));
    // 聲望 enough for home: all of them for the money; a crowded ship: the lowest grades, to keep finding
    if (!this.repWorth(p)) return [...out, ...rest];
    return [...out, ...rest.slice(0, Math.max(0, rest.length - 8))];
  }

  /** Of a hundred 遭遇, how many this captain answers at random. */
  choiceAtRandom(p: Player): number { return this.dial(p).choice; }
}
