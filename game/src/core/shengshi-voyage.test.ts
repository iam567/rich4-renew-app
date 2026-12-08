/**
 * 盛世起航 as one game (core/shengshi-voyage.ts; the user 2026-12-04: 「先把兩張圖接起來」): 南京城 and the 航海圖 on one
 * board, the yard, sailing, and the two halves kept apart.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseBoard } from './board';
import { Game } from './game';
import { pack } from './date';
import type { Flow } from './flow';
import { loadGame, saveGame } from './save';
import { NANJING_MAP } from './shengshi-city';
import { AI_SPARE, SS_CITY_DAYS, SS_LAST_FUNDS, SS_SAVERS, SS_SAVE_BY, SS_SHIP_FLOOR, ShengshiRules, cityView, mergeVoyage, seaView, shipPrice, shipPriceAfter, SS_SHIP_FROM } from './shengshi-voyage';

const CITY = '../editor/site/assets/remake/nanjing.json', SEA = '../editor/site/assets/remake/sea.json';
const have = existsSync(CITY) && existsSync(SEA);
const city = () => parseBoard(JSON.parse(readFileSync(CITY, 'utf8'))), sea = () => parseBoard(JSON.parse(readFileSync(SEA, 'utf8')));
/** A new game as it is since 2026-12-07: every player aboard from the first day. */
const seaGame = (seed = 7, human = false) => new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map(c => ({ character: c, human })), fundIndex: 1, traffic: 0,
  landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 4), seed }, mergeVoyage(city(), sea()));
const rules = (g: Game) => g.rules as ShengshiRules;
/** The game as it started before that — everyone in 南京城 — which a save from then still plays: the city, the yard, the dock. */
const inCity = (g: Game) => { rules(g).sailed.fill(0); return g; };
const newGame = (seed = 7, human = false) => inCity(seaGame(seed, human));
const run = <T>(f: Flow<T>, answer: (q: Record<string, unknown>) => unknown = () => undefined) => {
  const steps: Record<string, unknown>[] = [];
  let s = f.next();
  for (let n = 0; !s.done; n++) {
    if (n > 200000) throw new Error('runaway');
    const v = s.value as Record<string, unknown>;
    steps.push(v);
    s = f.next(('ask' in v ? answer(v) : undefined) as never);
  }
  return { steps, value: s.value };
};
/** Everyone on the board (the first landing done), nobody's turn played. */
const placed = (g: Game) => { for (const p of g.players) { p.placed = true; p.whoPlays = p.human ? 1 : 2; p.node = 20 + p.id * 9; p.lastNode = p.node - 1; } return g; };
const dock = (g: Game, p: Game['players'][number], forced = false) => (rules(g) as unknown as { dock: (p: unknown, f: boolean) => Flow }).dock(p, forced);

describe.skipIf(!have)('盛世起航: 南京城 and the 航海圖 as one game', () => {
  it('one board: the city\'s squares first, the sea\'s after, nothing linking them', () => {
    const c = city(), s = sea(), b = mergeVoyage(c, s), base = c.nodes.length;
    expect(b.voyage).toEqual({ base });
    expect(b.nodes.length).toBe(c.nodes.length + s.nodes.length);
    b.nodes.forEach((n, i) => expect(n.id).toBe(i + 1));
    for (const n of b.nodes) for (const a of n.adjacent) if (a) expect(a > base, `square ${n.id} → ${a}`).toBe(n.id > base);
    // the city's plots only: the villages are no plots of this game
    expect(b.lands.length).toBe(c.lands.length);
    expect(b.facilities.length).toBe(c.facilities.length);
    expect(b.nodes.slice(base).every(n => n.ref === 0)).toBe(true);
    expect(Object.keys(b.seaKeys!).every(k => Number(k) > base)).toBe(true);
    // the halves the screen shows
    const cv = cityView(b), sv = seaView(b, s);
    expect(cv.nodes.length).toBe(base); expect(cv.seaKeys).toBeUndefined();
    expect(sv.nodeBase).toBe(base); expect(sv.nodes[0].id).toBe(base + 1);
    expect(sv.facilities.length).toBe(s.facilities.length);
    expect(sv.nodes.filter(n => n.ref > 4000).length).toBe(s.nodes.filter(n => n.ref > 4000).length);
  });

  it('the ship: 100,000 for the first 100 days (the user 2026-12-06), then 2,000 a day', () => {
    expect(shipPrice(1)).toBe(100000); expect(shipPrice(100)).toBe(100000);
    expect(shipPrice(101)).toBe(102000); expect(shipPrice(150)).toBe(200000); expect(shipPrice(365)).toBe(630000);
  });

  it('once the first ship has sailed the price falls 1 % a day (the user 2026-12-04), from that day\'s price, never under the floor', () => {
    expect(shipPriceAfter(150, 150)).toBe(200000);
    expect(shipPriceAfter(150, 151)).toBe(198000);
    expect(shipPriceAfter(150, 180)).toBe(Math.round(200000 * 0.99 ** 30 / 100) * 100);   // (a month: about a quarter off)
    expect(shipPriceAfter(70, 120)).toBe(Math.round(100000 * 0.99 ** 50 / 100) * 100);    // (no rise at day 100 any more)
    expect(shipPriceAfter(70, 2000)).toBe(SS_SHIP_FLOOR);
    const g = placed(newGame(3, true)), r = rules(g), [p0, p1] = g.players;
    g.daysElapsed = 120;
    expect(r.price()).toBe(140000);
    p0.bank = 300000; run(r.sail(p0, false), q => (q.t === 'ss-desk' ? { act: 0 } : undefined));
    expect(r.firstSail()).toBe(120);
    g.daysElapsed = 150;
    expect(r.price()).toBe(shipPriceAfter(120, 150));
    expect(r.price()).toBeLessThan(105000);
    // the one still in the city is told, and buys at the lower price
    p1.bank = 50000;
    const q = dock(g, p1).next().value as unknown as { falling?: boolean; say: string; sheet: { price: number } };
    expect(q.falling).toBe(true); expect(q.say).toContain('每天便宜 1%'); expect(q.sheet.price).toBe(r.price());
  });

  it('straight to sea: the starting tools that do nothing there are not handed out (the user 2026-12-07: no 機器工人)', () => {
    const g = seaGame();
    for (const p of g.players) {
      expect(p.tools[9 - 1]).toBe(0);
      expect([1, 2, 3, 4, 8].map(t => p.tools[t - 1])).toEqual([1, 1, 1, 1, 1]);
    }
  });

  it('straight to sea: no 黑市 — nothing stocked or announced at the month\'s end (the user 2026-12-08)', () => {
    const g = seaGame();
    expect(g.noMarket).toBe(true);
    expect(g.blackMarket.listings.length).toBe(0);
  });

  it('everyone starts in the city; nothing is ever dropped on the sea', () => {
    const g = newGame(), r = rules(g);
    expect(r.yard).toBeGreaterThan(0); expect(r.yard).toBeLessThanOrEqual(r.base);
    for (let i = 0; i < 300; i++) expect(g.randomFreeNode().id).toBeLessThanOrEqual(r.base);
    const f = g.run();
    for (let n = 0, s = f.next(); n < 3000 && !s.done; n++) s = f.next(undefined as never);
    expect(g.players.every(p => p.placed)).toBe(true);
    for (const p of g.players) if (!r.atSea(p)) expect(p.node).toBeLessThanOrEqual(r.base);
  });

  it('passing the yard asks with the price in the deposit (a yes stops there); short of it, it says by how much', () => {
    const g = placed(newGame(3, true)), r = rules(g), p = g.players[0];
    p.node = r.yard;
    // (not before the yard sells, whatever the cash)
    p.bank = 900000;
    expect(run(r.step(g, p, 3)).steps.length).toBe(0);
    g.daysElapsed = 100;
    p.bank = 99999; p.cash = 900000;   // (cash does not count: the ship comes off the deposit)
    const short = run(r.step(g, p, 3));
    expect(short.value).toBe(3);
    // (the user 2026-12-06: passing says what the ship costs and how much the deposit is short; the walk goes on)
    expect(JSON.stringify(short.steps)).toContain('您的存款還差 1 元');
    p.bank = 100000;
    const yes = run(r.step(g, p, 3), () => true);
    expect(yes.value).toBe(0);
    expect(String(yes.steps[0].text)).toContain('要進船塢嗎');
    expect(run(r.step(g, p, 3), () => false).value).toBe(3);
    // the last step is a stop: the dock itself, no question here
    expect(run(r.step(g, p, 0), () => true).steps.length).toBe(0);
  });

  it('short of the price the dock only says how much to save', () => {
    const g = placed(newGame(3, true)), r = rules(g), p = g.players[0];
    g.daysElapsed = 100;
    p.bank = 50000; p.cash = 900000;
    const { steps } = run(dock(g, p), () => 1);
    const q = steps[0] as { t: string; can: boolean; say: string };
    expect(q.t).toBe('ss-dock'); expect(q.can).toBe(false);
    expect(q.say).toContain('至少要存到 100,000 元');
    expect(r.atSea(p)).toBe(false);
    expect(p.cash).toBe(900000); expect(p.bank).toBe(50000);
  });

  it('no ship in the first three months (90 days): the dock says how long to wait, a computer stays, whatever the money', () => {
    const g = placed(newGame(3, true)), r = rules(g), p = g.players[0];
    g.daysElapsed = 40;
    p.bank = 900000;
    const { steps } = run(dock(g, p), () => 1);
    const q = steps[0] as { t: string; can: boolean; say: string; opens?: number };
    expect(q.t).toBe('ss-dock'); expect(q.can).toBe(false); expect(q.opens).toBe(90);
    expect(q.say).toContain('還要等 50 天');
    expect(r.atSea(p)).toBe(false);
    // a computer with a fortune in its deposit, on the yard: day 89 no, day 90 yes
    const c = placed(newGame(3)), rc = rules(c), k = c.players[1];
    k.bank = 900000;
    c.daysElapsed = 89;
    run(dock(c, k));
    expect(rc.atSea(k)).toBe(false);
    c.daysElapsed = 90;
    run(dock(c, k));
    expect(rc.atSea(k)).toBe(true);
    // and, like a human, not with the money in cash (the ship comes off the deposit — the user 2026-12-06)
    const k2 = c.players[2];
    k2.cash = 900000; k2.bank = 90000;
    run(dock(c, k2));
    expect(rc.atSea(k2)).toBe(false);
    k2.bank = 100000;
    run(dock(c, k2));
    expect(rc.atSea(k2)).toBe(true);
  });

  it('a computer in the city saves for its ship, whatever its level: the ATM, the counter, what it buys, its shares', () => {
    for (const aiLevel of [0, 3] as const) {
      const g = placed(inCity(new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map((c, i) => ({ character: c, human: i === 0 })), fundIndex: 1, traffic: 0,
        landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 4), seed: 3, aiLevel }, mergeVoyage(city(), sea()))));
      const r = rules(g), h = g.players[0], k = g.players[1];
      // a human is left alone
      expect(r.aiAtm(g, h)).toBe(false); expect(r.aiSpend(g, h, 1000)).toBeUndefined(); expect(run(r.aiShares(g, h)).value).toBe(false);
      // the ATM: all but the working cash into the deposit — the better the level, the less is left idle
      const keep = SS_SAVERS[aiLevel].cash;
      expect(keep).toBe(aiLevel ? 10000 : 40000);
      k.cash = 100000; k.bank = 100000;
      run(g.atm(k));
      expect([k.cash, k.bank]).toEqual([keep, 200000 - keep]);
      // short of cash: some back, but never out of the ship's price
      k.cash = 1000; k.bank = 99000;
      run(g.atm(k));
      expect([k.cash, k.bank]).toEqual([1000, 99000]);
      k.bank = 104000;
      run(g.atm(k));
      expect([k.cash, k.bank]).toEqual([5000, 100000]);
      // the counter: a loan is paid back, none is taken
      g.daysElapsed = 10;
      k.cash = 20000; k.bank = 100000; k.loan = 50000; k.loanDue = pack(2027, 3, 1);
      run(g.bankCounter(k));
      expect([k.cash, k.bank, k.loan, k.loanDue]).toEqual([20000, 50000, 0, 0]);
      k.cash = 1000; k.bank = 2000;
      for (let n = 0; n < 40; n++) run(g.bankCounter(k));
      expect(k.loan).toBe(0);
      // buying: from the cash only, in the first 45 days, and only its level's share of the starting fund (200,000)
      g.daysElapsed = 0;
      k.cash = 60000; k.bank = 140000;
      const share = SS_SAVERS[aiLevel].lots * 200000;
      expect(r.aiSpend(g, k, share)).toBe(true);
      expect(r.aiSpend(g, k, share + 1000)).toBe(false);
      k.cash = 5000; k.bank = 195000;
      expect(r.aiSpend(g, k, 4000)).toBe(false);      // (it would leave no cash for tolls)
      k.cash = 60000; k.bank = 300000;
      expect(r.aiSpend(g, k, 50000)).toBe(true);      // money earned since may be spent too
      g.daysElapsed = SS_SAVE_BY;
      expect(r.aiSpend(g, k, 1000)).toBe(false);      // after that: nothing (a lot sells for one toll at the dock)
      // at sea the buying and the shares let go; at a bank the deposit comes aboard, a loan is paid back, none is taken
      k.bank = 400000; g.daysElapsed = 90;
      run(r.sail(k));
      expect(r.aiSpend(g, k, 1000)).toBeUndefined(); expect(run(r.aiShares(g, k)).value).toBe(false);
      k.cash = 50000; k.bank = 30000; k.loan = 20000; k.loanDue = pack(2027, 3, 1);
      expect(r.aiAtm(g, k, true)).toBe(true);
      expect([k.cash, k.bank, k.loan]).toEqual([60000, 0, 0]);
      k.cash = 100;
      for (let n = 0; n < 20; n++) run(g.bankCounter(k));
      expect(k.loan).toBe(0);
    }
  });

  it('a computer\'s shares: sold once they are up, all of them when the ship is within reach; none bought with the ship covered', () => {
    const g = placed(newGame(3)), r = rules(g), k = g.players[1], m = g.stocks;
    const hold = (slot: number, n: number, cost: number) => { m.holdings[k.id][slot].shares = n; m.holdings[k.id][slot].avgCost = cost; };
    const sold = (steps: Record<string, unknown>[]) => steps.filter(x => x.t === 'fx' && x.kind === 'stock-trade' && !(x.data as { buy: boolean }).buy).map(x => (x.data as { slot: number }).slot);
    const bought = (steps: Record<string, unknown>[]) => steps.filter(x => x.t === 'fx' && x.kind === 'stock-trade' && (x.data as { buy: boolean }).buy).length;
    (g as unknown as { testLevels: number[] }).testLevels = [0, 3, 3, 3];   // (地獄 looks at its shares every turn)
    g.daysElapsed = 20; k.cash = 10000; k.bank = 100000;
    const p0 = m.stocks[0].price, p1 = m.stocks[1].price;
    hold(0, 100, p0 / 1.09);   // up 9 %: sold (「股票一漲就賣」)
    hold(1, 100, p1 / 1.01);   // up 1 %: kept
    let out = run(r.aiShares(g, k));
    expect(out.value).toBe(true); expect(sold(out.steps)).toEqual([0]);
    expect(k.bank).toBe(100000 + Math.trunc(100 * p0)); expect(m.holdings[k.id][1].shares).toBe(100);
    // the yard about to sell, the deposit and the shares together cover the ship: everything goes into the deposit
    g.daysElapsed = SS_SHIP_FROM - 2; k.bank = 100000 - Math.trunc(100 * p1) + 10;
    out = run(r.aiShares(g, k));
    expect(sold(out.steps)).toEqual([1]); expect(k.bank).toBeGreaterThanOrEqual(100000); expect(m.shareCount(k)).toBe(0);
    // the deposit just covers the ship: no shares are bought out of it, however cheap
    k.bank = 100000;
    for (let n = 0; n < 30; n++) expect(bought(run(r.aiShares(g, k)).steps)).toBe(0);
    expect(k.bank).toBe(100000);
  });

  it('a computer sails only with 100,000 left after the ship — unless the ship is running away from it', () => {
    const g = placed(newGame(3)), r = rules(g), k = g.players[1], k2 = g.players[2];
    expect(AI_SPARE).toBe(100000);
    g.daysElapsed = SS_SHIP_FROM + 5;
    k.cash = 10000; k.bank = 180000;       // 90,000 left: it stays and saves on (「扣完船，資金不到十萬，電腦也會選擇不出海」)
    run(dock(g, k));
    expect(r.atSea(k)).toBe(false);
    k.bank = 190000;
    run(dock(g, k));
    expect(r.atSea(k)).toBe(true);
    // day 100 on, nobody at sea yet, the ship dearer every day: with the price in its deposit it goes with what it has
    const g2 = placed(newGame(3)), r2 = rules(g2), c = g2.players[1];
    g2.daysElapsed = 99; c.cash = 10000; c.bank = 150000;
    run(dock(g2, c));
    expect(r2.atSea(c)).toBe(false);
    g2.daysElapsed = 105;
    run(dock(g2, c));
    expect(r2.atSea(c)).toBe(true);
    // once somebody has sailed the ship gets cheaper: the others wait for their 100,000 again
    const d = g2.players[2];
    d.cash = 10000; d.bank = 150000;
    run(dock(g2, d));
    expect(r2.atSea(d)).toBe(false);
    void k2;
  });

  it('a year in the city (day 365): everyone still there is put to sea at their turn, with 50,000 at least', () => {
    const g = placed(newGame(11, true)), r = rules(g), [a, b] = g.players;
    g.daysElapsed = SS_CITY_DAYS - 1; g.current = a.id;
    expect(run(r.turnHold(g, a)).value).toBe(false);
    g.daysElapsed = SS_CITY_DAYS;
    a.cash = 3000; a.bank = 1000;
    const out = run(r.turnHold(g, a), () => 0);
    const q = out.steps.find(x => x.t === 'ss-dock') as { forced?: boolean; year?: boolean; say: string };
    expect(q.forced).toBe(true); expect(q.year).toBe(true); expect(q.say).toContain('已經滿一年'); expect(q.say).toContain('補足到 50,000 元');
    expect(out.value).toBe(true); expect(r.atSea(a)).toBe(true); expect(a.cash + a.bank).toBeGreaterThanOrEqual(SS_LAST_FUNDS - 5000);
    // the next one too, though two others are still in the city
    b.autopilot = true; g.current = b.id;
    const o2 = run(r.turnHold(g, b));
    expect(o2.value).toBe(true); expect(r.atSea(b)).toBe(true);
    expect(o2.steps.some(x => x.t === 'say' && String(x.text).includes('已經滿一年'))).toBe(true);
  });

  it('no day limit and no money target here, whatever the game was set to', () => {
    const g = new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map((c, i) => ({ character: c, human: i === 0 })), fundIndex: 1, traffic: 0,
      landLimitIndex: 0, daysLimitIndex: 5, victoryIndex: 1, startDate: pack(2026, 12, 4), seed: 5 }, mergeVoyage(city(), sea()));
    g.players[0].autopilot = true;
    expect(g.daysLimit).toBeGreaterThan(0); expect(rules(g).endless).toBe(true);
    const f = g.run();
    let s = f.next();
    for (let n = 0; n < 200000 && !s.done && g.daysElapsed <= 45; n++) s = f.next(undefined as never);
    expect(g.daysElapsed).toBeGreaterThan(45); expect(g.over).toBeFalsy();
  }, 30000);

  it('buying the ship sells everything in the city and puts out from 南京', () => {
    const g = placed(newGame(5, true)), r = rules(g), p = g.players[0], me = p.id + 1;
    g.daysElapsed = 100;
    const [l1, l2] = g.board.lands;
    l1.owner = me; l1.level = 2; l2.owner = me; l2.level = 0;
    const f = g.board.facilities[0]; f.owner = me; f.level = 1;
    p.cash = 40000; p.bank = 260000; p.loan = 30000; p.points = 10;
    p.cards = [9, 19, 3, 8]; p.tools.fill(0); p.tools[4] = 2; p.tools[2] = 1;   // 天使卡, 嫁禍卡 and the 地雷 go aboard; 購地卡, another card and two 機車 (nothing of the sea's) do not
    const tolls = (l1.tolls[2] + l2.tolls[0] + f.fees[1]) * g.priceIndex;
    const sheet = r.sheet(p);
    expect(sheet.lots).toBe(3); expect(sheet.lotsCash).toBe(tolls);
    expect(sheet.aboard).toEqual(['天使卡', '嫁禍卡', '地雷']);
    // 變賣明細: a line a lot and a plot, adding up to what they bring
    expect(sheet.detail.length).toBe(3);
    expect(sheet.detail.reduce((n, d) => n + d.amount, 0)).toBe(sheet.lotsCash + sheet.stocks);
    const { steps } = run(dock(g, p), q => (q.t === 'ss-dock' ? 1 : q.t === 'ss-desk' ? { act: 0 } : undefined));
    expect(r.atSea(p)).toBe(true);
    expect(p.node).toBe(r.sea!.at.get('NJ')![0]);
    // the ship off the deposit, the cash untouched but for what the lots brought (the user 2026-12-04)
    expect(sheet.cashAfter).toBe(40000 + tolls); expect(sheet.bankAfter).toBe(160000);
    expect(p.cash).toBe(40000 + tolls);
    expect(p.bank).toBe(160000); expect(p.loan).toBe(30000);
    expect(l1.owner).toBe(0); expect(l2.owner).toBe(0); expect(f.owner).toBe(0);
    expect(p.cards).toEqual([9, 19]);
    expect(p.tools[4]).toBe(0); expect(p.tools[2]).toBe(1);
    expect(p.points).toBeGreaterThan(10);
    expect(steps.some(s => s.t === 'fx' && s.kind === 'ss-sail')).toBe(true);
    // the first port call at 南京: its counter was opened
    expect(steps.some(s => 'ask' in s && s.t === 'ss-desk')).toBe(true);
    expect(r.sea!.ship(p).ports).toContain('NJ');
  });

  it('the two halves do not touch: whoever is on the other half is off the road and not among everyone', () => {
    const g = placed(newGame(9)), r = rules(g), [a, b, c] = g.players;
    a.cash = 500000;
    run(r.sail(a));
    g.current = b.id;   // a city player acts
    expect(g.offRoad(a)).toBe(true); expect(g.here(a)).toBe(false);
    expect(g.offRoad(c)).toBe(false);
    expect(g.locals().map(p => p.id)).toEqual([1, 2, 3]);
    g.current = a.id;   // the ship acts
    expect(g.offRoad(a)).toBe(false);
    expect(g.offRoad(b)).toBe(true);
    expect(g.locals().map(p => p.id)).toEqual([0]);
    // the city's dogs and passers-by act in the city
    g.current = g.npcBase;
    expect(g.offRoad(a)).toBe(true); expect(g.offRoad(b)).toBe(false);
    // the total assets count the cargo for who is at sea
    expect(r.extraWorth(b)).toBe(0);
  });

  it('the bank and the shop by half: in the city as ever; at sea no new loans, and the shop sells only what goes aboard', () => {
    const g = placed(newGame(9, true)), r = rules(g), [a, b] = g.players;
    a.cash = 500000;
    run(r.sail(a));
    expect(r.shopOnly(g, b)).toBeUndefined();
    const only = r.shopOnly(g, a)!;
    expect(only.cards.length).toBeGreaterThan(0);
    // the city's shelf draws from every card; the sea's only from its own
    const cityShelf = new Set<number>(), seaShelf = new Set<number>();
    for (let i = 0; i < 40; i++) { g.tools.cardShelf().forEach(id => cityShelf.add(id)); g.tools.cardShelf(only.cards).forEach(id => seaShelf.add(id)); }
    expect([...seaShelf].every(id => only.cards.includes(id))).toBe(true);
    expect(cityShelf.size).toBeGreaterThan(only.cards.length);
    expect(g.tools.toolShelf().length).toBe(8);
    expect(g.tools.toolShelf(only.tools).every(t => only.tools.includes(t))).toBe(true);
    // the city's counter lends as ever
    b.cash = 100000; b.loan = 0;
    const qs: Record<string, unknown>[] = [];
    run(g.bankCounter(b), q => { qs.push(q); return q.t === 'bank' ? { borrow: 30000 } : undefined; });
    expect(qs.find(q => q.t === 'bank')).toMatchObject({ canBorrow: true });
    expect(b.loan).toBe(30000);
  });

  it('mines, time bombs and missiles by half (the user 2026-12-06): they go aboard, a blast stays on the half it was set off on, and a ship is never sent to the city\'s hospital', () => {
    const g = placed(newGame(13, true)), r = rules(g), [a, b, c] = g.players, base = g.board.voyage!.base;
    a.cash = b.cash = 500000;
    a.cards = []; a.tools.fill(0); a.tools[4] = 1; a.tools[1] = 1; a.tools[2] = 2; a.tools[3] = 1; a.tools[6] = 1; a.tools[10] = 1; a.tools[12] = 1;
    const pts = a.points;
    run(r.sail(a)); run(r.sail(b));
    // what has no use at sea (a 機車) is sold on the quay; the roadblock, the mines, the time bomb and the missile sail along
    expect([a.tools[4], a.tools[1], a.tools[2], a.tools[3], a.tools[6]]).toEqual([0, 1, 2, 1, 1]);
    expect([a.tools[10], a.tools[12]]).toEqual([1, 0]);   // (the 傳送機 too; a 核子飛彈 is not for the sea — the user 2026-12-06)
    expect(a.points).toBeGreaterThan(pts);
    // the two maps lie over each other on paper: a city lot and the sea square nearest to it
    const cheb = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
    const seaNodes = g.board.nodes.filter(n => n.id > base && n.adjacent.some(Boolean));
    let lot = g.board.lands[0], sq = seaNodes[0];
    for (const l of g.board.lands) for (const n of seaNodes) if (cheb(l, n) < cheb(lot, sq)) { lot = l; sq = n; }
    expect(cheb(lot, sq)).toBeLessThanOrEqual(100);
    lot.owner = c.id + 1; lot.level = 3;
    const cityNode = g.board.nodes.filter(n => n.id <= base && n.adjacent.some(Boolean)).reduce((m, n) => (cheb(n, sq) < cheb(m, sq) ? n : m));
    c.node = cityNode.id;
    const sb = r.sea!.ship(b);
    Object.assign(sb, { hold: 30, supplies: 0, cargo: { 絲綢: 20 }, paid: { 絲綢: 20000 } });
    b.node = sq.id;
    // what a sailor may aim at: the sea's squares only
    g.current = a.id;
    let offered: number[] = [];
    run(g.tools.use(a, 7), q => { offered = (q.nodes as number[]) ?? []; return 0; });
    expect(offered.length).toBeGreaterThan(0); expect(offered.every(id => id > base)).toBe(true);
    expect(a.tools[6]).toBe(1);
    // the missile at sea: the ship there loses cargo and sails on; the city's lot and the city's player are untouched
    run(g.tools.use(a, 7, sq.id));
    expect(sb.cargo.絲綢 ?? 0).toBeLessThanOrEqual(8);   // (40–70 % of a hold of 30: 12–21 of its 20 boxes)
    expect(b.hospital).toBe(0); expect(b.node).toBe(sq.id); expect(r.atSea(b)).toBe(true);
    expect(lot.level).toBe(3); expect(c.hospital).toBe(0); expect(c.node).toBe(cityNode.id);
    // a mine laid at sea; a missile in the city takes the lot down a level, not the mine, not the ship
    const free = seaNodes.find(n => n.id !== sq.id && cheb(n, sq) <= 60 && !g.occupants(n.id).length) ?? seaNodes.find(n => n.id !== sq.id)!;
    run(g.tools.use(a, 3, free.id));
    expect(g.objects.at(free.id)?.type).toBe(17);
    const left = sb.cargo.絲綢 ?? 0;
    g.current = c.id; c.tools[6] = 1;
    run(g.tools.use(c, 7, cityNode.id));
    expect(lot.level).toBe(2);
    expect(g.objects.at(free.id)?.type).toBe(17);
    expect(sb.cargo.絲綢 ?? 0).toBe(left); expect(b.node).toBe(sq.id);
    // in the city a missile is what it was
    expect(c.hospital).toBe(3);
  });

  it('the last one in the city is put to sea at the start of their turn, with 50,000 at least', () => {
    const g = placed(newGame(11)), r = rules(g), [a, b, c, d] = g.players;
    for (const p of [a, b, c]) { p.cash = 400000; run(r.sail(p)); }
    d.cash = 3000; d.bank = 0;
    g.current = d.id;
    const last = run(r.turnHold(g, d));
    expect(last.value).toBe(true);
    expect(r.atSea(d)).toBe(true);
    // (what it sailed with, before its first port call spent some of it)
    expect((last.steps.find(s => s.t === 'fx' && s.kind === 'ss-sail') as { data: { funds: number; forced: boolean } }).data).toMatchObject({ funds: SS_LAST_FUNDS, forced: true });
    // and nobody is forced while two are still in the city
    const g2 = placed(newGame(11)), r2 = rules(g2);
    g2.players[0].cash = 400000; run(r2.sail(g2.players[0]));
    g2.current = 1;
    expect(run(r2.turnHold(g2, g2.players[1])).value).toBe(false);
    // nor when the others have not landed yet (a new game's first round: seen in the browser 2026-12-04 — the first
    // one sailed, and the next computer was sent after them with 50,000 before the other two had had a turn)
    const g3 = newGame(11), r3 = rules(g3), [p0, p1] = g3.players;
    for (const p of [p0, p1]) { p.placed = true; p.whoPlays = 2; p.node = 20 + p.id * 9; p.lastNode = p.node - 1; }
    p0.cash = 400000; run(r3.sail(p0));
    g3.current = 1;
    expect(run(r3.turnHold(g3, p1)).value).toBe(false);
    expect(r3.atSea(p1)).toBe(false);
  });

  it('straight to sea (the user 2026-12-07): a new game has everyone aboard with the fund chosen, on 南洋\'s open water (2026-12-08: no more in 南京\'s harbour), and the first turn is a turn like any other', () => {
    const g = seaGame(7, true), r = rules(g), home = r.sea!.homeNode()!;
    expect(g.players.every(p => r.atSea(p))).toBe(true);
    expect(g.players.map(p => p.cash + p.bank)).toEqual([200000, 200000, 200000, 200000]);
    const f = g.run();
    const asks: string[] = [];
    let s = f.next(), turns = 0;
    for (let n = 0; n < 20000 && !s.done && turns < 2; n++) {
      const v = s.value as { t?: string; ask?: boolean; kind?: string; node?: number };
      if (v.t === 'turn' && !v.ask) turns++;
      if (v.t === 'airdrop') { expect(v.node).not.toBe(home); expect(r.sea!.regionOf.get(v.node!)).toBe('南洋'); expect(v.node!).toBeGreaterThan(r.base); }
      if (v.t === 'fx' && v.kind === 'ss-sail') throw new Error('no ship is bought any more');
      if (turns === 1 && v.ask) asks.push(v.t === 'ss-desk' ? `desk ${v.kind}` : String(v.t));
      s = f.next((v.ask && v.t === 'ss-desk' ? { act: 0 } : undefined) as never);
    }
    // the first thing asked on the first turn: the turn itself — no port counter
    expect(asks[0]).toBe('turn');
    expect(r.sea!.ship(0).ports).toEqual([]);
    expect(g.players[0].node).toBeGreaterThan(r.base);
  });

  it('straight to sea: a game of computers sails on from the first day — nobody in the city, no ship bought, ports beyond 南京 entered', () => {
    const g = new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map((c, i) => ({ character: c, human: i === 0 })), fundIndex: 1, traffic: 0,
      landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 4), seed: 5 }, mergeVoyage(city(), sea()));
    g.players[0].autopilot = true;
    const r = rules(g), f = g.run();
    let s = f.next();
    for (let n = 0; n < 200000 && !s.done && g.daysElapsed <= 60; n++) {
      const v = s.value as { t?: string; kind?: string } | undefined;
      if (v?.t === 'fx' && v.kind === 'ss-sail') throw new Error('no ship is bought any more');
      if (v?.t === 'ss-dock') throw new Error('nobody is at the dock');
      if (v?.t === 'day') for (const p of g.players) if (p.whoPlays) expect(p.node > r.base, `day ${g.daysElapsed} player ${p.id}`).toBe(true);
      s = f.next(undefined as never);
    }
    expect(g.daysElapsed).toBeGreaterThan(30);
    expect(g.board.lands.every(l => !l.owner)).toBe(true);
    expect(r.sea!.s.ships.every(x => x.ports.length > 0)).toBe(true);
    expect(r.sea!.s.ships.some(x => x.ports.length > 1)).toBe(true);
  });

  it('a whole game: the computers sail one by one, the city and the sea play on side by side, and a save loads back', () => {
    // (seat 0 a human on 托管: with no human seat a game of computers ends at the first bankruptcy)
    const g = inCity(new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map((c, i) => ({ character: c, human: i === 0 })), fundIndex: 1, traffic: 0,
      landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 4), seed: 5 }, mergeVoyage(city(), sea())));
    g.players[0].autopilot = true;
    const r = rules(g), f = g.run();
    expect(g.objects.slots.filter(o => o.node > r.base)).toEqual([]);
    let s = f.next(), saved = false;
    const firsts: boolean[] = [];   // (the cutscene: the first ship of the game only)
    for (let n = 0; n < 400000 && !s.done && g.daysElapsed <= 430; n++) {
      if (!saved && r.sailed.filter(Boolean).length >= 2 && (s.value as { t?: string }).t === 'turn') {
        saved = true;
        const g2 = loadGame(JSON.parse(JSON.stringify(saveGame(g))), mergeVoyage(city(), sea())), r2 = rules(g2);
        expect(r2.sailed).toEqual(r.sailed);
        expect(r2.sea!.s.ships.map(x => x.ports)).toEqual(r.sea!.s.ships.map(x => x.ports));
        expect(g2.players.map(p => p.node)).toEqual(g.players.map(p => p.node));
      }
      s = f.next(undefined as never);
      { const v = s.value as { t?: string; kind?: string; data?: { first?: boolean } } | undefined; if (v?.t === 'fx' && v.kind === 'ss-sail') firsts.push(!!v.data?.first); }
      // whoever sailed owns nothing in the city and is on the sea's squares; whoever stayed is on the city's
      // the city's gods, gift boxes and tools stay on the city's squares (the starting ones too: Objects.rezone)
      if ((s.value as { t?: string } | undefined)?.t === 'day') expect(g.objects.slots.filter(o => o.node > r.base).map(o => [o.type, o.node]), `day ${g.daysElapsed}`).toEqual([]);
      if ((s.value as { t?: string } | undefined)?.t === 'day') for (const p of g.players) {
        if (!p.whoPlays) continue;
        expect(p.node > r.base, `day ${g.daysElapsed} player ${p.id}`).toBe(r.atSea(p));
        if (r.atSea(p)) {
          expect(g.daysElapsed, `player ${p.id} sailed before the yard sold ships`).toBeGreaterThanOrEqual(90);
          expect(g.board.lands.some(l => l.owner === p.id + 1), `day ${g.daysElapsed} player ${p.id} owns a lot`).toBe(false);
          expect(g.stocks.shareCount(p), `day ${g.daysElapsed} player ${p.id} holds shares`).toBe(0);
        }
      }
    }
    expect(saved).toBe(true);
    expect(r.sailed.filter(Boolean).length).toBeGreaterThanOrEqual(3);
    expect(firsts[0]).toBe(true); expect(firsts.slice(1).some(Boolean)).toBe(false);
    // the ships went on: ports beyond 南京 entered, a region's pass bought
    expect(r.sea!.s.ships.some(x => x.ports.length > 5)).toBe(true);
    expect(r.sea!.s.open.length).toBeGreaterThan(0);
  }, 60000);
  it('the 黑市 stays open in the city and is shut for whoever has sailed (the user 2026-12-06)', () => {
    const g = newGame(5), r = rules(g);
    expect(g.noMarket).toBe(false);
    expect(r.sea!.noBlackMarket).toBe(true);
    expect(r.marketsOff(g, g.players[0])).toBe(r.atSea(g.players[0]));
  });
  it('the five companies have shares to subscribe at their buildings; 龍江船廠 is never on the market (the user 2026-12-06)', () => {
    const g = newGame(5), st = g.stocks;
    expect(g.board.companies.map(c => c.name).sort()).toEqual(['南京織造', '寶鈔提舉司', '預備倉', '龍江船廠', '龍江驛'].sort());
    for (const c of g.board.companies) {
      expect(c.stockSlot).toBeLessThan(12);
      expect(st.stocks[c.stockSlot].companyId).toBeGreaterThan(0);
      expect(c.freeShares + st.stocks[c.stockSlot].floatPool).toBe(10000);
      expect(st.stocks[c.stockSlot].name).toBe(c.name);
    }
    const yard = g.board.companies.find(c => c.name === '龍江船廠')!;
    expect(yard.freeShares).toBe(10000);
    expect(st.stocks[yard.stockSlot].floatPool).toBe(0);
    expect(st.onMarket(yard.stockSlot)).toBe(0);
    st.refreshQuotas();
    expect(st.stocks[yard.stockSlot].turnQuota).toBe(0);
    // bought at the building, sold back to the building
    const p = g.players[0];
    p.cash = 1e6;
    st.buyPrimary(p, yard, 1000);
    expect(yard.freeShares).toBe(9000);
    expect(yard.controller).toBe(p.id + 1);
    st.sell(p, yard.stockSlot, 400, true);
    expect(yard.freeShares).toBe(9400);
    expect(st.onMarket(yard.stockSlot)).toBe(0);
  });

  it('龍江船廠\'s 董事長 sails free from the day the ships are sold: one ship in a game (the user 2026-12-06)', () => {
    const g = placed(newGame(5, true)), r = rules(g), yard = r.yardCompany()!;
    const [a, b] = g.players;
    a.cash = 1e6; b.cash = 1e6; a.bank = 0; b.bank = 500000;
    g.stocks.buyPrimary(a, yard, 1000);
    g.stocks.buyPrimary(b, yard, 600);
    expect(yard.controller).toBe(a.id + 1);
    g.daysElapsed = SS_SHIP_FROM - 1;
    expect(r.freeShip(a)).toBe(false);          // the ships are not ready yet
    g.daysElapsed = SS_SHIP_FROM;
    expect(r.freeShip(a)).toBe(true);
    expect(r.freeShip(b)).toBe(false);
    expect(r.cost(a)).toBe(0);
    expect(r.cost(b)).toBe(r.price());
    expect(r.sheet(a).price).toBe(0);
    // the 董事長 with no deposit at all walks aboard; the chair and the ship are gone with them
    const bank = a.bank;
    run(dock(g, a), q => ((q as { t?: string }).t === 'ss-dock' ? 1 : undefined));
    expect(r.atSea(a)).toBe(true);
    expect(a.bank).toBe(bank);
    expect(r.chairShip).toBe(a.id + 1);
    // the next biggest holder is the 董事長 now, and pays for the ship like anyone
    expect(yard.controller).toBe(b.id + 1);
    expect(r.freeShip(b)).toBe(false);
    expect(r.cost(b)).toBe(r.price());
    // kept in the save
    const g2 = placed(newGame(5, true)), r2 = rules(g2);
    r2.loadState(JSON.parse(JSON.stringify(r.saveState())));
    expect(r2.chairShip).toBe(a.id + 1);
  });

  it('a computer at 龍江船廠\'s building goes for the chair while its ship waits', () => {
    const g = placed(newGame(5)), r = rules(g), yard = r.yardCompany()!, p = g.players[1];
    p.cash = 2000; p.bank = 200000;
    const unit = Math.trunc(yard.value / 10000);
    const n = r.aiSubscribe(g, p, yard, 1000, unit)!;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(1000);
    expect(p.cash).toBeGreaterThanOrEqual(n * unit);
    expect(p.cash + p.bank).toBe(202000);
    // another company's: the usual reckoning
    expect(r.aiSubscribe(g, p, g.board.companies.find(c => c !== yard)!, 1000, unit)).toBeUndefined();
    r.chairShip = 1;
    expect(r.aiSubscribe(g, p, yard, 1000, unit)).toBeUndefined();
  });
  it('the status strip counts the days until the yard sells its ships (the user 2026-12-06)', async () => {
    const { timedStatuses } = await import('../ui/statuses');
    const g = placed(newGame(5));
    g.daysElapsed = 15;
    const st = timedStatuses(g).find(x => x.key === 'ss-ship')!;
    expect([st.text, st.left, st.unit]).toEqual(['離龍江寶船廠開賣海船', SS_SHIP_FROM - 15, '天']);
    g.daysElapsed = SS_SHIP_FROM;
    expect(timedStatuses(g).find(x => x.key === 'ss-ship')).toBeUndefined();
  });

  it.skipIf(!have)('with every ship at sea the 15th shows no 「上市公司分紅」 table (the user 2026-12-08); what a share held from the city earns is still paid', () => {
    const fx = (g: Game) => run(g.stocks.dividends()).steps.filter(x => x.t === 'fx' && x.kind === 'dividends').length;
    const g = seaGame(7), r = rules(g), p = g.players[0];
    expect(r.quietDividends).toBe(true); expect(r.noPriceIndex).toBe(true);
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const slot = g.stocks.stocks.findIndex((_s, i) => g.stocks.companyOf(i));
    const c = g.stocks.companyOf(slot)!, bank = p.bank;
    g.stocks.holdings[p.id][slot].shares = 100; c.fundA = 5000;
    expect(fx(g)).toBe(0);
    expect(p.bank).toBe(bank + 5000);
    // somebody still in the city (a game from before 2026-12-07): the table as ever
    const old = newGame(7);
    expect(rules(old).quietDividends).toBe(false); expect(rules(old).noPriceIndex).toBe(false);
    expect(fx(old)).toBe(1);
  });

  it.skipIf(!have)('with every ship at sea the 1st shows no bank report (the user 2026-12-08: the computers keep no deposit, the list read 0 for all but the player); the 10% is paid and the player told', () => {
    const settle = (g: Game) => run((g as unknown as { dailySettlement(): Flow }).dailySettlement()).steps;
    const report = (steps: { t?: string; kind?: string }[]) => steps.filter(x => x.t === 'fx' && x.kind === 'month-report').length;
    const g = seaGame(7, true), p = g.players[0];
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    g.date = pack(2026, 12, 31);
    p.bank = 100000; g.players[1].bank = 0; g.players[2].human = false; g.players[2].bank = 3000; g.players[3].bank = 0;
    expect(rules(g).quietMonth).toBe(true);
    const steps = settle(g);
    expect(report(steps)).toBe(0);
    expect(p.bank).toBe(110000);
    expect(g.players[2].bank).toBe(3300);
    const told = steps.filter(x => x.t === 'say' && String((x as { text?: string }).text).startsWith('錢莊結息'));
    expect(told.map(x => (x as { p?: number }).p)).toEqual([0]); // (a computer is not told, nor a player without a deposit)
    expect((told[0] as { text: string }).text).toBe('錢莊結息：存款 100,000 元，加發利息 10,000 元');
    // a room with a 1.4.1 phone plays 1.4.1's rules: the report as before
    const old = seaGame(7, true);
    for (const x of old.players) { x.placed = true; x.whoPlays = 1; }
    old.settings.level = '1.4.1'; old.date = pack(2026, 12, 31);
    expect(report(settle(old))).toBe(1);
    // somebody still in the city (a game from before 2026-12-07): the report as ever
    const city = newGame(7, true);
    city.date = pack(2026, 12, 31);
    expect(rules(city).quietMonth).toBe(false);
    expect(report(settle(city))).toBe(1);
  });
});