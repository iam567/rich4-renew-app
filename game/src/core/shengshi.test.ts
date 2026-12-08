import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseBoard } from './board';
import { Game } from './game';
import { Realtime, RT } from './realtime';
import { pack } from './date';
import type { Flow } from './flow';
import { loadGame, saveGame } from './save';
import { SEA_MAP, ShengshiSeaRules, type Roamer, type SsChoiceAsk, type SsGameResult } from './shengshi';
import { SS_QUEST_STARS, SS_FIRST_REP, SS_HOME_REP, SS_HOME_WEALTH, SS_MALL_FEE, SS_RESORT_FEE, SS_VILLAGE_BUILD, SS_VILLAGE_HEAD_REP, SS_VILLAGE_SEIZE, SS_VILLAGE_TOP_REP } from './shengshi-data';
import { SS_CANNON, SS_FLAGS, SS_GAMES, SS_GAME_CLEAR, SS_GAME_FULL, SS_STAR, type SsGameKind } from './shengshi-data';
import { SS_AI_MISSILE, SS_BLAST, SS_GOODS, SS_HOLD, SS_SEAL_DAYS, SS_PASSES, SS_PORTS, SS_ROAM, SS_ROAM_ALWAYS, SS_ROAM_EITHER, SS_ROAM_TOOLS, SS_ROAM_TURNS, SS_ROAM_WEST_REP, SS_SEA_CARDS, SS_SEA_TOOLS, SS_TOOL_PRICE, SS_YARD, type SsRoamKind } from './shengshi-data';
import { SS_SAILORS } from './shengshi-ai';
import { SS_DISCOVERIES } from './shengshi-finds';
import { SS_BONUS_GIFT, SS_ENCOUNTERS, SS_GIFT_UNDER, SS_LUCK, SS_MOVES, SS_NEWS, SS_NEWS_DAYS, type SsEffect } from './shengshi-events';

// 盛世起航 · 航海圖, part one (the user 2026-11-30 / 12-02): one die, ports, trade, gates, the way home.
const raw = JSON.parse(readFileSync('../editor/site/assets/remake/sea.json', 'utf8'));
const newGame = (seed = 7, human = false) => new Game({ mapId: SEA_MAP, players: [0, 4, 9, 11].map(c => ({ character: c, human })), fundIndex: 1, traffic: 0,
  landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 2), seed }, parseBoard(raw));
const rules = (g: Game) => g.rules as ShengshiSeaRules;
const node = (g: Game, code: string) => rules(g).at.get(code)![0];
/** The next 行會 stopped on leaves kind `k` out of its board (0 letter, 1 運貨, 2 採購, 3 發現物): the first draw of four from now on. */
const leaveOut = (g: Game, k: number) => {
  const rng = g.rng as unknown as { below: (n: number) => number }, below = rng.below.bind(g.rng);
  let first = true;
  rng.below = (n: number) => { const v = below(n); if (first && n === 4) { first = false; return k; } return v; };
};
/** Runs a flow answering every question with `answer` (a function of the question); the steps. */
const run = <T>(f: Flow<T>, answer: (q: Record<string, unknown>) => unknown = () => true) => {
  const steps: Record<string, unknown>[] = [];
  let s = f.next();
  for (let n = 0; !s.done; n++) {
    if (n > 20000) throw new Error('runaway');
    const v = s.value as Record<string, unknown>;
    steps.push(v);
    s = f.next((v.t === 'ask' || 'p' in v && ['yesno', 'choose', 'amount', 'ss-desk', 'ss-choice', 'pick-node'].includes(String(v.t)) ? answer(v) : undefined) as never);
  }
  return { steps, value: s.value };
};

describe('盛世起航 · 航海圖', () => {
  it('reads the chart: five regions cut by the gates, every station named', () => {
    const g = newGame(), r = rules(g);
    expect(r.at.get('NJ')?.length).toBe(1);
    for (const c of Object.keys(SS_PORTS)) expect(r.at.get(c), c).toBeTruthy();
    const regions = new Set(r.regionOf.values());
    expect([...regions].sort()).toEqual(['南洋', '回程', '東非', '西域', '西洋'].sort());
    expect(r.regionOf.get(node(g, 'QZ'))).toBe('南洋');
    expect(r.regionOf.get(node(g, 'GL'))).toBe('西洋');
    expect(r.regionOf.get(node(g, 'ML'))).toBe('東非');
    expect(r.regionOf.get(node(g, 'G1'))).toBeUndefined();
  });

  it('every port sells four goods for good: its own (cheapest) and three of its neighbours\' 10–30 % dearer, and takes them back only at half', () => {
    const g = newGame(11), r = rules(g);
    expect(r.goods.NJ).toEqual(['雲錦', '青花瓷']);
    expect(new Set(Object.values(r.goods).flat()).size).toBe(SS_GOODS.length);
    for (const c of Object.keys(SS_PORTS)) {
      expect(r.forSale(c).length, c).toBe(4);
      for (const x of r.extras[c]) {
        const m = r.markup[`${c}|${x}`];
        expect(m).toBeGreaterThanOrEqual(1.1); expect(m).toBeLessThanOrEqual(1.3);
        // it takes back what it sells, at half: always below what it sells for (room in the hold, at a loss)
        expect(r.sellPrice(c, x), `${c} takes back ${x}`).toBeGreaterThan(0);
        expect(r.sellPrice(c, x)).toBeLessThan(r.buyPrice(c, x) * 0.6);
      }
    }
    for (const x of SS_GOODS) expect(Object.keys(SS_PORTS).filter(c => (r.mult[`${c}|${x.name}`] ?? 0) >= 1.8).length, x.name).toBeGreaterThanOrEqual(3);
    // the same in every game
    expect(rules(newGame(99)).extras).toEqual(r.extras);
  });

  it('a port has 20 boxes of a good for everyone, filled again over 15 days', () => {
    const g = newGame(), r = rules(g), [p, q] = g.players;
    p.cash = q.cash = 1e7; r.ship(p).hold = r.ship(q).hold = 100;
    const c = 'QZ', x = r.goods[c][0];
    expect(r.canBuy(p, c, x)).toBe(20);
    run((function* () { yield* (r as unknown as { buy: (p: unknown, c: string, x: string, n: number) => Flow }).buy(p, c, x, 15); })());
    expect(r.canBuy(q, c, x)).toBe(5);
    for (let d = 0; d < 6; d++) r.daily();
    expect(r.stockLeft(c, x)).toBe(13);
    for (let d = 0; d < 15; d++) r.daily();
    expect(r.stockLeft(c, x)).toBe(20);
  });

  it('a yard sells ONE upgrade a stop, one level, told on its own screen; the sail gives more dice, its top level 全速前進 (3 dice × 1–1.5)', () => {
    const g = newGame(5, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 1e6;
    const yard = g.board.nodes.find(n => g.board.specials?.[n.id] === 'yard')!;
    p.node = yard.id;
    // (the user 2026-12-07: one upgrade a stop, then the visit is over — whatever the window after it is answered; nothing on the map)
    const stopAt = (k: string) => run(r.landSquare(g, p, yard), q => (q.t === 'ss-desk' ? { upgrade: k } : true)).steps;
    const first = stopAt('hold'), desks = first.filter(s => s.t === 'ss-desk');
    expect(desks).toHaveLength(2);
    expect(desks[0].done).toBeUndefined(); expect((desks[1].done as { title: string; lines: string[] }).title).toBe('貨倉升到第 1 級');
    expect((desks[1].done as { lines: string[] }).lines[1]).toBe('付給造船廠 50,000 元'); expect(desks[1].actions).toEqual([]);
    expect(first.filter(s => s.t === 'pay').every(s => s.quiet)).toBe(true); expect(first.some(s => s.t === 'say' || s.t === 'message')).toBe(false);
    expect(r.ship(p).hold).toBe(15); expect(r.ship(p).sail).toBe(0); expect(p.cash).toBe(1e6 - 50000);
    stopAt('sail'); expect(r.ship(p).sail).toBe(1);
    stopAt('sail');
    expect(r.ship(p).hold).toBe(15);
    expect(r.ship(p).sail).toBe(2);
    expect(p.cash).toBe(1e6 - 50000 - 60000 - 150000);
    // 2★: up to three dice, chosen
    expect(r.maxDice(p)).toBe(3);
    p.dice = 2;
    let f = r.rollDice(g, p), st = f.next(); while (!st.done) st = f.next(0 as never);
    expect((st.value as number[]).length).toBe(2);
    expect(r.ship(p).extra).toBe(0);
    // 3★ and the switch on: three dice, a little more
    r.ship(p).sail = 3; r.turnAnswered(g, p, { dice: 1, full: true });
    f = r.rollDice(g, p); st = f.next(); while (!st.done) st = f.next(0 as never);
    const v = st.value as number[], sum = v.reduce((a, b) => a + b, 0);
    expect(v.length).toBe(3);
    expect(sum + r.ship(p).extra).toBeLessThanOrEqual(Math.ceil(sum * 1.5));
  });

  it('where a good is made (the user 2026-12-08): the 收購價 page names the port of every good, what a quest asks for first; a quest for boxes says where to buy them', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 1e5;
    expect(r.madeAt('胡椒')).toBe('SM'); expect(r.madeAtText('胡椒')).toBe('蘇門答剌港（西洋，還沒解鎖）'); expect(r.madeAtText('翡翠')).toBe('暹羅港（南洋）'); expect(r.madeAt('雲錦')).toBe('NJ');
    for (const x of SS_GOODS) expect(r.madeAt(x.name), x.name).toBeTruthy();
    r.ship(p).quests = [{ kind: 'cargo', star: 2, good: '胡椒', n: 3, reward: 9000, due: 99 }];
    type Buy = { name: string; from: string; sea: string; own?: boolean; quest?: number };
    let buys: Buy[] = [];
    p.node = node(g, 'QZ');
    run(r.landSquare(g, p, g.board.nodes.find(n => n.id === p.node)!), q => { if (q.t === 'ss-desk') { if (q.buys) { buys = q.buys as Buy[]; expect(q.title).toBe('泉州港'); } return { act: 0 }; } return true; });
    expect(buys.length).toBe(SS_GOODS.length);
    for (const b of buys) { const c = r.madeAt(b.name); expect(b.from, b.name).toBe(SS_PORTS[c].name); expect(b.sea).toBe(SS_PORTS[c].region); expect(!!b.own).toBe(c === 'QZ'); }
    expect(buys[0]).toMatchObject({ name: '胡椒', from: '蘇門答剌', sea: '西洋', quest: 3 });
    expect(buys.filter(b => b.quest).length).toBe(1);
    expect(buys.find(b => b.name === '茶葉')).toMatchObject({ from: '泉州', own: true });
    // the 行會's card of it: the port, and that its sea is still shut
    const guild = g.board.nodes.find(n => g.board.specials?.[n.id] === 'quest' && r.regionOf.get(n.id) === '南洋')!;
    let how = '';
    p.node = guild.id;
    run(r.landSquare(g, p, guild), q => { if (q.t === 'ss-desk') { const c = (q.quests as { tag: string; kind: string; how: string }[] | undefined)?.find(x => x.tag === '手上的任務' && x.kind === 'cargo'); if (c) how = c.how; return { act: 0 }; } return true; });
    expect(how).toContain('到蘇門答剌港（西洋，還沒解鎖）買 3 箱胡椒');
  });

  it('a 行會 offers a letter, boxes and a 發現物; a letter delivered is paid at any 行會; boxes are taken back with their cost', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 1e5;
    const guilds = g.board.nodes.filter(n => g.board.specials?.[n.id] === 'quest' && r.regionOf.get(n.id) === '南洋');
    p.node = guilds[0].id;
    leaveOut(g, 1);
    let desk: Record<string, unknown> | undefined;
    run(r.landSquare(g, p, guilds[0]), q => { if (q.t === 'ss-desk') { if (desk) return { act: 0 }; desk = q; return { take: 0 }; } return true; });
    const cards = desk!.quests as { kind: string; star: number; title: string }[];
    expect(cards.map(c => c.kind)).toEqual(['letter', 'cargo', 'find']);
    expect(r.ship(p).quests.map(q => q.kind)).toEqual(['letter']);
    // 南洋: never an A-grade find
    for (let i = 0; i < 60; i++) expect(((r as unknown as { drawQuest: (n: number, k: string) => { grade?: string } }).drawQuest(guilds[0].id, 'find')).grade).not.toBe('A');
    // 提交任務 before the letter is there: told what is missing in the 行會's window, nothing paid
    const q = r.ship(p).quests[0];
    const cash = p.cash, rep = r.ship(p).rep;
    p.node = guilds[1].id;
    type Desk = { t: string; actions: { value: number; disabled?: boolean }[]; done?: { title: string; bad?: boolean; lines: string[] } };
    let told: Desk['done'][] = [], n = 0;
    const visit = () => { told = []; n = 0; run(r.landSquare(g, p, guilds[1]), x => { const d = x as unknown as Desk; if (d.t !== 'ss-desk') return true; if (d.done) { told.push(d.done); return { act: 0 }; } return n++ ? { act: 0 } : { submit: 0 }; }); };
    visit();
    expect(told).toHaveLength(1); expect(told[0]!.bad).toBe(true); expect(told[0]!.lines[1]).toContain('信還沒送到');
    expect(p.cash).toBe(cash); expect(r.ship(p).quests).toEqual([q]);
    // delivered: a player's quest is not handed in by itself — 提交任務 pays it, at any 行會
    run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(p, q.port!), () => 0);
    expect(r.ship(p).quests[0].done).toBe(true);
    const pays: { quiet?: boolean }[] = [];
    { const f = r.landSquare(g, p, guilds[1]); let st = f.next(); while (!st.done) { const x = st.value as { t: string; quiet?: boolean }; if (x.t === 'pay') pays.push(x); if (x.t === 'say') throw new Error('told on the map'); st = f.next((x.t === 'ss-desk' ? { act: 0 } : true) as never); } }
    expect(p.cash).toBe(cash); expect(r.ship(p).quests).toEqual([q]); expect(pays).toHaveLength(0);
    visit();
    expect(told).toHaveLength(1); expect(told[0]!.bad).toBeFalsy(); expect(told[0]!.title).toBe('任務完成');
    expect(p.cash).toBe(cash + q.reward);
    expect(r.ship(p).rep).toBe(rep + [5, 10, 20][q.star - 1]);
    expect(r.ship(p).quests).toEqual([]);
    // no quest in hand: the button is grey
    let off: boolean | undefined;
    run(r.landSquare(g, p, guilds[1]), x => { const d = x as unknown as Desk; if (d.t !== 'ss-desk') return true; off = d.actions.find(b => b.value === 3)?.disabled; return { act: 0 }; });
    expect(off).toBe(true);
  });

  it('a port is entered only by stopping on its square (the user 2026-12-08): sailed past nothing is asked; a 目的港 sailed past is come back to; the computers name their own and count their dice; more small events carry the ship into a port', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1;
    const asks = (f: Flow<unknown>) => run(f, () => 0).steps.filter(x => x.t === 'yesno');
    // every port with a way on: passed with squares left, the ship sails on unasked; one the lanes end at stops it
    let through = 0, ends = 0;
    for (const c of Object.keys(SS_PORTS).filter(k => SS_PORTS[k].region === '南洋' && k !== 'NJ')) {
      const at = node(g, c), back = r.routes(at)[0];
      p.node = at; ship.from = back.to; ship.path = [at]; ship.dest = at; ship.nav = undefined;
      const on = r.choices(p, at, back.to);
      const f = r.step(g, p, 3); let st = f.next(); const seen: string[] = [];
      while (!st.done) { seen.push((st.value as { t: string }).t); st = f.next(0 as never); }
      expect(seen, c).not.toContain('yesno');
      if (on.length) { through++; expect(st.value, c).toBe(3); expect(on.map(o => o.to), c).toContain(ship.dest); }
      else { ends++; expect(st.value, c).toBe(0); }
    }
    expect(through).toBeGreaterThan(5);
    // stopped on: entered, as ever
    let desks = 0;
    p.node = node(g, 'QZ');
    run(r.landSquare(g, p, g.board.nodes.find(n => n.id === p.node)!), x => { if (x.t === 'ss-desk') desks++; return 0; });
    expect(desks).toBeGreaterThan(0); expect(ship.ports).toContain('QZ');
    // the 目的港 sailed past: not entered, the navigation stays; before the next roll the ship turns round on its lane
    const mj = node(g, 'MJ'), came = r.routes(mj)[0];
    p.node = node(g, 'NJ'); ship.path = []; ship.dest = 0; ship.from = 0;
    run(r.turnNav(g, p, 'MJ'));
    p.node = mj; ship.from = came.to; ship.path = [mj]; ship.dest = mj;
    expect(asks(r.step(g, p, 2))).toEqual([]);
    expect(ship.nav).toBe('MJ'); expect(ship.dest).not.toBe(mj); expect(ship.path.length).toBeGreaterThan(0);
    const past = ship.path[0], far = ship.dest;
    p.node = past; ship.path.shift();
    run(r.course(g, p));
    expect(ship.dest).toBe(mj); expect(ship.path).toEqual([mj]); expect(ship.from).toBe(far); expect(ship.nav).toBe('MJ');
    // a 轉向卡 on it: the next roll is sailed as turned, the one after finds its way again
    r.turned(g, p);
    expect(ship.dest).toBe(far);
    run(r.course(g, p)); expect(ship.dest).toBe(far);
    run(r.course(g, p)); expect(ship.dest).toBe(mj);
    // a computer: its captain names a port before the roll and the lane is taken; the port stays its aim until entered
    const c = g.players[1], cs = r.ship(c);
    c.placed = true; c.whoPlays = 2; c.node = node(g, 'NJ'); cs.path = []; cs.dest = 0;
    run(r.course(g, c));
    const aim = cs.nav!;
    expect(SS_PORTS[aim]).toBeTruthy(); expect(aim).not.toBe('NJ'); expect(cs.path.length).toBeGreaterThan(0);
    c.node = cs.path[0]; cs.path.shift();
    for (let i = 0; i < 5; i++) { run(r.course(g, c)); expect(cs.nav).toBe(aim); }
    run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(c, aim), () => 0);
    expect(cs.nav).toBeUndefined();
    // …its dice: the number likeliest to end right on the port (one die three squares off; two dice seven off)
    const far2 = Object.keys(SS_PORTS).filter(k => k !== 'NJ').map(k => ({ k, lane: r.routes(node(g, k)).find(w => w.path.length >= 12) })).find(x => x.lane)!;
    const port2 = far2.k, lane = far2.lane!;
    const sq = (k: number) => lane.path[k - 1];   // k squares from the port
    cs.supplies = 0; cs.quests = [{ kind: 'find', star: 1, grade: 'D', reward: 1, due: g.daysElapsed + 99 }];   // (nothing on the lane worth a stop)
    for (const [sail, off, want] of [[2, 3, 1], [2, 7, 2], [2, 11, 3], [1, 7, 2], [0, 5, 1]] as const) {
      cs.sail = sail; cs.nav = port2; c.node = sq(off); cs.path = []; cs.dest = 0; c.dice = 0;
      run(r.rollDice(g, c));
      expect(cs.dest, `${sail} ${off}`).toBe(node(g, port2)); expect(c.dice, `${sail} ${off}`).toBe(want);
    }
    // …and its 遙控骰子: used when the port lies one to six squares off, for exactly that many
    const remote = () => (g.tools as unknown as { remoteDice: number }).remoteDice;
    cs.nav = port2; c.node = sq(4); cs.path = []; cs.dest = 0; c.tools[7] = 1;
    let used = false;
    { const f = r.aiTools(g, c); let st = f.next(); while (!st.done) st = f.next(true as never); used = st.value; }
    expect(used).toBe(true); expect(remote()).toBe(4); expect(c.tools[7]).toBe(0);
    (g.tools as unknown as { remoteDice: number; pending: string }).remoteDice = 0; (g.tools as unknown as { pending: string }).pending = 'none';
    cs.nav = port2; c.node = sq(8); cs.path = []; cs.dest = 0; c.tools[7] = 1;
    { const f = r.aiTools(g, c); let st = f.next(); while (!st.done) st = f.next(true as never); used = st.value; }
    expect(used).toBe(false); expect(c.tools[7]).toBe(1);
    // four of the small events: straight to the port ahead
    const which = (w: string) => SS_MOVES.filter(m => m.effect.t === 'port' && m.effect.which === w).map(m => m.id);
    expect(which('ahead')).toEqual(['ss-m-current1', 'ss-m-wind3', 'ss-m-p30', 'ss-m-ahead', 'ss-m-tow', 'ss-m-tide']);
    expect(which('sea')).toEqual(['ss-m-weed', 'ss-m-giveway']); expect(which('ahead2')).toEqual(['ss-m-skip', 'ss-m-race']);
    // …and over the whole chart (the user 2026-12-08: 「全圖隨機傳送已解鎖海域的港口」)
    expect(which('world')).toEqual(['ss-m-convoy', 'ss-m-fog', 'ss-m-storm', 'ss-m-lost', 'ss-m-drift', 'ss-m-envoy', 'ss-m-chase']);
    // fewer on and back (the user 2026-12-08: 「多一些港口傳送的事件吧 少一些 前進或是後退的事件」)
    expect(SS_MOVES.filter(m => m.effect.t === 'port')).toHaveLength(18); expect(SS_MOVES.filter(m => m.effect.t === 'fwd' || m.effect.t === 'back')).toHaveLength(3);
    // the new ones show the picture of an event that has one
    for (const m of SS_MOVES) if (m.pic) expect(SS_MOVES.some(x => x.id === m.pic && !x.pic), m.id).toBe(true);
  });

  it('a port a 行會 quest names is offered in passing (the user 2026-12-08): a letter for it, a 運貨 to it, boxes a quest still wants sold there — any other port is sailed past; a computer goes in', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1;
    const port = Object.keys(SS_PORTS).find(c => SS_PORTS[c].region === '南洋' && c !== 'NJ' && r.choices(p, node(g, c), r.routes(node(g, c))[0].to).length > 0)!;
    const at = node(g, port), back = r.routes(at)[0].to, good = r.forSale(port)[0], name = SS_PORTS[port].name;
    const other = Object.keys(SS_PORTS).find(c => SS_PORTS[c].region === '南洋' && c !== 'NJ' && c !== port && !r.forSale(c).includes(good))!;
    const pass = (answer: unknown) => {
      p.node = at; ship.from = back; ship.path = [at]; ship.dest = at;
      const f = r.step(g, p, 3); let st = f.next(); const asked: string[] = [];
      while (!st.done) { const v = st.value as { t: string; kind?: string; text?: string }; if (v.t === 'yesno') asked.push(`${v.kind}:${v.text}`); st = f.next((v.t === 'yesno' ? answer : 0) as never); }
      return { asked, left: st.value };
    };
    const due = g.daysElapsed + 30;
    // no quest: sailed past
    ship.quests = [];
    expect(r.questPort(p, port)).toBe(''); expect(pass(true)).toEqual({ asked: [], left: 3 });
    // a letter for it: asked; yes ends the roll there, no sails on
    ship.quests = [{ kind: 'letter', star: 1, port, reward: 1, due }];
    expect(pass(true)).toEqual({ asked: [`sea-enter:到達${name}港（送信任務），是否進港？`], left: 0 });
    expect(ship.dest).toBe(at); expect(ship.path).toEqual([]);
    expect(pass(false).left).toBe(3);
    expect(r.questPort(p, other)).toBe('');
    // delivered: no more
    ship.quests[0].done = true;
    expect(pass(true).asked).toEqual([]);
    // a 運貨 to it, with its boxes or short of them
    ship.quests = [{ kind: 'haul', star: 1, good: '茶葉', n: 3, port, reward: 1, due }]; ship.cargo = { 茶葉: 3 };
    expect(pass(true).asked[0]).toContain('運貨任務');
    // boxes a quest still wants, sold here: asked until they are aboard
    ship.quests = [{ kind: 'cargo', star: 1, good, n: 3, reward: 1, due }]; ship.cargo = {};
    expect(pass(true).asked[0]).toContain(`任務要的${good}在這裡買`);
    ship.cargo = { [good]: 3 };
    expect(pass(true).asked).toEqual([]);
    ship.quests = [{ kind: 'haul', star: 1, good, n: 3, port: other, reward: 1, due }]; ship.cargo = { [good]: 1 };
    expect(pass(true).asked[0]).toContain('在這裡買');
    // the 目的港's words say so
    p.node = back; ship.path = []; ship.dest = 0; ship.quests = [{ kind: 'letter', star: 1, port, reward: 1, due }]; ship.cargo = {};
    expect(run(r.turnNav(g, p, port)).steps.map(x => String(x.text ?? '')).join()).toContain('路過就會問要不要進港');
    // a computer goes in unasked, and does not count its dice (or spend a 遙控骰子) for such a port
    const c = g.players[1], cs = r.ship(c);
    c.placed = true; c.whoPlays = 2; cs.quests = [{ kind: 'letter', star: 1, port, reward: 1, due }];
    c.node = at; cs.from = back; cs.path = [at]; cs.dest = at;
    const f = r.step(g, c, 3); let st = f.next(); while (!st.done) st = f.next(undefined as never);
    expect(st.value).toBe(0); expect(cs.dest).toBe(at);
    const sq = r.routes(at)[0].path[1];
    c.node = sq; cs.path = []; cs.dest = 0; cs.nav = port; c.tools[7] = 1;
    { const t = r.aiTools(g, c); let x = t.next(); while (!x.done) x = t.next(true as never); expect(x.value).toBe(false); }
    expect(c.tools[7]).toBe(1);
  });

  it('computers build a mix on their villages and take a 船商渡口\'s boat to the port they are making for (the user 2026-12-08)', () => {
    const g = newGame(8), r = rules(g), c = g.players[1], cs = r.ship(c);
    for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
    // what to build: the kind it has fewest of — three villages, one of each; six, two of each; every captain the same
    for (const q of g.players) {
      r.s.villages = {};
      const built: string[] = [];
      for (let id = 0; id < 6; id++) { const k = r.captain.villageKind(q, id); built.push(k); r.s.villages[id] = { n: 1, owner: q.id, kind: k, lv: 1 }; }
      expect([...built.slice(0, 3)].sort(), String(q.id)).toEqual(['coach', 'mall', 'resort']);
      expect([...built.slice(3)].sort(), String(q.id)).toEqual(['coach', 'mall', 'resort']);
      expect(r.captain.villageKind(q, 2)).toBe(r.captain.villageKind(q, 2));
    }
    r.s.villages = {};
    // a 船商渡口 of somebody else's stopped on: the boat taken to its 目的港, the fare paid in cash to the 村長, the port entered
    const vsq = g.board.nodes.find(n => (g.board.seaKeys?.[n.id] ?? '').startsWith('V') && r.regionOf.get(n.id) === '南洋')!;
    const id = Number(g.board.seaKeys![vsq.id].slice(1)), boss = g.players[2];
    r.s.villages[id] = { n: 1, owner: boss.id, kind: 'coach', lv: 1 };
    const ports = r.coachPorts(id, vsq.id), far = ports[ports.length - 1];
    expect(ports.length).toBeGreaterThan(3); expect(far.steps).toBeGreaterThan(2);
    const stop = () => run(r.landSquare(g, c, vsq), () => undefined).steps;
    c.node = vsq.id; c.cash = 1e5; boss.cash = 0; cs.nav = far.code; cs.supplies = 0; cs.cargo = {}; cs.ports = [];
    const said = stop().filter(x => x.t === 'say').map(x => String(x.text)).join();
    expect(said).toContain(`坐船商渡口的船去${SS_PORTS[far.code].name}港`);
    expect(c.node).toBe(far.node); expect(c.cash).toBeLessThanOrEqual(1e5 - far.fee); expect(boss.cash).toBe(far.fee);
    expect(cs.ports).toContain(far.code); expect(cs.nav).toBeUndefined();
    // no 目的港, or a fare it cannot spare: it must ride all the same (the user 2026-12-08: 「只要對手 踩進去 就必須讓他們選一個
    // 想去的地方收費」) — the nearest port, the least paid
    const near = ports[0];
    c.node = vsq.id; cs.nav = undefined; c.cash = 1e5; boss.cash = 0;
    stop(); expect(c.node).toBe(near.node); expect(boss.cash).toBe(near.fee);
    c.node = vsq.id; cs.nav = far.code; c.cash = far.fee + 100; boss.cash = 0;
    stop(); expect(c.node).toBe(near.node); expect(boss.cash).toBe(near.fee);
    // cash that pays no port: not sent, nothing paid
    c.node = vsq.id; c.cash = near.fee - 1; boss.cash = 0;
    expect(stop().some(x => x.t === 'say' && String(x.text).includes('送不了'))).toBe(true);
    expect(c.node).toBe(vsq.id); expect(c.cash).toBe(near.fee - 1); expect(boss.cash).toBe(0);
    // its own: free
    r.s.villages[id] = { n: 1, owner: c.id, kind: 'coach', lv: 3 };
    c.cash = 500; cs.nav = far.code; cs.ports = [];
    stop(); expect(c.node).toBe(far.node); expect(cs.ports).toContain(far.code);
  });

  it('nobody goes bankrupt on a village (the user 2026-12-08): a 度假村\'s or a 購物中心\'s bill takes the cash, the deposit and — as a debt until the next port — what the cargo is worth at half price; what is still short is let off', () => {
    const g = newGame(8), r = rules(g), [p, q] = g.players, ship = r.ship(p);
    for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
    const vsq = g.board.nodes.find(n => (g.board.seaKeys?.[n.id] ?? '').startsWith('V') && r.regionOf.get(n.id) === '南洋')!;
    const id = Number(g.board.seaKeys![vsq.id].slice(1)), tea = SS_GOODS.find(x => x.name === '茶葉')!, half = Math.round(tea.price * 0.5);
    const stop = () => run(r.landSquare(g, p, vsq), () => undefined).steps.filter(x => x.t === 'say').map(x => String(x.text)).join('|');
    // a 度假村 of the top level: 500 in cash, 300 in the bank, two boxes — the money goes, the boxes' half price is owed
    // (the cash below zero, the boxes still aboard until the next port: `raise`), the rest is let off
    r.s.villages[id] = { n: 1, owner: q.id, kind: 'resort', lv: 3 };
    p.node = vsq.id; p.cash = 500; p.bank = 300; ship.cargo = { 茶葉: 2 }; ship.paid = { 茶葉: tea.price * 2 }; ship.supplies = 0; ship.rest = 0;
    expect(r.means(p)).toBe(800 + half * 2);
    let had = q.cash, said = stop();
    expect(p.bankrupt).toBeFalsy(); expect(g.over).toBeFalsy();
    expect(p.cash).toBe(-half * 2); expect(p.bank).toBe(0); expect(ship.cargo.茶葉).toBe(2); expect(q.cash).toBe(had + 800 + half * 2);
    expect(said).toContain('先欠著'); expect(r.means(p)).toBe(0); expect(r.inDebt(g, p)).toBe(true);
    expect(said).toContain(`只收到 ${(800 + half * 2).toLocaleString('en-US')} 元`); expect(said).toContain('免了');
    // nothing at all: nothing paid, still in the game
    ship.rest = 0; had = q.cash; said = stop();
    expect(p.bankrupt).toBeFalsy(); expect(q.cash).toBe(had); expect(said).toContain('只收到 0 元');
    // enough: the whole bill, nothing said of letting off
    ship.rest = 0; p.cash = 1e5; had = q.cash; said = stop();
    expect(q.cash - had).toBeGreaterThanOrEqual(10000); expect(said).not.toContain('免了');
    // a 購物中心: the same; short of its bill no box is thrown in
    r.s.villages[id] = { n: 1, owner: q.id, kind: 'mall', lv: 3 };
    ship.rest = 0; p.cash = 100; p.bank = 0; ship.cargo = {}; ship.paid = {}; ship.deck = [];
    had = q.cash; said = stop();
    expect(p.bankrupt).toBeFalsy(); expect(p.cash).toBe(0); expect(q.cash).toBe(had + 100); expect(said).toContain('免了'); expect(ship.cargo).toEqual({});
  });

  it('every square of the chart says what it is when tapped (the user 2026-12-08): its name, then what it does — the 造船廠 without the city yard\'s words', () => {
    const g = newGame(8), r = rules(g);
    const kinds = new Map<string, string[]>();
    for (const n of g.board.nodes) {
      const key = g.board.seaKeys?.[n.id] ?? '', sp = g.board.specials?.[n.id] ?? '';
      const kind = key.startsWith('V') ? 'V' : r.code.get(n.id) ? 'station' : sp || `e${n.event}`;
      const note = r.squareNote(g, n);
      if (kind === 'e0') { expect(note, String(n.id)).toBeUndefined(); continue; }   // (open water: nothing to say)
      expect(note?.length, `${kind} ${n.id}`).toBeGreaterThanOrEqual(kind === 'V' ? 1 : 2);
      for (const l of note!) expect(l.length, l).toBeLessThanOrEqual(16);   // (the box's panel: a line each)
      if (!kinds.has(kind)) kinds.set(kind, note!);
    }
    expect(kinds.get('yard')).toEqual(['造船廠', '停留可升級船', '貨倉、帆、媽祖像']);
    expect(kinds.get('quest')![0]).toBe('行會'); expect(kinds.get('academy')![0]).toBe('學院'); expect(kinds.get('seagame')![0]).toBe('小遊戲');
    expect(kinds.get('encounter')![0]).toBe('遭遇'); expect(kinds.get('move')![0]).toBe('小事件'); expect(kinds.get('e2')![0]).toBe('塘報');
    expect(kinds.get('e14')![0]).toBe('錢莊'); expect(kinds.get('e15')![0]).toBe('道具店'); expect(kinds.get('e11')).toEqual(['點券30', '停留得點券 30']);
    // a port by its name, its sea and what it sells; the gates by what they ask; a village by its 村長 and what he built
    const port = Object.keys(SS_PORTS).find(c => SS_PORTS[c].region === '南洋' && c !== 'NJ')!;
    const pn = r.squareNote(g, g.node(node(g, port)))!;
    expect(pn[0]).toBe(`${SS_PORTS[port].name}港（南洋）`); expect(pn[1]).toBe(`特產：${r.goods[port].join('、')}`); expect(pn[2]).toBe('停在這一格才進港');
    expect(r.squareNote(g, g.node(node(g, 'NJ')))![0]).toBe('南京港（南洋）');
    const g1 = g.node(node(g, 'G1'));
    expect(r.squareNote(g, g1)).toEqual(['西洋關', '要買西洋文書', `${SS_PASSES.西洋.price.toLocaleString('en-US')} 元・聲望 ${SS_PASSES.西洋.rep}`, '路過就能辦']);
    r.s.open.push('西洋');
    expect(r.squareNote(g, g1)).toEqual(['西洋關', '西洋已經開放']);
    expect(r.squareNote(g, g.node(node(g, 'G5')))![0]).toBe('長崎關');
    expect(r.squareNote(g, g.node(node(g, 'BJ')))).toEqual(['補給島', '路過或停留可買補給']);
    const vsq = g.board.nodes.find(n => g.board.seaKeys?.[n.id] === 'V2')!;
    expect(r.squareNote(g, vsq)).toEqual(['未知村莊']); expect(r.villageName(2)).toBe('未知村莊');
    r.s.villages[2] = { n: 1, owner: 1, kind: 'mall', lv: 2 };
    expect(r.squareNote(g, vsq)).toEqual([`${SS_DISCOVERIES[2].name}村`, `村長 ${g.name(1)}`, '購物中心 2 級']); expect(r.villageName(2)).toBe('中華鱟村');
    r.s.villages[2] = { n: 1, owner: 1 };
    expect(r.squareNote(g, vsq)).toEqual(['中華鱟村', `村長 ${g.name(1)}`]);   // (nothing built: nothing more)
  });

  it('目的港 (the user 2026-12-08): the chart\'s port chosen, the ship takes the shortest way by itself — no course asked, other ports passed unasked, the port itself entered; reached or taken off, it is over', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1; p.node = node(g, 'NJ');
    // the chart's marks: the ports of the seas already open, once each, and the gates seen from them (shut ones told) —
    // a sea not opened yet shows nothing (the user 2026-12-08: 「沒解鎖的地圖，不要有標誌」)
    const marks = r.chartMarks(p), portsOf = (...seas: string[]) => Object.keys(SS_PORTS).filter(c => seas.includes(SS_PORTS[c].region)).sort();
    expect(marks.filter(m => m.kind === 'port').map(m => m.code).sort()).toEqual(portsOf('南洋'));
    expect(marks.filter(m => m.kind === 'gate').map(m => m.code)).toContain('G1');
    expect(marks.filter(m => m.kind === 'gate').map(m => m.code)).not.toContain('G3');
    expect(marks.find(m => m.code === 'G1')!.shut).toBe(true);
    r.s.open.push('西洋');
    expect(r.chartMarks(p).filter(m => m.kind === 'port').map(m => m.code).sort()).toEqual(portsOf('南洋', '西洋'));
    expect(r.chartMarks(p).find(m => m.code === 'G1')!.shut).toBeUndefined();
    r.s.open.pop();
    // what cannot be one: where the ship lies, a port of a sea still shut, no port at all
    expect(r.navOff(p, 'NJ')).toContain('已經在'); expect(r.navOff(p, 'GL')).toContain('西洋還沒解鎖'); expect(r.navOff(p, 'G1')).toBe('只能選港口');
    expect(r.navOff(p, 'MJ')).toBe('');
    // the way: one of the lanes from here, its squares in all, ending on the port
    const nav = r.navWay(p, p.node, 'MJ')!;
    expect(r.choices(p, p.node, 0)).toContainEqual(nav.way);
    expect(nav.nodes.length).toBe(nav.steps); expect(nav.nodes[nav.nodes.length - 1]).toBe(node(g, 'MJ'));
    expect(nav.nodes.slice(0, nav.way.path.length)).toEqual(nav.way.path);
    // set at the turn menu: the lane is taken at once; a refusal sets nothing
    const say = (f: Flow<unknown>) => run(f).steps.filter(x => x.t === 'say').map(x => String(x.text)).join();
    expect(say(r.turnNav(g, p, 'GL'))).toContain('還沒解鎖'); expect(ship.nav).toBeUndefined();
    expect(say(r.turnNav(g, p, 'MJ'))).toContain(`目的港：滿剌加港，還有 ${nav.steps} 格`);
    expect(ship.nav).toBe('MJ'); expect(ship.path).toEqual(nav.way.path); expect(ship.dest).toBe(nav.way.to);
    // on a port that is not it, passing by: nothing asked, the next lane taken by itself
    const stops = nav.nodes.filter(n => r.isStation(n)), mid = stops[0];
    expect(stops.length).toBeGreaterThan(1);
    p.node = mid; ship.from = node(g, 'NJ'); ship.path = [mid];
    const pass = run(r.step(g, p, 3));
    expect(pass.steps.filter(x => x.t === 'yesno' || x.t === 'ss-course')).toEqual([]);
    expect(ship.nav).toBe('MJ'); expect(ship.dest).toBe(stops[1]); expect(ship.path[0]).toBe(nav.nodes[nav.nodes.indexOf(mid) + 1]);
    // the roll from a station: no course screen either
    ship.path = []; ship.dest = 0;
    expect(run(r.rollDice(g, p)).steps.filter(x => x.t === 'ss-course')).toEqual([]);
    expect(ship.dest).toBe(stops[1]);
    // the port itself, passing by: not entered either (only by stopping on it); landed on, the navigation is over
    const last = node(g, 'MJ');
    p.node = last; ship.from = stops[stops.length - 2]; ship.path = [last];
    const f = r.step(g, p, 4); let st = f.next(); while (!st.done) st = f.next(true as never);
    expect(st.value).toBe(4); expect(ship.dest).not.toBe(last); expect(ship.nav).toBe('MJ');
    run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(p, 'MJ'), () => 0);
    expect(ship.nav).toBeUndefined();
    // taken off on the chart before it is reached: asked again as ever
    p.node = node(g, 'NJ'); ship.path = []; ship.dest = 0; ship.from = 0;
    run(r.turnNav(g, p, 'MJ')); expect(ship.nav).toBe('MJ');
    expect(say(r.turnNav(g, p, ''))).toContain('取消了去滿剌加港的導航'); expect(ship.nav).toBeUndefined();
    p.node = mid; ship.from = node(g, 'NJ'); ship.path = [mid];
    expect(run(r.step(g, p, 3), () => false).steps.some(x => x.t === 'yesno')).toBe(false);
    // a way that shuts: the navigation ends, told
    p.node = node(g, 'NJ'); ship.path = []; ship.nav = 'GL';
    expect(say(r.rollDice(g, p))).toContain('導航取消了'); expect(ship.nav).toBeUndefined();
    // a sea opened: its ports can be sailed for; the save keeps the 目的港
    r.s.open.push('西洋');
    expect(r.navOff(p, 'GL')).toBe('');
    run(r.turnNav(g, p, 'GL'));
    const g2 = loadGame(JSON.parse(JSON.stringify(saveGame(g))), parseBoard(raw));
    expect(rules(g2).ship(g2.players[0]).nav).toBe('GL');
  });

  it('every port of a sea entered — by whichever ships — its clouds are gone whole, before the next gate is opened (the user 2026-12-08)', () => {
    const g = newGame(8, true), r = rules(g), [p, q] = g.players;
    for (const x of [p, q]) { x.placed = true; x.whoPlays = 1; }
    const south = Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === '南洋');
    const visit = (x: typeof p, c: string) => run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(x, c), () => 0).steps.filter(s => s.t === 'say').map(s => String(s.text)).join();
    south.slice(0, -1).forEach((c, i) => { expect(visit(i % 2 ? p : q, c)).not.toContain('雲散開了'); });
    expect(r.s.lit).not.toContain('南洋'); expect(r.s.open).toEqual([]);
    expect(visit(p, south[south.length - 1])).toContain('南洋的港口都到過了，整片海域的雲散開了');
    expect(r.s.lit).toContain('南洋');
    // told once
    expect(visit(q, south[0])).not.toContain('雲散開了');
  });

  it('運貨 (the user 2026-12-08): the 行會 puts its boxes aboard when the hold has room, carried into the port named the quest is done and paid at any 行會; boxes missing are bought again, or paid for', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1; p.cash = 1e5; p.bank = 0; ship.rep = 50;
    const gd = g.board.nodes.find(n => g.board.specials?.[n.id] === 'quest' && r.regionOf.get(n.id) === '南洋')!;
    const draw = (k: string) => (r as unknown as { drawQuest: (n: number, k: string) => { kind: string; star: number; good: string; n: number; port?: string; reward: number } }).drawQuest(gd.id, k);
    // drawn: a good of this sea, to a port of this sea / the next / the one after by its star that does not sell it, never home
    for (let i = 0; i < 80; i++) {
      const q = draw('haul'), reg = ['南洋', '西洋', '西域'][q.star - 1];
      expect(q.kind).toBe('haul'); expect(SS_PORTS[q.port!].region).toBe(reg); expect(q.port).not.toBe('NJ');
      expect(r.forSale(q.port!)).not.toContain(q.good); expect(SS_GOODS.find(x => x.name === q.good)!.region).toBe('南洋');
      expect(q.n).toBeGreaterThanOrEqual(2); expect(q.n).toBeLessThanOrEqual(5);
    }
    // 採購: twice the star's reward, half again its 聲望
    for (let i = 0; i < 80; i++) {
      const q = draw('cargo'), st = SS_QUEST_STARS[q.star - 1];
      expect(q.reward).toBeGreaterThanOrEqual(st.reward[0] * 2); expect(q.reward).toBeLessThanOrEqual(st.reward[1] * 2);
      expect(r.questRep(q as never)).toBe([8, 15, 30][q.star - 1]);
    }
    expect(r.questTitle({ kind: 'cargo', star: 1, good: '葛布', n: 4, reward: 1, due: 1 })).toBe('採購 4 箱葛布');
    expect(r.questTitle({ kind: 'haul', star: 1, good: '葛布', n: 4, port: 'SM', reward: 1, due: 1 })).toBe('運 4 箱葛布到蘇門答剌');
    type Card = { tag: string; kind: string; title: string; off?: string; how: string };
    type Desk = { t: string; quests?: Card[]; done?: { title: string; bad?: boolean; lines: string[] } };
    // no room: the 行會 says so in a window (「你的船艙不夠，沒辦法接此任務」), nothing is taken
    p.node = gd.id; ship.supplies = ship.hold; ship.cargo = {};
    leaveOut(g, 0);
    let told: Desk['done'][] = [], cards: Card[] = [], n = 0;
    run(r.landSquare(g, p, gd), x => { const d = x as unknown as Desk; if (d.t !== 'ss-desk') return true; if (d.done) { told.push(d.done); return { act: 0 }; } if (!n) cards = d.quests!; return n++ ? { act: 0 } : { take: 0 }; });
    expect(cards.map(c => c.kind)).toEqual(['haul', 'cargo', 'find']);
    expect(cards[0].off).toContain('船艙不夠');
    expect(told).toHaveLength(1); expect(told[0]!.bad).toBe(true); expect(told[0]!.lines.join()).toContain('您的船艙不夠，沒辦法接此任務');
    expect(ship.quests).toEqual([]); expect(ship.cargo).toEqual({});
    // with room: the boxes are aboard, for nothing
    ship.supplies = 2; told = []; n = 0;
    leaveOut(g, 0);
    run(r.landSquare(g, p, gd), x => { const d = x as unknown as Desk; if (d.t !== 'ss-desk') return true; if (d.done) { told.push(d.done); return { act: 0 }; } if (!n) cards = d.quests!; return n++ ? { act: 0 } : { take: 0 }; });
    expect(cards[0].off).toBeUndefined(); expect(told).toEqual([]);
    const q = ship.quests[0];
    expect(q.kind).toBe('haul'); expect(ship.cargo).toEqual({ [q.good!]: q.n }); expect(ship.paid[q.good!]).toBe(0); expect(p.cash).toBe(1e5);
    expect(r.questBoxes(ship, q.good!)).toBe(q.n);
    const visit = (c: string) => run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(p, c), () => 0).steps.filter(x => x.t === 'say').map(x => String(x.text));
    // a box sold on the way (全部賣出 leaves the quest's boxes; one by one they can be sold): the port does not take the rest
    const other = Object.keys(SS_PORTS).find(c => c !== q.port && c !== 'NJ' && r.sellPrice(c, q.good!) > 0 && !r.forSale(c).includes(q.good!))!;
    { let k = 0; run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(p, other), x => (x.t === 'ss-desk' ? (k++ ? 0 : { sellAll: true }) : true)); }
    expect(ship.cargo[q.good!]).toBe(q.n);
    { let k = 0; run((r as unknown as { portVisit: (p: unknown, c: string) => Flow }).portVisit(p, other), x => (x.t === 'ss-desk' ? (k++ ? 0 : { sell: q.good!, n: 1 }) : true)); }
    expect(ship.cargo[q.good!]).toBe(q.n! - 1);
    expect(visit(q.port!).join()).toContain(`船上只有 ${q.n! - 1} 箱`);
    expect(q.done).toBeFalsy(); expect(ship.cargo[q.good!]).toBe(q.n! - 1);
    expect(r.questLacks(p, q)).toContain('貨還沒送到');
    // bought again: delivered, the boxes off the ship; paid at any 行會 — the reward, no cost paid back
    ship.cargo[q.good!] = q.n! + 1; ship.paid[q.good!] = 999;
    expect(visit(q.port!).join()).toContain('到任何一個行會領賞');
    expect(q.done).toBe(true); expect(ship.cargo[q.good!]).toBe(1); expect(r.questBoxes(ship, q.good!)).toBe(0);
    const cash = p.cash, rp = ship.rep;
    told = []; n = 0;
    run(r.landSquare(g, p, gd), x => { const d = x as unknown as Desk; if (d.t !== 'ss-desk') return true; if (d.done) { told.push(d.done); return { act: 0 }; } return n++ ? { act: 0 } : { submit: 0 }; });
    expect(told[0]!.title).toBe('任務完成'); expect(p.cash).toBe(cash + q.reward); expect(ship.rep).toBe(rp + [5, 10, 20][q.star - 1]); expect(ship.quests).toEqual([]);
    // out of time, not delivered: the boxes still aboard go back, each one missing is paid at twice its list price — as far as the money goes
    const price = SS_GOODS.find(x => x.name === '茶葉')!.price;
    const late = () => { const f = r.turnHold(g, p); let st = f.next(); const said: string[] = []; while (!st.done) { const v = st.value as { t: string; text?: string }; if (v.t === 'say') said.push(v.text!); st = f.next(true as never); } return said.join(); };
    ship.quests = [{ kind: 'haul', star: 1, good: '茶葉', n: 4, port: 'QZ', reward: 3000, due: g.daysElapsed - 1 }];
    ship.cargo = { 茶葉: 3 }; ship.paid = { 茶葉: 0 }; p.cash = 1e5; p.bank = 0; ship.rep = 50;
    expect(late()).toContain(`行會收回 3 箱茶葉，少了 1 箱，賠 ${(price * 2).toLocaleString('en-US')} 元`);
    expect(ship.quests).toEqual([]); expect(ship.cargo).toEqual({}); expect(p.cash).toBe(1e5 - price * 2); expect(ship.rep).toBe(45);
    ship.quests = [{ kind: 'haul', star: 1, good: '茶葉', n: 4, port: 'QZ', reward: 3000, due: g.daysElapsed - 1 }];
    p.cash = 500; p.bank = 300;
    late();
    expect(p.cash + p.bank).toBe(0); expect(p.bankrupt).toBeFalsy();
    // delivered and not yet paid: it does not run out
    ship.quests = [{ kind: 'haul', star: 1, good: '茶葉', n: 4, port: 'QZ', reward: 3000, due: g.daysElapsed - 1, done: true }];
    late();
    expect(ship.quests).toHaveLength(1);
    // a computer takes it only with room for the boxes
    const c = g.players[1], cs = r.ship(c);
    c.placed = true; c.node = gd.id; cs.quests = []; cs.cargo = {}; cs.supplies = cs.hold;
    const offer = { kind: 'haul' as const, star: 1, good: '茶葉', n: 4, port: 'GZ', reward: 5000, due: g.daysElapsed + 30 };
    for (let i = 0; i < 20; i++) { const k = r.captain.quest(c, [offer, offer]); expect(k).toBe(-1); }
  });

  it('three quests at once, each with its own last day; a fourth only in the place of one given up (its 聲望 lost)', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1; p.cash = 1e5; ship.rep = 50;
    const gd = g.board.nodes.find(n => g.board.specials?.[n.id] === 'quest')!;
    p.node = gd.id;
    leaveOut(g, 1);
    type Desk = { t: string; say: string; quests: { tag: string; title: string }[]; questsMax: number };
    // all three of the board taken at one stop: the board is empty then
    const seen: number[][] = [];
    let n = 0;
    run(r.landSquare(g, p, gd), x => {
      const d = x as unknown as Desk;
      if (d.t === 'say') { if (!(x as { quiet?: boolean }).quiet) throw new Error('told on the map'); return true; }
      if (d.t !== 'ss-desk') return true;
      seen.push([d.quests.filter(c => c.tag === '手上的任務').length, d.quests.filter(c => c.tag !== '手上的任務').length]);
      expect(d.questsMax).toBe(3);
      return n++ < 3 ? { take: 0 } : { act: 0 };
    });
    expect(seen).toEqual([[0, 3], [1, 2], [2, 1], [3, 0]]);
    expect(ship.quests.map(q => q.kind)).toEqual(['letter', 'cargo', 'find']);
    expect(ship.rep).toBe(50);
    // a fourth: not without naming the one it replaces; with it, that one is gone and its 聲望 lost
    const [a, b, c] = ship.quests, lose = r.questRep(b);
    leaveOut(g, 1);
    n = 0;
    run(r.landSquare(g, p, gd), x => (x.t !== 'ss-desk' ? true : n++ === 0 ? { take: 0 } : n === 2 ? { take: 0, drop: 1 } : { act: 0 }));
    expect(ship.quests).toHaveLength(3);
    expect(ship.quests.slice(0, 2)).toEqual([a, c]);
    expect(ship.rep).toBe(50 - lose);
    // each by its own day: the one past it goes (its 聲望 lost), the others stay
    const [x1, x2, x3] = ship.quests, rep = ship.rep;
    x1.due = g.daysElapsed + 9; x2.due = g.daysElapsed - 1; x3.due = g.daysElapsed + 9;
    const said: string[] = [];
    const f = r.turnHold(g, p); let st = f.next();
    while (!st.done) { const v = st.value as { t: string; text?: string }; if (v.t === 'say') said.push(v.text!); st = f.next(true as never); }
    expect(ship.quests).toEqual([x1, x3]);
    expect(ship.rep).toBe(Math.max(0, rep - [5, 10, 20][x2.star - 1]));
    expect(said.filter(t => t.includes('過期'))).toHaveLength(1);
    // a save from before: its one quest is the first of the three
    const old = structuredClone(r.saveState()) as unknown as { ships: { quest?: unknown; quests?: unknown }[] };
    old.ships[0].quest = x1; delete old.ships[0].quests;
    r.loadState(old);
    expect(r.ship(p).quests).toEqual([x1]);
  });

  it('提交任務 with a find quest: the 發現物 that fit are shown, the one picked pays its own 行會 price and the quest', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 0;
    const gd = g.board.nodes.find(n => g.board.specials?.[n.id] === 'quest')!;
    p.node = gd.id;
    r.ship(p).finds = [2, 23];   // D, S
    r.ship(p).quests = [{ kind: 'find', star: 3, grade: 'A', reward: 30000, due: g.daysElapsed + 50 }];
    const seen: string[] = [];
    let lines: string[] = [];
    run(r.landSquare(g, p, gd), q => {
      if (q.t === 'say') throw new Error('told on the map');
      if (q.t !== 'ss-desk') return true;
      if (q.done) { seen.push('done'); lines = (q.done as { lines: string[] }).lines; return { act: 0 }; }
      if (q.findsTo) { seen.push(`finds ${(q.finds as { id: number }[]).map(x => x.id).join()}`); return { report: 23 }; }
      seen.push('quests');
      return seen.length === 1 ? { submit: 0 } : { act: 0 };
    });
    expect(seen).toEqual(['quests', 'finds 23', 'done', 'quests']);
    expect(lines).toHaveLength(4);
    expect(r.ship(p).finds).toEqual([2]);
    expect(r.ship(p).quests).toEqual([]);
    expect(p.cash).toBe(400000 + 30000);
    expect(r.ship(p).rep).toBe(10 + 20);
  });

  it('a 學院 takes the 發現物 aboard one by one: 聲望 and money by grade, once each', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 0;
    const ac = g.board.nodes.find(n => g.board.specials?.[n.id] === 'academy')!;
    p.node = ac.id;
    r.ship(p).finds = [0, 2, 23];   // C, D, S
    let n = 0, cards = 0;
    run(r.landSquare(g, p, ac), q => { if (q.t !== 'ss-desk') return true; if (!n) cards = (q.finds as unknown[]).length; return n++ === 0 ? { report: 23 } : n === 2 ? { reportAll: true } : { act: 0 }; });
    expect(cards).toBe(3);
    expect(r.ship(p).finds).toEqual([]);
    expect(r.ship(p).reported.map(x => x.id).sort((a, b) => a - b)).toEqual([0, 2, 23]);
    expect(r.ship(p).rep).toBe(50 + 15 + 10);
    expect(p.cash).toBe(100000 + 5000 + 2000);
  });

  it('a 沿岸村莊: a stop is a feast paid in 補給, the odds by the feasts it has had from anyone; the finder owns it', () => {
    const g = newGame(8, true), r = rules(g), [p, q] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const vnode = (id: number) => g.node(Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === `V${id}`)![0]));
    const rng = g.rng as unknown as { below: (n: number) => number };
    const yes = (q: Record<string, unknown>) => ({ act: (q.actions as { value: number }[] | undefined)?.some(x => x.value === 1) ? 1 : 0 });
    /** A stop, feasting when asked (or not): the screens but the question itself. */
    const stop = (pl: typeof p, id: number, feast = true) => { pl.node = vnode(id).id; return run(r.landSquare(g, pl, vnode(id)), feast ? yes : () => ({ act: 0 })).steps.filter(x => x.t === 'ss-desk' && !(x.actions as { value: number }[]).some(y => y.value === 1)); };
    // 金字塔 (S): three 補給 a feast; none aboard — the villagers take no notice and nothing counts
    expect(r.feastOdds(23, 1)).toBe(1); expect(r.feastOdds(23, 7)).toBe(60); expect(r.feastOdds(23, 20)).toBe(60); expect(r.feastOdds(2, 5)).toBe(80);
    // (the user 2026-12-08: 「C 改成 10% 40 80… B改成 10 20 40 50 60 70 75 75 A改成 1 10 20 30 50 60 60 70 S不變」; ids 3, 1, 10: a C, a B, an A)
    expect([3, 1, 10].map(i => SS_DISCOVERIES[i].grade)).toEqual(['C', 'B', 'A']);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => r.feastOdds(3, k))).toEqual([10, 40, 80, 80, 80, 80, 80, 80, 80]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => r.feastOdds(1, k))).toEqual([10, 20, 40, 50, 60, 70, 75, 75, 75]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => r.feastOdds(10, k))).toEqual([1, 10, 20, 30, 50, 60, 60, 70, 70]);
    r.ship(p).supplies = 2;
    expect(String(stop(p, 23)[0].say)).toContain('沒帶夠酒菜');
    expect(r.s.villages[23]?.n ?? 0).toBe(0);
    expect(r.ship(p).supplies).toBe(2);
    // feasts that find nothing: the count is the village's, whoever pays (the mood by the next feast's odds)
    rng.below = () => 99;
    r.ship(p).supplies = 9; r.ship(q).supplies = 9;
    // asked first: not feasting costs nothing and counts nothing
    expect(stop(p, 23, false)).toHaveLength(0);
    expect(r.s.villages[23]?.n ?? 0).toBe(0); expect(r.ship(p).supplies).toBe(9);
    expect(stop(p, 23)[0].mood).toEqual(['冷淡', 3]);
    stop(q, 23); stop(p, 23);
    expect(r.s.villages[23]).toEqual({ n: 3 });
    expect(r.ship(p).supplies).toBe(3); expect(r.ship(q).supplies).toBe(6);
    expect(r.villageState(23).mood).toBe('客氣');   // the fourth feast: 20 %
    // the village's own words, one for each of its odds, the last from then on
    expect(new Set([1, 2, 3, 4, 5, 6, 7].map(k => r.villageTalk(23, k))).size).toBe(7);
    expect(r.villageTalk(23, 99)).toBe(r.villageTalk(23, 7));
    // the fourth feast (20 %) hits for q: the find aboard, the village q's
    rng.below = () => 19;
    const repWas = r.ship(q).rep;
    const d = stop(q, 23)[0];
    expect(r.ship(q).rep).toBe(repWas + SS_VILLAGE_HEAD_REP);   // chosen 村長: 聲望 +10 (the user 2026-12-07)
    expect((d.finds as { id: number }[]).map(x => x.id)).toEqual([23]);
    expect(r.ship(q).finds).toEqual([23]);
    expect(r.villageState(23)).toEqual({ name: `${SS_DISCOVERIES[23].name}村`, head: g.name(q.id), owner: q.id });
    // the finder back on it: nothing; p on it: a box of the sea's goods pressed on him at its plain price, the money q's
    const sup = r.ship(q).supplies;
    stop(q, 23, false);   // (the 村長: asked whether to build, when the 補給 are there — not now)
    expect(r.ship(q).supplies).toBe(sup);
    expect(r.s.villages[23].kind).toBeUndefined();
    rng.below = () => 0;
    const good = SS_GOODS.filter(x => x.region === SS_DISCOVERIES[23].region && !x.rare)[0];
    const pc = p.cash, qc = q.cash;
    stop(p, 23);
    expect(r.ship(p).cargo[good.name]).toBe(1);
    expect(p.cash).toBe(pc - good.price); expect(q.cash).toBe(qc + good.price);
    // the hold full: the box rides on the deck and is sold at the next port entered (the 補給 aboard would take the
    // village now — asked first, and not taken here: all goes on as before)
    r.ship(p).supplies = r.ship(p).hold - 1;
    stop(p, 23, false);
    expect(r.ship(p).cargo[good.name]).toBe(2); expect(r.ship(p).deck).toEqual([good.name]);
    const ml = g.node(node(g, 'ML')); p.node = ml.id;
    run(r.landSquare(g, p, ml), () => ({ act: 0 }));
    expect(r.ship(p).cargo[good.name]).toBe(1); expect(r.ship(p).deck).toEqual([]);
    // short of cash: the deposit pays, like a toll
    p.cash = 10; p.bank = good.price + 500;
    const qc2 = q.cash;
    stop(p, 23, false);
    expect(r.ship(p).cargo[good.name]).toBe(2);
    expect(p.cash).toBe(0); expect(p.bank).toBe(510); expect(q.cash).toBe(qc2 + good.price);
    // cash and deposit short of the box: it is not sold — nobody goes bankrupt on a village (the user 2026-12-08), and
    // no goods are sold off to buy goods
    p.cash = 30; p.bank = 0;
    r.ship(p).cargo = { [good.name]: 4 }; r.ship(p).paid = { [good.name]: good.price * 4 }; r.ship(p).deck = [];
    const qc3 = q.cash;
    stop(p, 23, false);
    expect(p.bankrupt).toBe(false);
    expect(q.cash).toBe(qc3); expect(p.cash).toBe(30);
    expect(r.ship(p).cargo[good.name]).toBe(4);
    p.cash = 30; p.bank = 0; r.ship(p).cargo = {}; r.ship(p).paid = {};
    stop(p, 23, false);
    expect(p.bankrupt).toBe(false);
    expect(q.cash).toBe(qc3); expect(p.cash).toBe(30);
  });

  it('即時制 at sea (the user 2026-12-08: 「盛世起航 需要做派對模式和即時制模式的」): the clock runs the ships side by side — the same game at any frame rate; a silent human holds only their own lane, and a mini-game being played is not cut short', () => {
    const make = (humans: boolean[]) => {
      const g = new Game({ mapId: SEA_MAP, players: [0, 4, 9, 11].map(c => ({ character: c, human: true })), fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 8), seed: 21 }, parseBoard(JSON.parse(JSON.stringify(raw))));
      g.players.forEach((p, i) => { p.autopilot = !humans[i]; });
      return g;
    };
    // (a question asked off its player's own lane — the calendar's — is answered by the screen at once, ui/main.ts)
    const seen: string[] = [];
    const digest = (g: Game) => JSON.stringify([g.rng.seed, g.daysElapsed, g.players.map(p => [p.cash, p.bank, p.node, p.points, rules(g).ship(p).rep, rules(g).ship(p).supplies])]);
    const play = (g: Game, step: number, mins: number) => { const rt = new Realtime(g, { length: mins * 60_000 }), moves = [0, 0, 0, 0]; for (let t = 0; !g.over && t <= mins * 60_000 + 1000; t += step) for (const e of rt.advance(t)) { if (e.step.t === 'dice') moves[(e.step as { p: number }).p]++; if ('ask' in e.step && e.lane !== (e.step as { p: number }).p) { seen.push(`${e.lane}:${e.step.t}:${String((e.step as { title?: string; text?: string }).title ?? (e.step as { text?: string }).text ?? '').slice(0, 30)}`); rt.answer(e.id!, undefined as never); } } return moves; };
    const a = make([false, false, false, false]), b = make([false, false, false, false]);
    const moves = play(a, 250, 6); play(b, 1000, 6);
    expect(digest(a)).toBe(digest(b));
    expect(a.daysElapsed).toBeGreaterThanOrEqual(29);
    for (const n of moves) expect(n).toBeGreaterThan(20);
    // the time up: the richest wins (nobody is home in six minutes)
    expect(a.over).toMatchObject({ winner: [...a.players].sort((x, y) => a.wealth(y) - a.wealth(x))[0].id });
    // a human who never answers: their questions time out one by one, the others sail on
    const c = make([true, false, false, false]), mc = play(c, 250, 6);
    expect(seen).toEqual([]);
    expect(mc[0]).toBeGreaterThan(3); expect(mc[1]).toBeGreaterThan(20);
    // a mini-game on the screen is not cut at 30 seconds (it ends by itself; two minutes for one left standing)
    const d = make([true, false, false, false]), rt = new Realtime(d, { length: 0 });
    (d.rng as unknown as { below: (n: number) => number }).below = () => 0;
    const lane = (rt as unknown as { lanes: { p: number; flow: unknown; wake: number; started: number; moved: boolean; ask: unknown; deadline: number }[]; resume(l: unknown): void }).lanes[0];
    d.players[0].placed = true; d.players[0].whoPlays = 1;
    lane.flow = rules(d).miniGame(d.players[0], 'helm'); lane.wake = 0; lane.moved = true;
    (rt as unknown as { resume(l: unknown): void }).resume(lane);
    expect((lane.ask as { q: { t: string } }).q.t).toBe('ss-game');
    expect(lane.deadline).toBe(RT.game); expect(RT.game).toBeGreaterThan(RT.move * 3);
    expect(rt.limitOf(0)).toBeNull();
  });

  it('sailing alone (the user 2026-12-08: 「自己玩的時候 村莊建設 就只能建設渡口了」): one ship is a game; its 村長 is offered the 船商渡口 only, and a 改建卡 has nothing to turn it into', () => {
    const g = new Game({ mapId: SEA_MAP, players: [{ character: 6, human: true }], fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 2), seed: 8 }, parseBoard(raw));
    const r = rules(g), [p] = g.players;
    p.placed = true; p.whoPlays = 1;
    expect(r.alone).toBe(true); expect(r.buildKinds()).toEqual(['coach']);
    expect(rules(newGame()).alone).toBe(false); expect(rules(newGame()).buildKinds()).toEqual(['resort', 'mall', 'coach']);
    const vnode = g.node(Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === 'V2')![0]));
    r.s.villages[2] = { n: 1, owner: p.id };
    r.ship(p).supplies = 10; p.node = vnode.id;
    const st = run(r.landSquare(g, p, vnode), () => ({ act: 1 })).steps, d = st.find(x => x.t === 'ss-desk')!;
    expect((d.actions as { label: string }[]).map(x => x.label)).toEqual(['船商渡口', '先不建']);
    expect(String(d.say)).toContain('船商渡口');
    expect(r.villageState(2)).toMatchObject({ owner: p.id, kind: 'coach', lv: 1 });
    // the 改建卡 (card 7) on it: nothing else may stand there — the card is kept
    const used = run(r.cardEffect(g, p, 7, true)!, () => 0);
    expect(used.steps.some(x => x.t === 'say' && String(x.text).includes('改建卡用不上'))).toBe(true);
    expect(r.s.villages[2].kind).toBe('coach');
  });

  it('村莊建設 (the user 2026-12-07): the 村長 builds one of three on his village, only stopped on it — three levels, paid in 補給; a 度假村 lodges, a 購物中心 sells with a box thrown in, a 船商渡口 carries to a port for cash', () => {
    const g = newGame(8, true), r = rules(g), [p, q] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const vnode = (id: number) => g.node(Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === `V${id}`)![0]));
    const rng = g.rng as unknown as { below: (n: number) => number };
    const fresh = () => (r as unknown as { passed: Map<number, number> }).passed.clear();   // (a new roll)
    const land = (pl: typeof p, id: number, answer: (q: Record<string, unknown>) => unknown) => { fresh(); pl.node = vnode(id).id; return run(r.landSquare(g, pl, vnode(id)), answer).steps; };
    const act = (n: number) => () => ({ act: n });
    const desks = (st: Record<string, unknown>[]) => st.filter(x => x.t === 'ss-desk');
    const wheel = (st: Record<string, unknown>[]) => (st.find(x => x.t === 'fx' && x.kind === 'wheel')!.data as { value: number }).value;
    r.s.villages[2] = { n: 1, owner: q.id };
    // the 補給 short (money does not count — the user 2026-12-07: 「建設村莊應該用補給建設」): the villagers only wave
    q.cash = 500000; q.bank = 500000; r.ship(q).supplies = SS_VILLAGE_BUILD[0] - 1;
    expect(desks(land(q, 2, act(1)))).toHaveLength(0);
    expect(r.s.villages[2].kind).toBeUndefined();
    // on the village's own counter: the three, and not now — the second taken, a 購物中心
    r.ship(q).supplies = 10;
    const d = desks(land(q, 2, act(2)))[0];
    expect((d.actions as { label: string }[]).map(x => x.label)).toEqual(['度假村', '購物中心', '船商渡口', '先不建']);
    expect(r.villageState(2)).toMatchObject({ owner: q.id, kind: 'mall', lv: 1 });
    expect(r.ship(q).supplies).toBe(10 - SS_VILLAGE_BUILD[0]); expect(q.cash).toBe(500000); expect(q.bank).toBe(500000);
    expect(SS_VILLAGE_BUILD).toEqual([2, 3, 5]);
    // back on it: a level more, to the third; then nothing to ask
    expect((desks(land(q, 2, act(0)))[0].actions as { label: string }[]).map(x => x.label)).toEqual(['升到 2 級', '先不升級']);
    expect(r.s.villages[2].lv).toBe(1);
    // 聲望 only for the top level (the user 2026-12-07: 「升級到頂一個村莊 聲望加10 每升級一次 不加聲望」)
    const rep0 = r.ship(q).rep;
    land(q, 2, act(1)); expect(r.s.villages[2].lv).toBe(2); expect(r.ship(q).rep).toBe(rep0);
    land(q, 2, act(1)); expect(r.s.villages[2].lv).toBe(3); expect(r.ship(q).rep).toBe(rep0 + SS_VILLAGE_TOP_REP);
    expect(r.ship(q).supplies).toBe(10 - SS_VILLAGE_BUILD[0] - SS_VILLAGE_BUILD[1] - SS_VILLAGE_BUILD[2]);
    r.ship(q).supplies = 9;
    expect(desks(land(q, 2, act(1)))).toHaveLength(0); expect(r.ship(q).supplies).toBe(9);
    r.ship(q).supplies = 0;
    // p on q's 購物中心: the 消費 × the wheel's times to q, a box of the sea's goods thrown in — on the deck when the hold is full
    rng.below = () => 0;
    const good = SS_GOODS.filter(x => x.region === SS_DISCOVERIES[2].region && !x.rare)[0];
    p.cash = 100000;
    let qc = q.cash, times = wheel(land(p, 2, act(0)));
    expect(times).toBeGreaterThanOrEqual(1); expect(times).toBeLessThanOrEqual(6);
    expect(p.cash).toBe(100000 - SS_MALL_FEE[2] * times); expect(q.cash).toBe(qc + SS_MALL_FEE[2] * times);
    expect(r.ship(p).cargo[good.name]).toBe(1); expect(r.ship(p).deck).toEqual([]);
    r.ship(p).supplies = r.ship(p).hold - 1;
    land(p, 2, act(0));
    expect(r.ship(p).cargo[good.name]).toBe(2); expect(r.ship(p).deck).toEqual([good.name]);
    r.ship(p).supplies = 0; r.ship(p).deck = [];
    // a 度假村 (level 2): the 住宿費 × the wheel's days, and the days after the first sat out
    r.s.villages[23] = { n: 4, owner: q.id, kind: 'resort', lv: 2 };
    p.cash = 100000; qc = q.cash;
    const lodged = land(p, 23, act(0)), days = wheel(lodged);
    expect(days).toBeGreaterThanOrEqual(1); expect(days).toBeLessThanOrEqual(4);
    expect(p.cash).toBe(100000 - SS_RESORT_FEE[1] * days); expect(q.cash).toBe(qc + SS_RESORT_FEE[1] * days);
    // …inside the village, off the lane, as in the original's hotel (the user 2026-12-08): Player.hotel counts the days
    expect(p.hotel).toBe(days - 1 || 0x80); expect(g.offRoad(p)).toBe(true); expect(r.ship(p).rest ?? 0).toBe(0);
    expect(lodged.some(x => x.t === 'fx' && x.kind === 'enter-hotel')).toBe(true);
    expect(g.occupants(p.node)).not.toContain(p); expect(r.stayLabel()).toBe('住在度假村');
    // (a save from before that: the days sat out on the square)
    p.hotel = 0; r.ship(p).rest = 2;
    expect(run(r.turnHold(g, p)).value).toBe(true); expect(run(r.turnHold(g, p)).value).toBe(true);
    expect(run(r.turnHold(g, p)).value).toBe(false);
    // a 船商渡口: its own sea's ports at level 1, the seas beside it at 2 (only those ships may be in), every sea at 3
    r.s.villages[2] = { n: 1, owner: q.id, kind: 'coach', lv: 1 };
    const from = vnode(2).id, seas = () => [...new Set(r.coachPorts(2, from).map(o => SS_PORTS[o.code].region))].sort();
    expect(seas()).toEqual(['南洋']);
    expect(r.coachPorts(2, from).every(o => o.fee === o.steps * 300 && o.steps > 0)).toBe(true);
    r.s.villages[2].lv = 2;
    expect(seas()).toEqual(['南洋']);
    r.s.open.push('西洋', '西域');
    expect(seas()).toEqual(['南洋', '西洋'].sort());
    expect(r.coachPorts(2, from).every(o => o.fee === o.steps * 500)).toBe(true);
    r.s.villages[2].lv = 3; r.s.open.push('東非');
    expect(r.coachPorts(2, from)).toHaveLength(Object.keys(SS_PORTS).length);
    expect(r.coachPorts(2, from).every(o => o.fee === o.steps * 800)).toBe(true);
    // the ride (the user 2026-12-08: 「只要對手 踩進去 就必須讓他們選一個想去的地方收費」, 「點那裡就直接移動到哪裡 沒有反悔機會」):
    // anybody but the 村長 MUST ride — no 「不坐」 on the counter, no cancelling on the map, nothing asked after the tap;
    // cash only — a deposit does not pay it — so only the ports his cash pays glow; paid, the ship is set down in the
    // port and its call is made
    r.s.villages[2].lv = 1;
    const all = r.coachPorts(2, from).filter(o => o.code !== 'NJ'), far = all[all.length - 1], near = all[0], mid = all[1];
    expect(far.fee).toBeGreaterThan(mid.fee);
    const third = g.players[2];
    // (answers: the ports tapped in turn — 0 when they run out; `card`: a 免費卡 used or not; `frame`: whom a 嫁禍卡 names; the first desk after it is the port's own)
    const ride = (picks: number[], card = true, frame = -1) => (x: Record<string, unknown>) =>
      x.t === 'pick-node' ? picks.shift() ?? 0 : x.t === 'yesno' ? (x.kind === 'free-card' ? card : true)
        : x.t === 'choose' ? (String(x.title).includes('嫁禍') ? frame : -1) : x.kind === 'village' ? { act: 1 } : { act: 0 };
    const reset = (cash: number) => { p.cash = cash; p.bank = 999999; p.cards = []; p.hotel = 0; qc = q.cash; third.cash = 100000; r.ship(p).ports = []; };
    reset(far.fee - 1);
    let st = land(p, 2, ride([mid.node]));
    expect((desks(st)[0].actions as { label: string }[]).map(x => x.label)).toEqual(['選港口']);
    const pick = st.find(x => x.t === 'pick-node')!;
    expect(pick.cancellable).toBe(false);
    expect((pick.nodes as number[]).sort()).toEqual(r.coachPorts(2, from).filter(o => o.fee < far.fee).map(o => o.node).sort());
    expect(st.some(x => x.t === 'yesno' && x.kind === 'sea-coach')).toBe(false);   // (tapped: gone)
    expect(p.node).toBe(mid.node); expect(p.cash).toBe(far.fee - 1 - mid.fee); expect(q.cash).toBe(qc + mid.fee); expect(p.bank).toBe(999999);
    expect(r.ship(p).ports).toContain(mid.code);
    // nothing tapped: the nearest port his cash pays
    reset(far.fee);
    land(p, 2, ride([]));
    expect(p.node).toBe(near.node); expect(p.cash).toBe(far.fee - near.fee); expect(q.cash).toBe(qc + near.fee);
    // cash that pays no port at all: not sent, nothing paid (「金錢不足送不了，這個不能從存款扣只收現金」)
    reset(near.fee - 1);
    st = land(p, 2, ride([far.node]));
    expect(st.some(x => x.t === 'pick-node')).toBe(false); expect(st.some(x => x.t === 'say' && String(x.text).includes('送不了'))).toBe(true);
    expect(p.node).toBe(from); expect(p.cash).toBe(near.fee - 1); expect(p.bank).toBe(999999); expect(q.cash).toBe(qc);
    // a 免費卡 pays the fare (the user 2026-12-08: 「為啥 度假村 購物中心 渡口這種地方 收的錢不能用免費卡抵扣呢？」): every port glows
    reset(0); p.cards = [20];
    st = land(p, 2, ride([far.node]));
    expect((st.find(x => x.t === 'pick-node')!.nodes as number[]).sort()).toEqual(r.coachPorts(2, from).map(o => o.node).sort());
    expect(st.some(x => x.t === 'yesno' && x.kind === 'free-card')).toBe(true);
    expect(p.node).toBe(far.node); expect(p.cash).toBe(0); expect(p.cards).toEqual([]); expect(q.cash).toBe(qc);
    // …kept in hand: with no cash not sent; with the cash for the nearest port, there
    reset(0); p.cards = [20];
    st = land(p, 2, ride([far.node], false));
    expect(st.some(x => x.t === 'say' && String(x.text).includes('送不了'))).toBe(true);
    expect(p.node).toBe(from); expect(p.cards).toEqual([20]); expect(q.cash).toBe(qc);
    reset(near.fee); p.cards = [20];
    land(p, 2, ride([far.node], false));
    expect(p.node).toBe(near.node); expect(p.cash).toBe(0); expect(p.cards).toEqual([20]); expect(q.cash).toBe(qc + near.fee);
    // a 嫁禍卡 (the user 2026-12-08: 「嫁禍卡也接進去 高額可以嫁禍給別人」): another ship pays the fare, he rides all the same;
    // framed onto the 村長 himself, nobody pays
    reset(0); p.cards = [19];
    land(p, 2, ride([far.node], true, third.id));
    expect(p.node).toBe(far.node); expect(p.cash).toBe(0); expect(p.cards).toEqual([]);
    expect(third.cash).toBe(100000 - far.fee); expect(q.cash).toBe(qc + far.fee);
    reset(0); p.cards = [19];
    land(p, 2, ride([far.node], true, q.id));
    expect(p.node).toBe(far.node); expect(p.cards).toEqual([]); expect(third.cash).toBe(100000); expect(q.cash).toBe(qc);
    // …not used, no cash: not sent
    reset(0); p.cards = [19];
    land(p, 2, ride([far.node]));
    expect(p.node).toBe(from); expect(p.cards).toEqual([19]);
    p.cards = [];
    // the 村長 himself rides free — or not at all: 「不坐，離開」 on his counter, 取消 on the map
    q.cash = 0; r.ship(q).ports = [];
    st = land(q, 2, ride([far.node]));
    expect((desks(st)[0].actions as { label: string }[]).map(x => x.label)).toEqual(['選港口', '不坐，離開']);
    expect(st.find(x => x.t === 'pick-node')!.cancellable).toBe(true);
    expect(st.some(x => x.t === 'yesno' && x.kind === 'sea-coach')).toBe(true);   // (his own ride is agreed first)
    expect(st.some(x => x.t === 'pay')).toBe(false);
    expect(q.node).toBe(far.node); expect(q.cash).toBe(0);
    land(q, 2, () => ({ act: 0 })); expect(q.node).toBe(from);
    land(q, 2, ride([])); expect(q.node).toBe(from);
    // a 免費卡 at a 度假村 and a 購物中心: the bill waived, the stay and the box had all the same
    r.s.villages[23] = { n: 4, owner: q.id, kind: 'resort', lv: 2 };
    const useCard = (x: Record<string, unknown>) => (x.t === 'yesno' ? x.kind === 'free-card' : { act: 0 });
    p.cash = 100000; p.bank = 0; p.cards = [20]; p.hotel = 0; qc = q.cash;
    st = land(p, 23, useCard);
    expect(st.some(x => x.t === 'pay')).toBe(false);
    expect(p.cash).toBe(100000); expect(q.cash).toBe(qc); expect(p.cards).toEqual([]); expect(g.offRoad(p)).toBe(true);
    p.hotel = 0;
    r.s.villages[2] = { n: 1, owner: q.id, kind: 'mall', lv: 3 };
    p.cards = [20]; r.ship(p).cargo = {}; r.ship(p).deck = []; r.ship(p).supplies = 0;
    st = land(p, 2, useCard);
    expect(p.cash).toBe(100000); expect(q.cash).toBe(qc); expect(p.cards).toEqual([]);
    expect(Object.values(r.ship(p).cargo).reduce((a, b) => a + b, 0)).toBe(1);
    expect(String(desks(st).pop()!.note)).toContain('免費卡免付');
    // …not used: paid as ever
    p.cards = [20]; r.ship(p).cargo = {};
    st = land(p, 2, () => ({ act: 0 }));
    expect(p.cash).toBeLessThan(100000); expect(p.cards).toEqual([20]);
    // a 嫁禍卡 at a 購物中心: another ship pays, the box is his; at a 度假村: another ship pays AND lodges (the user 2026-12-08: 「嫁禍到誰誰去住」)
    const frame = (x: Record<string, unknown>) => (x.t === 'choose' && String(x.title).includes('嫁禍') ? third.id : { act: 0 });
    p.cards = [19]; p.cash = 100000; third.cash = 500000; qc = q.cash; r.ship(p).cargo = {};
    st = land(p, 2, frame);
    const spent = 500000 - third.cash;
    expect(spent).toBeGreaterThan(0); expect(p.cash).toBe(100000); expect(q.cash).toBe(qc + spent); expect(p.cards).toEqual([]);
    expect(Object.values(r.ship(p).cargo).reduce((a, b) => a + b, 0)).toBe(1);
    expect(String(desks(st).pop()!.note)).toContain('嫁禍卡');
    p.cards = [19]; third.cash = 500000; qc = q.cash; p.hotel = 0;
    st = land(p, 23, frame);
    expect(500000 - third.cash).toBe(SS_RESORT_FEE[1] * wheel(st)); expect(q.cash).toBe(qc + 500000 - third.cash);
    expect(p.cash).toBe(100000); expect(p.cards).toEqual([]); expect(p.hotel).toBe(0); expect(g.offRoad(p)).toBe(false);
    const days2 = wheel(st);
    expect(third.node).toBe(vnode(23).id); expect(third.hotel).toBe(days2 - 1 || 0x80); expect(g.offRoad(third)).toBe(true);
    expect(st.filter(x => x.t === 'fx' && x.kind === 'enter-hotel').map(x => x.p)).toEqual([third.id]);
    expect(st.some(x => x.t === 'teleport' && x.p === third.id)).toBe(true);
    expect(r.ship(third)).toMatchObject({ path: [], dest: 0, from: 0 });
    // …framed onto the 村長 himself: nobody pays, nobody lodges
    third.hotel = 0; third.node = from; p.cards = [19]; qc = q.cash;
    st = land(p, 23, x => (x.t === 'choose' && String(x.title).includes('嫁禍') ? q.id : { act: 0 }));
    expect(q.cash).toBe(qc); expect(p.cash).toBe(100000); expect(g.players.every(x => !x.hotel)).toBe(true);
    expect(st.some(x => x.t === 'fx' && x.kind === 'enter-hotel')).toBe(false);
    p.cards = []; p.cash = 100000;
    r.s.villages[2] = { n: 1, owner: q.id, kind: 'coach', lv: 1 };
    // sailing past his village: nothing asked, nothing built (the user 2026-12-08: 「停在村莊才算 所有的都是停在村莊格子才算」;
    // until then the 村長 was asked in passing) — only stopped on it
    const id = Number(Object.values(g.board.seaKeys!).find(v => v.startsWith('V') && v !== 'V2' && v !== 'V23')!.slice(1));
    r.s.villages[id] = { n: 1, owner: q.id };
    r.ship(q).supplies = 5; fresh(); q.node = vnode(id).id;
    const past = run(r.step(g, q, 3), act(1));
    expect(desks(past.steps)).toHaveLength(0); expect(past.value).toBe(3);
    expect(r.s.villages[id].kind).toBeUndefined(); expect(r.ship(q).supplies).toBe(5);
    fresh();
    expect(desks(land(q, id, act(1)))).toHaveLength(1);
    expect(r.s.villages[id]).toMatchObject({ kind: 'resort', lv: 1 }); expect(r.ship(q).supplies).toBe(5 - SS_VILLAGE_BUILD[0]);
    // …and somebody else sailing past is asked nothing, charged nothing
    p.cash = 77777; fresh(); p.node = vnode(id).id;
    expect(run(r.step(g, p, 3)).steps.filter(x => x.t === 'ss-desk' || x.t === 'pay')).toHaveLength(0);
    expect(p.cash).toBe(77777);
    // a save keeps what was built and the days still to rest
    r.ship(p).rest = 2;
    const g2 = newGame(8, true), r2 = rules(g2);
    r2.loadState(JSON.parse(JSON.stringify(r.saveState())));
    expect(r2.villageState(id)).toMatchObject({ owner: q.id, kind: 'resort', lv: 1 }); expect(r2.ship(g2.players[0]).rest).toBe(2);
    // a computer 村長 builds whenever the 補給 are aboard (「電腦應該是優先建設村莊的」), and takes more of them on for it
    const g3 = newGame(8), r3 = rules(g3), c = g3.players[1];
    c.placed = true;
    r3.s.villages[2] = { n: 1, owner: c.id };
    const again = () => { (r3 as unknown as { passed: Map<number, number> }).passed.clear(); c.node = vnode(2).id; run(r3.landSquare(g3, c, g3.node(c.node))); };
    c.cash = 3000000; r3.ship(c).supplies = 1; again();
    expect(r3.s.villages[2].kind).toBeUndefined();
    const plain = r3.captain.supplies(c);
    r3.s.villages[2] = { n: 1 };
    expect(plain - r3.captain.supplies(c)).toBe(SS_VILLAGE_BUILD[0]);   // (the level its village waits for comes on top)
    r3.s.villages[2] = { n: 1, owner: c.id };
    c.cash = 0; r3.ship(c).supplies = 2; again();
    expect(['resort', 'mall', 'coach']).toContain(r3.s.villages[2].kind); expect(r3.s.villages[2].lv).toBe(1);
    expect(r3.ship(c).supplies).toBe(0); expect(c.cash).toBe(0);
    r3.ship(c).supplies = 8; again(); again();
    expect(r3.s.villages[2].lv).toBe(3); expect(r3.ship(c).supplies).toBe(0);
  });

  it('搶村長 (the user 2026-12-07): anyone stopping on a village with the 補給 for it is asked first — 5 / 8 / 12 / 18 by its level; taken, the 補給 are gone and the village changes hands with the 聲望 it gave, what is built stays; not taken, the stop goes on as ever', () => {
    const g = newGame(8, true), r = rules(g), [p, q, c] = g.players;
    for (const x of g.players) x.placed = true;
    p.whoPlays = 1; q.whoPlays = 1;
    expect(SS_VILLAGE_SEIZE).toEqual([5, 8, 12, 18]);
    const vnode = (id: number) => g.node(Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === `V${id}`)![0]));
    const fresh = () => (r as unknown as { passed: Map<number, number> }).passed.clear();
    const land = (pl: typeof p, id: number, answer: (q: Record<string, unknown>) => unknown) => { fresh(); pl.node = vnode(id).id; return run(r.landSquare(g, pl, vnode(id)), answer).steps; };
    type Desk = { t: string; say: string; note: string; actions: { label: string; value: number; note?: string }[] };
    const desks = (st: Record<string, unknown>[]) => st.filter(x => x.t === 'ss-desk') as unknown as Desk[];
    (g.rng as unknown as { below: (n: number) => number }).below = () => 0;
    // an unbuilt village of q's: one 補給 short, p is asked nothing and the villagers press their box on him as ever
    r.s.villages[2] = { n: 1, owner: q.id, rep: SS_VILLAGE_HEAD_REP };
    r.ship(q).rep = 30;
    r.ship(p).supplies = SS_VILLAGE_SEIZE[0] - 1; p.cash = 100000;
    let st = land(p, 2, () => ({ act: 1 }));
    expect(desks(st).some(d => d.actions.some(a => a.label === '宴請全村，當村長'))).toBe(false);
    expect(r.s.villages[2].owner).toBe(q.id); expect(p.cash).toBeLessThan(100000);
    // the 補給 aboard: asked first; not taken — nothing spent, the box all the same
    r.ship(p).supplies = SS_VILLAGE_SEIZE[0] + 1; r.ship(p).cargo = {}; r.ship(p).paid = {}; p.cash = 100000;
    st = land(p, 2, () => ({ act: 0 }));
    expect(desks(st)[0].actions.map(a => [a.label, a.note])).toEqual([['宴請全村，當村長', '5 份補給'], ['不請', undefined]]);
    expect(r.s.villages[2].owner).toBe(q.id); expect(r.ship(p).supplies).toBe(SS_VILLAGE_SEIZE[0] + 1); expect(p.cash).toBeLessThan(100000);
    // taken: the 補給 gone, the village p's, and the 聲望 q had from it p's (the user 2026-12-07: 「被搶的人 這個村莊加過的聲望
    // 全部扣除 加到搶奪的人頭上」); nothing is paid to q, and with the 補給 left the new 村長 may build at once
    p.cash = 100000; r.ship(p).supplies = SS_VILLAGE_SEIZE[0] + SS_VILLAGE_BUILD[0];
    const rep = r.ship(p).rep, qc = q.cash;
    let n = 0;
    st = land(p, 2, () => ({ act: n++ ? 2 : 1 }));
    expect(r.s.villages[2]).toMatchObject({ owner: p.id, kind: 'mall', lv: 1, rep: SS_VILLAGE_HEAD_REP });
    expect(r.ship(p).supplies).toBe(0); expect(r.ship(p).rep).toBe(rep + SS_VILLAGE_HEAD_REP); expect(r.ship(q).rep).toBe(30 - SS_VILLAGE_HEAD_REP);
    expect(p.cash).toBe(100000); expect(q.cash).toBe(qc);
    expect(st.some(x => x.t === 'say' && String(x.text).includes('改選'))).toBe(true);
    // q takes it back for 8 (level 1): the 購物中心 stays, no fee is paid, and the same 聲望 comes back with it
    r.ship(q).supplies = SS_VILLAGE_SEIZE[1]; q.cash = 50000;
    const qrep = r.ship(q).rep;
    land(q, 2, () => ({ act: 1 }));
    expect(r.s.villages[2]).toMatchObject({ owner: q.id, kind: 'mall', lv: 1 });
    expect(r.ship(q).supplies).toBe(0); expect(q.cash).toBe(50000); expect(r.ship(q).rep).toBe(qrep + SS_VILLAGE_HEAD_REP); expect(r.ship(p).rep).toBe(rep);
    // by level: 12 at level 2, 18 at level 3 — one short is not asked and pays the 消費
    r.s.villages[2].lv = 2; r.ship(p).supplies = SS_VILLAGE_SEIZE[2] - 1; p.cash = 100000;
    land(p, 2, () => ({ act: 1 }));
    expect(r.s.villages[2].owner).toBe(q.id); expect(p.cash).toBeLessThan(100000);
    // a village built to the top carries both: 20 — and the loser is never taken under 0
    r.s.villages[2].lv = 3; r.s.villages[2].rep = SS_VILLAGE_HEAD_REP + SS_VILLAGE_TOP_REP; r.ship(q).rep = 15; r.ship(p).rep = 0; r.ship(p).hold = 30; r.ship(p).cargo = {}; r.ship(p).paid = {}; r.ship(p).deck = []; r.ship(p).supplies = SS_VILLAGE_SEIZE[3]; p.cash = 100000;
    land(p, 2, () => ({ act: 1 }));
    expect(r.s.villages[2]).toMatchObject({ owner: p.id, kind: 'mall', lv: 3, rep: 20 }); expect(r.ship(p).supplies).toBe(0); expect(p.cash).toBe(100000);
    expect(r.ship(p).rep).toBe(20); expect(r.ship(q).rep).toBe(0);
    // a computer takes one whenever it has the 補給
    r.ship(c).supplies = SS_VILLAGE_SEIZE[3] - 1; r.ship(c).hold = 30; c.cash = 500000;
    land(c, 2, () => true);
    expect(r.s.villages[2].owner).toBe(p.id);
    r.ship(c).supplies = SS_VILLAGE_SEIZE[3];
    const crep = r.ship(c).rep;
    land(c, 2, () => true);
    expect(r.s.villages[2].owner).toBe(c.id); expect(r.ship(c).supplies).toBe(0); expect(r.ship(c).rep).toBe(crep + 20); expect(r.ship(p).rep).toBe(0);
    // a save from before the village kept its 聲望: chosen, and the top level when it is there
    r.s.villages[5] = { n: 1, owner: q.id, kind: 'resort', lv: 3 }; r.s.villages[6] = { n: 1, owner: q.id, kind: 'resort', lv: 2 }; r.s.villages[7] = { n: 1 };
    expect([5, 6, 7].map(i => r.villageRep(i))).toEqual([20, 10, 0]);
    // a save keeps the 聲望 that goes with the village
    const g2 = newGame(8, true), r2 = rules(g2);
    r2.loadState(JSON.parse(JSON.stringify(r.saveState())));
    expect(r2.s.villages[2]).toMatchObject({ owner: c.id, rep: 20 });
  });

  it('a computer feasts first, by its supplies: not its last 補給 on cold villagers, never with 12 finds aboard', () => {
    const g = newGame(8), r = rules(g), p = g.players[0];
    p.placed = true;
    const vn = g.node(Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === 'V23')![0]));   // S: 3 補給 a feast
    (g.rng as unknown as { below: (n: number) => number }).below = () => 99;
    p.node = vn.id;
    const feasts = () => { const n = r.s.villages[23]?.n ?? 0; run(r.landSquare(g, p, vn)); return (r.s.villages[23]?.n ?? 0) - n; };
    r.ship(p).supplies = 2; expect(feasts()).toBe(0);            // too few
    r.ship(p).supplies = 4; expect(feasts()).toBe(1);            // one left over: feasts
    expect(r.ship(p).supplies).toBe(1);
    r.ship(p).supplies = 3; expect(feasts()).toBe(0);            // its last, and the villagers still cold (5 %)
    r.s.villages[23].n = 5; expect(feasts()).toBe(1);            // its last, the villagers 滿意 (50 %): worth it
    r.ship(p).supplies = 9; r.ship(p).finds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    expect(feasts()).toBe(0);                                     // a full ship could find nothing
  });

  it('a village\'s look: one of two backgrounds and three villagers, no pair twice among a sea\'s first six, neighbours never alike', () => {
    for (const seed of [3, 7, 8]) {
      const g = newGame(seed), r = rules(g);
      const by = new Map<string, Map<number, string>>();
      for (const [n, v] of Object.entries(g.board.seaKeys!)) {
        if (!v.startsWith('V')) continue;
        const reg = r.regionOf.get(Number(n))!, look = r.villageLook(Number(n));
        expect(look[0]).toBeGreaterThanOrEqual(1); expect(look[0]).toBeLessThanOrEqual(2);
        expect(look[1]).toBeGreaterThanOrEqual(1); expect(look[1]).toBeLessThanOrEqual(3);
        (by.get(reg) ?? by.set(reg, new Map()).get(reg)!).set(Number(v.slice(1)), look.join('-'));
      }
      expect(by.size).toBe(5);
      for (const [reg, m] of by) {
        const seq = [...m.keys()].sort((a, b) => a - b).map(id => m.get(id)!);
        expect(new Set(seq.slice(0, 6)).size, `${reg} ${seq}`).toBe(Math.min(6, seq.length));
        for (let i = 1; i < seq.length; i++) { const [b0, g0] = seq[i - 1].split('-'), [b1, g1] = seq[i].split('-'); expect(b0).not.toBe(b1); expect(g0).not.toBe(g1); }
        // every pair used as evenly as can be
        const count = new Map<string, number>(); for (const x of seq) count.set(x, (count.get(x) ?? 0) + 1);
        expect(Math.max(...count.values()) - (count.size === 6 ? Math.min(...count.values()) : 1)).toBeLessThanOrEqual(1);
      }
      // the screen's files follow it
      const n0 = Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === 'V23')![0]), look = r.villageLook(n0);
      expect(r.hostess('village', n0)).toBe(`xiyu-village-${look[1]}`);
      expect(r.background('village', n0)).toBe(look[0] === 1 ? 'village-xiyu' : 'village-xiyu-2');
    }
  });

  it('a ship holding 12 發現物 finds nothing however often it feasts, until one is handed in', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1;
    const vn = g.node(Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === 'V2')![0]));
    (g.rng as unknown as { below: (n: number) => number }).below = () => 0;   // every draw the luckiest
    r.ship(p).finds = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]; r.ship(p).supplies = 5;
    expect(r.findsFull(p)).toBe(true);
    p.node = vn.id;
    const yes = (q: Record<string, unknown>) => ({ act: (q.actions as { value: number }[] | undefined)?.some(x => x.value === 1) ? 1 : 0 });
    for (let i = 0; i < 3; i++) run(r.landSquare(g, p, vn), yes);
    expect(r.ship(p).finds).toHaveLength(12);
    expect(r.s.villages[2]).toEqual({ n: 3 });      // the feasts still cost and still count
    expect(r.ship(p).supplies).toBe(2);
    // one handed to a 學院: the next feast finds it
    const ac = g.board.nodes.find(n => g.board.specials?.[n.id] === 'academy')!;
    let n = 0;
    p.node = ac.id; run(r.landSquare(g, p, ac), q => (q.t !== 'ss-desk' ? true : n++ ? { act: 0 } : { report: 12 }));
    expect(r.findsFull(p)).toBe(false);
    p.node = vn.id; run(r.landSquare(g, p, vn), yes);
    expect(r.ship(p).finds).toContain(2);
    expect(r.s.villages[2].owner).toBe(p.id);
  });

  it('a 行會 takes 發現物 too (more money, less 聲望), and one that fits the find quest in hand finishes it', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 0;
    const gd = g.board.nodes.find(n => g.board.specials?.[n.id] === 'quest')!;
    p.node = gd.id;
    r.ship(p).finds = [2, 23];   // D, S
    r.ship(p).quests = [{ kind: 'find', star: 3, grade: 'A', reward: 30000, due: g.daysElapsed + 50 }];
    expect(r.questFits(r.ship(p).quests[0], 2)).toBe(false); expect(r.questFits(r.ship(p).quests[0], 23)).toBe(true);
    const seen: string[] = [];
    run(r.landSquare(g, p, gd), q => {
      if (q.t !== 'ss-desk') return true;
      seen.push(q.findsTo ? 'finds' : 'quests');
      if (!q.findsTo) return seen.length === 1 ? { act: 2 } : { act: 0 };
      return (q.finds as { id: number }[]).some(x => x.id === 23) ? { report: 23 } : { act: 0 };
    });
    expect(seen).toEqual(['quests', 'finds', 'finds', 'quests']);
    expect(r.ship(p).finds).toEqual([2]);
    expect(r.ship(p).reported).toEqual([{ id: 23, to: 'guild' }]);
    expect(r.ship(p).quests).toEqual([]);
    expect(p.cash).toBe(400000 + 30000);
    expect(r.ship(p).rep).toBe(10 + 20);
  });

  it('sets every ship down on a square of 南洋\'s open water of its own (the user 2026-12-08: 「初始海域隨機掉落就行」); from 南京 the only lane is west to 寧波', () => {
    const spots = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = newGame(seed), r = rules(g), f = g.run(), drops: number[] = [];
      for (let s = f.next(), n = 0; !s.done && n < 20000 && drops.length < 4; n++) {
        const v = s.value as { t: string; node?: number; p?: number };
        if (v.t === 'airdrop') {
          drops.push(v.node!);
          // open water of 南洋, no station, its clouds gone; the ship as new, and a lane on both ways
          expect(r.regionOf.get(v.node!)).toBe('南洋'); expect(r.code.get(v.node!)).toBeUndefined();
          expect(r.s.fogLog).toContain(v.node!);
          expect(r.ship(g.players[v.p!])).toMatchObject({ ports: [], supplies: 0, cargo: {}, dest: 0, path: [] });
          expect(r.choices(g.players[v.p!], v.node!).length).toBeGreaterThan(1);
        }
        s = f.next(undefined as never);
      }
      expect(new Set(drops).size).toBe(4);
      drops.forEach(n => spots.add(n));
    }
    expect(spots.size).toBeGreaterThan(12);
    // the first roll from there: a human is asked which way, and the station behind is the lane's other end
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1; p.node = r.nodesOfRegion('南洋').find(n => !r.code.get(n) && r.routes(n).length === 2)!;
    const ways = r.routes(p.node);
    let asked = 0;
    { const f = r.course(g, p); for (let st = f.next(); !st.done;) { const course = (st.value as { t?: string }).t === 'ss-course'; if (course) asked++; st = f.next((course ? 1 : undefined) as never); } }
    expect(asked).toBe(1);
    expect(ship.dest).toBe(ways[1].to); expect(ship.from).toBe(ways[0].to); expect(ship.path).toEqual(ways[1].path);
    const opts = r.choices(g.players[0], node(g, 'NJ'));
    expect(opts.map(o => r.code.get(o.to))).toEqual(['NB']);
  });

  it('sails by itself when no way was picked in time (the answer -1; the user 2026-12-08: 「5秒不選擇。自動找一條路線走」): no gate still shut, the nearest port not entered yet first', () => {
    const g = newGame(8, true), r = rules(g), p = g.players[0], ship = r.ship(p), at = node(g, 'MJ');
    const opts = r.choices(p, at), codes = (o: { to: number }) => r.code.get(o.to) ?? '';
    // 滿剌加: 西洋關 (shut, the nearest), 真臘, 暹羅
    expect(opts.length).toBeGreaterThan(2);
    const gate = opts.find(o => !SS_PORTS[codes(o)])!, ports = opts.filter(o => !!SS_PORTS[codes(o)]).sort((x, y) => x.path.length - y.path.length);
    expect(r.gateOpen(gate.to, p)).toBe(false);
    expect(gate.path.length).toBeLessThan(ports[0].path.length);
    expect(r.autoCourse(p, opts)).toBe(ports[0]);
    ship.ports.push(codes(ports[0]));
    expect(r.autoCourse(p, opts)).toBe(ports[1]);
    ship.ports.push(...ports.map(codes));
    expect(r.autoCourse(p, opts)).toBe(ports[0]);
    // nothing but the shut gate: that way then
    expect(r.autoCourse(p, [gate])).toBe(gate);
    // the question answered -1 takes that way; an index still takes its own
    ship.ports = [];
    p.placed = true; p.whoPlays = 1; p.node = at; ship.path = []; ship.dest = 0;
    { const f = r.course(g, p); for (let st = f.next(); !st.done;) st = f.next(((st.value as { t?: string }).t === 'ss-course' ? -1 : undefined) as never); }
    expect(ship.dest).toBe(ports[0].to);
  });

  it('buying raises the price there, selling lowers it, a week brings it back', () => {
    const g = newGame(), r = rules(g), p = g.players[0];
    p.cash = 1e6;
    const c = 'QZ', x = r.goods[c][0], before = r.buyPrice(c, x);
    run((function* () { yield* (r as unknown as { buy: (p: unknown, c: string, x: string, n: number) => Flow }).buy(p, c, x, 10); })());
    expect(r.ship(p).cargo[x]).toBe(10);
    expect(r.buyPrice(c, x)).toBeGreaterThan(before * 1.25);
    for (let d = 0; d < 7; d++) r.daily();
    expect(r.buyPrice(c, x)).toBe(before);
  });

  it('a shut gate passed by calls its counter once: no pass, the ship turns back with the rest of the roll; a bought pass opens it for everyone and the ship sails on', () => {
    const g = newGame(3, true), r = rules(g), [p, q] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const mj = node(g, 'MJ'), gate = node(g, 'G1');
    const way = r.routes(mj).find(o => o.to === gate)!;
    const approach = () => {
      p.node = way.path[way.path.length - 2]; p.lastNode = way.path[way.path.length - 3] ?? mj;
      Object.assign(r.ship(p), { from: mj, dest: gate, path: [gate] });
    };
    /** Two steps from the square before the gate: onto it, then one more. */
    const sail = (answer: (q: Record<string, unknown>) => unknown) => run((function* () {
      let left = 2;
      while (left > 0) {
        const next = g.walkNext(p.id, p.node, p.lastNode);
        p.lastNode = p.node; p.node = next; left -= 1;
        left = yield* r.step(g, p, left);
      }
    })(), answer).steps;
    // no 聲望: the counter says so once (only 「知道了」), then the rest of the roll is sailed back
    approach(); p.cash = 1e6;
    let desks = sail(() => ({ act: 0 })).filter(s => s.t === 'ss-desk') as unknown as { say: string; actions: { value: number }[] }[];
    expect(desks).toHaveLength(1);
    expect(desks[0].say).toContain('聲望不夠'); expect(desks[0].say).toContain('掉頭往回走');
    expect(desks[0].actions.map(a => a.value)).toEqual([0]);
    // …and lists what the pass asks beside what the ship has (the user 2026-12-06): the fee met, the 聲望 40 short (40 asked; money stands for none at a pass — the user 2026-12-07)
    const checks = (desks[0] as unknown as { checks: { head: string; items: { label: string; ok: boolean; lack: string }[] } }).checks;
    expect(checks.head).toBe('西洋文書');
    expect(checks.items.map(x => [x.label, x.ok])).toEqual([['文書費', true], ['聲望', false]]);
    expect(checks.items[1].lack).toBe('還差 40');
    expect(p.node).toBe(way.path[way.path.length - 2]);
    expect(r.s.open).not.toContain('西洋');
    // the money short (cash and deposit together): the same
    approach(); p.cash = 1000; p.bank = 1000; r.ship(p).rep = 50;
    desks = sail(() => ({ act: 0 })).filter(s => s.t === 'ss-desk') as never;
    expect(desks[0].say).toContain('錢不夠');
    expect(p.node).toBe(way.path[way.path.length - 2]);
    // both there but the pass declined: back as well
    approach(); p.cash = SS_PASSES.西洋.price;
    desks = sail(() => ({ act: 0 })).filter(s => s.t === 'ss-desk') as never;
    expect(desks[0].actions.map(a => a.value)).toEqual([1, 0]);
    expect(p.node).toBe(way.path[way.path.length - 2]);
    // bought in passing — the deposit pays what the cash does not: the gate opens and the last step goes on past it
    approach(); p.cash = 50000; p.bank = SS_PASSES.西洋.price;
    sail(v => (v.t === 'ss-desk' ? { act: 1 } : (v as { options?: { value: number }[] }).options?.[0]?.value ?? true));
    expect(r.s.open).toContain('西洋');
    expect(p.cash).toBe(0); expect(p.bank).toBe(50000);
    expect(r.regionOf.get(p.node)).toBe('西洋');
    expect(r.s.first['西洋']).toBe(p.id);
    expect(r.ship(p).rep).toBe(50 + SS_FIRST_REP);   // the first to open it: +50 (the user 2026-12-07; it was 100)
    expect(r.gateOpen(gate, q)).toBe(true);
    expect(r.s.lit).toContain('南洋');
    expect(r.gateShownOpen(gate)).toBe(true);
    // the opener's 10 %
    const c = r.at.get('GL') ? 'GL' : 'SM', x = r.goods[c][0];
    expect(r.buyPrice(c, x, p)).toBeLessThan(r.buyPrice(c, x, q));
  });

  it('a shut gate stopped on sells the pass too', () => {
    const g = newGame(3, true), r = rules(g), [p, q] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const gate = node(g, 'G1');
    // stopping on it with the money and the 聲望: the pass bought
    p.node = gate; p.cash = SS_PASSES.西洋.price + 1000; r.ship(p).rep = 50;
    run(r.landSquare(g, p, g.node(gate)), q => (q.t === 'ss-desk' ? { act: 1 } : true));
    expect(r.s.open).toContain('西洋');
    expect(r.s.first['西洋']).toBe(p.id);
    expect(r.ship(p).rep).toBe(50 + SS_FIRST_REP);   // the first to open it: +50 (the user 2026-12-07; it was 100)
    expect(r.gateOpen(gate, q)).toBe(true);
    expect(r.s.lit).toContain('南洋');
    expect(r.gateShownOpen(gate)).toBe(true);
    // the opener's 10 %
    const c = r.at.get('GL') ? 'GL' : 'SM', x = r.goods[c][0];
    expect(r.buyPrice(c, x, p)).toBeLessThan(r.buyPrice(c, x, q));
  });

  it('home is won only by a ship 長崎關 has checked (2026-12-08: a ship turned back at the shut gate, or dropped on the lane between the gate and 南京 at the start, came into 南京 from the gate and won on the spot)', () => {
    const g = newGame(3, true), r = rules(g), [p] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const nj = node(g, 'NJ'), gate = node(g, 'G5'), lane = r.routes(gate).find(x => x.to === nj)!.path;   // (from the gate to 南京, 南京 last)
    const into = () => { const ship = r.ship(p); p.node = nj; ship.from = gate; ship.path = [nj]; return run(r.step(g, p, 0)).steps.some(x => x.t === 'gameover'); };
    // dropped on the lane, one square from 南京, and sailed in: just a port call
    expect(lane.length).toBeGreaterThan(2); expect(r.ship(p).cleared).toBeUndefined();
    expect(into()).toBe(false); expect(g.over).toBeNull();
    // sailed from 南京 at the shut gate and turned back there: the same
    const ship = r.ship(p);
    p.node = gate; ship.from = nj; ship.path = [gate];
    run(r.step(g, p, 3), () => ({ act: 0 }));
    expect(ship.from).toBe(gate); expect(ship.dest).toBe(nj); expect(ship.cleared).toBeUndefined();
    expect(into()).toBe(false); expect(g.over).toBeNull();
    // stopped on the shut gate: still nothing
    p.node = gate; run(r.landSquare(g, p, g.node(gate)), () => ({ act: 0 }));
    expect(ship.cleared).toBeUndefined();
    // everything else met but a gate between the seas still shut (the user 2026-12-08: 「判斷贏不贏 最基本的條件是所有關口全解鎖才對吧」): no
    ship.ports.push('ML'); ship.rep = SS_HOME_REP; p.bank = SS_HOME_WEALTH;
    r.s.open.push('西洋', '西域');
    expect(r.shutGates()).toHaveLength(1); expect(r.homeCheck(p).ok).toBe(false); expect(r.homeCheck(p).why.join()).toContain('關口沒解鎖');
    // all five conditions met: the gate lets it through — checked — and 南京 is the win
    r.s.open.push('東非');
    expect(r.shutGates()).toEqual([]);
    ship.cargo = { 茶葉: 1, 青花瓷: 1, 雲錦: 1, 胡椒: 1, 象牙: 1 }; ship.paid = { 茶葉: 1000, 青花瓷: 1000, 雲錦: 1000, 胡椒: 1000, 象牙: 1000 };
    expect(r.gateOpen(gate, p)).toBe(true);
    p.node = gate; ship.from = r.routes(gate).find(x => x.to !== nj)!.to; ship.path = [gate];
    run(r.step(g, p, 2), () => undefined);
    expect(ship.cleared).toBe(true);
    expect(into()).toBe(true); expect(g.over).toMatchObject({ winner: p.id });
  });

  it('長崎關 (the user 2026-12-07): a million of 總資產 asked too; 聲望 short by 100 at most is bought there, 10,000 a point, really paid', () => {
    const g = newGame(3, true), r = rules(g), [p, c] = g.players;
    for (const x of g.players) x.placed = true;
    p.whoPlays = 1;
    const gate = node(g, 'G5');
    type Desk = { say: string; actions: { value: number; label: string }[]; checks: { items: { label: string; ok: boolean; lack: string }[] } };
    const ready = (x: typeof p) => {
      const ship = r.ship(x);
      ship.ports.push('ML'); x.bank = 0;
      ship.cargo = { 茶葉: 1, 青花瓷: 1, 雲錦: 1, 胡椒: 1, 象牙: 1 }; ship.paid = { 茶葉: 1000, 青花瓷: 1000, 雲錦: 1000, 胡椒: 1000, 象牙: 1000 };
      return ship;
    };
    const stop = (x: typeof p, answer: (q: Record<string, unknown>) => unknown) => { x.node = gate; return run(r.landSquare(g, x, g.node(gate)), answer).steps.filter(s => s.t === 'ss-desk') as unknown as Desk[]; };
    const ship = ready(p);
    r.s.open.push('西洋', '西域', '東非');   // (every gate between the seas open: the first of the five conditions)
    // 聲望 there, the 總資產 not: shut, the check says which
    ship.rep = SS_HOME_REP; p.cash = 100000;
    expect(r.homeCheck(p).ok).toBe(false); expect(r.homeCheck(p).why.join()).toContain('總資產');
    expect(r.gateOpen(gate, p)).toBe(false);
    let d = stop(p, () => ({ act: 0 }));
    expect(d[0].checks.items.map(x => [x.label, x.ok])).toEqual([['關口全部解鎖', true], ['聲望', true], ['總資產', false], ['船上特產', true], ['到過麻林', true]]);
    expect(d[0].actions.map(x => x.value)).toEqual([0]);
    // more than 100 short: not for sale, whatever the money
    ship.rep = SS_HOME_REP - 101; p.cash = 3000000;
    expect(r.homeCheck(p).ok).toBe(false); expect(r.homeCheck(p).buy).toBeUndefined();
    // 40 short and the money there: offered — the gate stays shut until it is paid; declined, nothing is paid
    ship.rep = SS_HOME_REP - 40; p.cash = 1500000;
    expect(r.homeCheck(p)).toMatchObject({ ok: true, buy: { n: 40, cost: 400000 } });
    expect(r.gateOpen(gate, p)).toBe(false);
    d = stop(p, () => ({ act: 0 }));
    expect(d).toHaveLength(1);
    expect(d[0].actions.map(x => x.value)).toEqual([1, 0]);
    expect(d[0].checks.items[1].lack).toBe('差 40，可花 400,000 元補');
    expect(p.cash).toBe(1500000); expect(ship.rep).toBe(SS_HOME_REP - 40);
    // paying would leave less than the million: not for sale
    p.cash = 1300000;
    expect(r.homeCheck(p).ok).toBe(false); expect(r.homeCheck(p).buy).toBeUndefined();
    // bought: the money gone (the deposit pays what the cash does not), the points the ship's, the gate open
    p.cash = 300000; p.bank = 1200000;
    d = stop(p, q => (q.t === 'ss-desk' ? { act: 1 } : true));
    expect(p.cash + p.bank).toBe(1100000); expect(ship.rep).toBe(SS_HOME_REP); expect(ship.repBought).toBe(40);
    expect(r.gateOpen(gate, p)).toBe(true);
    expect(d[d.length - 1].say).toContain('查驗通過');
    // 100 in all: 60 are left to buy
    ship.rep = SS_HOME_REP - 61; p.cash = 5000000;
    expect(r.homeCheck(p).buy).toBeUndefined();
    ship.rep = SS_HOME_REP - 60;
    expect(r.homeCheck(p).buy).toEqual({ n: 60, cost: 600000 });
    // a computer pays without being asked
    const cs = ready(c);
    cs.rep = SS_HOME_REP - 10; c.cash = 1200000;
    stop(c, () => true);
    expect(c.cash).toBe(1100000); expect(cs.rep).toBe(SS_HOME_REP); expect(r.gateOpen(gate, c)).toBe(true);
    // a save keeps what was bought
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(g))), parseBoard(raw));
    expect(rules(back).ship(back.players[0]).repBought).toBe(40);
  });

  it('without the 聲望 the pass is not for sale (money alone is not enough)', () => {
    const g = newGame(3, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 1e6;   // 100 萬 counts at most 10 of the 30
    const gate = node(g, 'G1');
    p.node = gate;
    const { steps } = run(r.landSquare(g, p, g.node(gate)), q => (q.t === 'ss-desk' ? { act: 1 } : true));
    expect(r.s.open).not.toContain('西洋');
    const desk = steps.find(s => s.t === 'ss-desk') as { say: string; actions: { value: number }[] };
    expect(desk.say).toContain('聲望不夠');
    expect(desk.actions.map(a => a.value)).toEqual([0]);
  });

  it('plays 400 days of computers on the chart: they trade, explore and nothing breaks; a save comes back the same', () => {
    // (several games, the longest looked at: with ports entered only by stopping on them the computers earn less, and a
    // game is over when one of them goes bankrupt — some do early)
    let g = newGame(33);
    for (const seed of [33, 21, 5, 9, 47, 60]) {
      const x = newGame(seed), f = x.run();
      let s = f.next();
      for (let n = 0; !s.done && n < 400000 && x.daysElapsed < 400; n++) s = f.next(undefined as never);
      if (seed === 33 || x.daysElapsed > g.daysElapsed) g = x;
    }
    const r = rules(g);
    expect(g.daysElapsed).toBeGreaterThan(100);
    expect(r.s.known.length).toBeGreaterThan(5);
    expect(r.s.fogLog.length).toBeGreaterThan(60);
    const traded = g.players.some(p => Object.keys(r.ship(p).cargo).length || p.cash !== 100000);
    expect(traded).toBe(true);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(g))), parseBoard(raw));
    expect((back.rules as ShengshiSeaRules).s).toEqual(r.s);
  });
  it('every village has its own words for each of its odds, none naming its 發現物 outright', async () => {
    const { SS_VILLAGE_TALK, SS_FEAST_AFTER } = await import('./shengshi-talk');
    const { SS_DISCOVERIES, SS_FEAST_ODDS, SS_MOODS } = await import('./shengshi-finds');
    const seen = new Set<string>();
    for (const d of SS_DISCOVERIES) {
      const t = SS_VILLAGE_TALK[d.id];
      // one line for each step up to the grade's first 60 % (D 1, C 2, B 3, A 5, S 7), the last said from then on
      expect(t?.length, d.name).toBe({ D: 1, C: 2, B: 3, A: 5, S: 7 }[d.grade]);
      expect(t.length).toBeLessThanOrEqual(SS_FEAST_ODDS[d.grade].length);
      for (const line of t) {
        expect(line.includes(d.name), `${d.name}: ${line}`).toBe(false);
        expect(line.length, line).toBeLessThanOrEqual(46);
        expect(seen.has(line), line).toBe(false);
        seen.add(line);
      }
    }
    expect(SS_FEAST_AFTER.map(m => m[0])).toEqual(SS_MOODS.map(m => m[0]));
  });

  // ---- 遭遇, 事件, 塘報 (the user 2026-12-03; shengshi-events.ts)
  const enc = (id: string) => SS_ENCOUNTERS.find(e => e.id === id)!;
  const mv = (id: string) => SS_MOVES.find(e => e.id === id)!;
  const tpl = (id: string) => SS_NEWS.find(e => e.id === id)!;
  const cards = (steps: Record<string, unknown>[]) => steps.filter(x => x.t === 'fx' && ['cn-move', 'fate', 'news'].includes(String(x.kind)))
    .map(x => ({ ...(x.data as { head: string; text: string; tag?: string; title?: string; category?: string; local?: string; tone?: string }), kind: String(x.kind) }));
  /** Ship 0 on a 事件 square of a lane long enough both ways (and ending in a port ahead, if asked). */
  const onLane = (g: Game, portAhead = false) => {
    const r = rules(g), p = g.players[0], ship = r.ship(p);
    for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
    for (const [id, k] of Object.entries(g.board.specials ?? {})) {
      if (k !== 'move') continue;
      const ways = r.routes(Number(id));
      if (ways.length !== 2) continue;
      for (const [a, b] of [[ways[0], ways[1]], [ways[1], ways[0]]]) {
        if (a.path.length < 3 || b.path.length < 4 || portAhead && !SS_PORTS[r.code.get(a.to) ?? '']) continue;
        p.node = Number(id); p.lastNode = b.path[0];
        ship.dest = a.to; ship.from = b.to; ship.path = [...a.path];
        r.s.named.push(...Object.keys(SS_PORTS));
        return { g, r, p, ship, ahead: a, behind: b };
      }
    }
    throw new Error('no lane');
  };

  /** Encounter `id` on ship p: the option by its label, the side, the outcome on it by its effect (the first when not said). */
  const meet = (r: ShengshiSeaRules, p: Game['players'][number], id: string, label: string, tone: 'good' | 'bad', t?: string, answer?: (q: Record<string, unknown>) => unknown) => {
    const e = enc(id), option = e.options.findIndex(o => o.label === label);
    const k = t ? e.options[option]?.[tone].findIndex(x => x.effect.t === t) ?? -1 : 0;
    if (option < 0 || k < 0) throw new Error(`no ${id} / ${label} / ${tone} / ${t}`);
    return run(r.encounter(p, e, { option, tone, k }), answer);
  };
  const GOOD_FX = (ef: SsEffect) => ['cash', 'goods', 'buyout', 'points', 'guard', 'gift'].includes(ef.t) || (ef.t === 'supply' || ef.t === 'morale') && ef.v > 0;

  it('the sea squares\' lists: 40 encounters, each a choice with good and bad ends; 34 small events, 30 pieces of news', () => {
    expect(SS_ENCOUNTERS.length).toBe(40);
    expect(SS_MOVES.length).toBe(34);
    expect(SS_NEWS.length).toBe(30);
    const ids = [...SS_ENCOUNTERS, ...SS_MOVES, ...SS_NEWS].map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    let outcomes = 0, disasters = 0;
    for (const e of SS_ENCOUNTERS) {
      expect(e.options.length, e.id).toBeGreaterThanOrEqual(2);
      expect(e.options.length, e.id).toBeLessThanOrEqual(3);
      expect(new Set(e.options.map(o => o.label)).size, e.id).toBe(e.options.length);
      // one way at least costs nothing: nobody is stuck in front of an encounter
      expect(e.options.some(o => !o.pay && !o.supply && !o.box), e.id).toBe(true);
      for (const o of e.options) {
        expect(o.label.length, `${e.id} ${o.label}`).toBeLessThanOrEqual(6);
        // whatever is picked may go well or badly (the user: 「不管怎麼選擇都有好有壞」)
        expect(o.good.length, `${e.id} ${o.label}`).toBeGreaterThanOrEqual(1);
        expect(o.bad.length, `${e.id} ${o.label}`).toBeGreaterThanOrEqual(1);
        for (const x of o.good) expect(GOOD_FX(x.effect), `${e.id} ${o.label} good ${x.effect.t}`).toBe(true);
        for (const x of o.bad) expect(GOOD_FX(x.effect), `${e.id} ${o.label} bad ${x.effect.t}`).toBe(false);
        for (const x of [...o.good, ...o.bad]) { outcomes++; if (x.effect.t === 'wreck' || x.effect.t === 'robbed' || x.effect.t === 'held') disasters++; expect(x.text, e.id).toMatch(/[。」]$/); }
      }
    }
    expect(outcomes).toBeGreaterThanOrEqual(170);
    // goods and money lost stay the main bad ends (the user 12-03: 「主要損失貨物、損失金錢」)
    expect(disasters).toBeGreaterThanOrEqual(30);
  });

  it('an encounter ends well or badly by the 媽祖像: 4 in 10 without one, then 5, 6, 7', () => {
    const g = newGame(), r = rules(g), p = g.players[0];
    expect(SS_LUCK).toEqual([40, 50, 60, 70]);
    for (const x of g.players) x.cards = [];
    for (let lv = 0; lv <= 3; lv++) {
      r.ship(p).mazu = lv;
      expect(r.luck(p)).toBe(SS_LUCK[lv]);
      let good = 0;
      for (let k = 0; k < 400; k++) {
        if (cards(run(r.encounter(p)).steps)[0].tone === 'good') good++;
        Object.assign(r.ship(p), { guard: false, jinx: false, held: 0, morale: undefined, cargo: {}, paid: {}, supplies: 0, deck: [] });
        p.node = node(g, 'NJ'); p.cards = []; p.tools.fill(0);
      }
      expect(Math.abs(good / 400 * 100 - SS_LUCK[lv]), `level ${lv}: ${good}`).toBeLessThan(9);
    }
  });

  it('every way of every encounter runs: its cost is paid whatever comes, and the board says what was picked and what it did', () => {
    for (const e of SS_ENCOUNTERS) for (const [option, o] of e.options.entries()) for (const tone of ['good', 'bad'] as const) for (const [k, out] of o[tone].entries()) {
      const g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p), tag = `${e.id} ${o.label} ${tone} ${k}`;
      for (const x of g.players) x.cards = [];
      p.cash = 100000; ship.cargo = { 茶葉: 4 }; ship.paid = { 茶葉: 4800 }; ship.supplies = 2;
      const c = cards(run(r.encounter(p, e, { option, tone, k })).steps)[0], ef = out.effect;
      expect(c.kind).toBe('fate'); expect(c.title).toBe('遭遇'); expect(c.local).toBe(e.id); expect(c.head).toBe(e.title); expect(c.tone, tag).toBe(tone);
      const lines = c.text.split('\n');
      expect(lines[0], tag).toContain(`${g.name(p.id)}選了「${o.label}」`);
      expect(lines.length, tag).toBe(ef.t === 'none' ? 2 : 3);
      expect(c.text, tag).not.toMatch(/[{}]|undefined|NaN|您/);
      const base = 100000 - (o.pay ?? 0), sup = 2 - (o.supply ?? 0), tea = 4 - (o.box ?? 0);
      if (!['cash', 'fee', 'buyout', 'forced', 'robbed'].includes(ef.t)) expect(p.cash, tag).toBe(base);
      if (!['supply', 'wreck'].includes(ef.t)) expect(ship.supplies, tag).toBe(sup);
      if (!['goods', 'buyout', 'forced'].includes(ef.t)) expect(ship.cargo.茶葉, tag).toBe(tea);
      if (ef.t === 'wreck') expect(ship.supplies, tag).toBe(sup - 1);
      if (ef.t === 'robbed') { expect(p.cash, tag).toBeLessThan(base); expect(p.cash, tag).toBeGreaterThanOrEqual(base * 0.95 - 50); }
      if (ef.t === 'cash') expect(p.cash, tag).toBeGreaterThan(base);
      if (ef.t === 'fee') { expect(p.cash, tag).toBeLessThan(base); expect(p.cash, tag).toBeGreaterThanOrEqual(base - ef.v * 1.4); }
      if (ef.t === 'goods') expect(Object.values(ship.cargo).reduce((a, b) => a + b, 0), tag).toBe(tea + ef.n);
      if (ef.t === 'buyout') { expect(ship.cargo.茶葉, tag).toBe(tea - ef.n); expect(p.cash, tag).toBeGreaterThanOrEqual(base + 1800 * ef.n); }
      if (ef.t === 'forced') { expect(ship.cargo.茶葉, tag).toBe(tea - ef.n); expect(p.cash, tag).toBeLessThanOrEqual(base + 1100 * ef.n); expect(ship.paid.茶葉, tag).toBeCloseTo(1200 * (tea - ef.n)); }
      if (ef.t === 'supply') expect(ship.supplies, tag).toBe(sup + ef.v);
    }
    // a disaster takes a supply first, the boxes only without one
    const g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.cards = []; ship.cargo = { 茶葉: 10 }; ship.paid = { 茶葉: 12000 }; ship.supplies = 0;
    meet(r, p, 'ss-e-storm', '硬闖過去', 'bad');
    expect(ship.cargo.茶葉 ?? 0).toBeLessThan(10);
    expect(ship.paid.茶葉 ?? 0).toBeCloseTo((ship.cargo.茶葉 ?? 0) * 1200);
  });

  it('a human at a port: buying, supplies and selling them back stay at the counter — no box on the map, the counter says it (the user 2026-12-06)', () => {
    const g = newGame(3, true), r = rules(g), p = g.players[0];
    p.placed = true; p.whoPlays = 1; p.cash = 100000;
    const desks: Record<string, unknown>[] = [];
    let good = '', price = 0;
    const answers = [
      (q: Record<string, unknown>) => { const row = (q.rows as { key: string; side: string; price: number; max: number }[]).find(x => x.side === 'buy' && x.max >= 2)!; good = row.key; price = row.price; return { buy: good, n: 2 }; },
      () => ({ supply: 3 }),
      () => ({ unsupply: 1 }),
      () => ({ unsupply: 99 }),      // (more than aboard: what there is)
      () => ({ act: 0 }),
    ];
    const { steps } = run(r.embark(p), q0 => { const q = (q0.q ?? q0) as Record<string, unknown>; if (q.t !== 'ss-desk') return false; desks.push(q); return answers[desks.length - 1](q); });
    const ship = r.ship(p), sup = r.supplyPrice(), back = r.supplyBack();
    expect(desks.length).toBe(5);
    expect(back).toBe(Math.floor(sup / 2)); expect(desks[0].supplyBack).toBe(back);
    expect(steps.filter(x => x.t === 'say')).toEqual([]);                                   // nothing said on the map
    const pays = steps.filter(x => x.t === 'pay') as { quiet?: boolean; reason: string }[];
    expect(pays.map(x => x.reason)).toEqual([`買${good}`, '補給', '賣補給', '賣補給']); expect(pays.every(x => x.quiet)).toBe(true);
    expect(String(desks[1].say)).toContain(`買進${good} 2 箱，共 ${(price * 2).toLocaleString('en-US')} 元`);
    expect(String(desks[2].say)).toContain('補給 3 份上船了');
    expect(String(desks[3].say)).toContain(`賣出補給 1 份，收 ${back.toLocaleString('en-US')} 元`);
    const had = (desks[0].supplies as number);
    expect(String(desks[4].say)).toContain(`賣出補給 ${had + 2} 份`);
    expect(ship.supplies).toBe(0); expect(ship.cargo[good]).toBe(2);
    expect(p.cash).toBe(100000 - price * 2 - sup * 3 + back * (had + 3));
    // a computer's trades are still told
    const g2 = newGame(3), r2 = rules(g2), k = g2.players[1];
    k.placed = true; k.cash = 100000;
    const told = run((r2 as unknown as { buy(p: unknown, c: string, good: string, n: number): Flow }).buy(k, 'NJ', good, 1)).steps;
    expect(told.some(x => x.t === 'say' && String(x.text).startsWith(`買進${good} 1 箱`))).toBe(true);
    expect(told.some(x => x.t === 'pay' && x.quiet)).toBe(false);
    // …but not to a player alone at the table (the user 2026-12-07); two humans, or a 派對 game: told as ever
    const trade = (humans: number, party = false) => {
      const g3 = new Game({ mapId: SEA_MAP, players: [0, 4, 9, 11].map((c, i) => ({ character: c, human: i < humans })), fundIndex: 1, traffic: 0, landLimitIndex: 0,
        daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 2), seed: 3, ...(party ? { party: true } : {}) } as never, parseBoard(raw));
      const r3 = rules(g3) as unknown as { buy(p: unknown, c: string, good: string, n: number): Flow; sell(p: unknown, c: string, good: string, n: number): Flow }, c3 = g3.players[3];
      c3.placed = true; c3.cash = 100000;
      const steps = [...run(r3.buy(c3, 'NJ', good, 2)).steps, ...run(r3.sell(c3, 'NJ', good, 1)).steps];
      expect(rules(g3).ship(c3).cargo[good]).toBe(1);
      expect(steps.filter(x => x.t === 'say')).toHaveLength(2);   // (still written down: the log, the 航海紀要)
      return { said: steps.filter(x => x.t === 'say' && !x.quiet).length, loud: steps.filter(x => x.t === 'pay' && !x.quiet).length };
    };
    expect(trade(1)).toEqual({ said: 0, loud: 0 });
    expect(trade(2)).toEqual({ said: 2, loud: 2 });
    expect(trade(1, true)).toEqual({ said: 2, loud: 2 });
  });

  it('a human picks on the choice screen; a way whose cost is not aboard cannot be taken', () => {
    const g = newGame(3, true), r = rules(g), p = g.players[0], ship = r.ship(p);
    p.placed = true; p.whoPlays = 1; p.cards = []; p.cash = 100000; ship.supplies = 0;
    const asks: Record<string, unknown>[] = [];
    const says = (pick: number) => (q: Record<string, unknown>) => { const a = (q.q ?? q) as Record<string, unknown>; if (a.t === 'ss-choice') { asks.push(a); return pick; } return false; };
    let c = cards(run(r.encounter(p, enc('ss-e-pirates'), { tone: 'good' }), says(1)).steps)[0];
    const a = asks[0] as unknown as SsChoiceAsk;
    expect(a.title).toBe('海盜船掛起黑旗'); expect(a.luck).toBe(r.luck(p));
    expect(a.options.map(o => o.label)).toEqual(['交買路錢', '迎戰', '掉頭逃跑']);
    expect(a.options.map(o => o.cost)).toEqual(['花 2,000 元', '', '']);
    expect(a.options.every(o => !o.off)).toBe(true);
    expect(c.text.split('\n')[0]).toBe('選了「迎戰」');
    c = cards(run(r.encounter(p, enc('ss-e-pirates'), { tone: 'good' }), says(0)).steps)[0];
    expect(c.text.split('\n')[0]).toBe('選了「交買路錢」（花了 2,000 元）'); expect(p.cash).toBeLessThanOrEqual(98000);
    // no money: the first way is shut, and an answer for it is not taken
    p.cash = 0; asks.length = 0;
    c = cards(run(r.encounter(p, enc('ss-e-pirates'), { tone: 'good' }), says(0)).steps)[0];
    expect((asks[0] as unknown as SsChoiceAsk).options[0].off).toBe('現金不夠');
    expect(c.text).not.toContain('交買路錢'); expect(p.cash).toBeGreaterThanOrEqual(0);
    asks.length = 0;
    run(r.encounter(p, enc('ss-e-quarrel'), { tone: 'good' }), says(1));
    expect((asks[0] as unknown as SsChoiceAsk).options[0]).toEqual({ label: '加菜安撫', cost: '用掉 1 份補給', off: '船上沒有補給' });
    asks.length = 0; ship.cargo = {}; ship.paid = {}; ship.deck = [];
    run(r.encounter(p, enc('ss-e-fleet'), { tone: 'good' }), says(1));
    expect((asks[0] as unknown as SsChoiceAsk).options[0]).toEqual({ label: '獻上一箱貨', cost: '送出 1 箱貨', off: '船上沒有貨' });
    // a box given is one of those aboard, said on the board
    ship.cargo = { 茶葉: 2 }; ship.paid = { 茶葉: 2400 };
    c = cards(run(r.encounter(p, enc('ss-e-fleet'), { tone: 'bad' }), says(0)).steps)[0];
    expect(c.text.split('\n')[0]).toBe('選了「獻上一箱貨」（送出茶葉 1 箱）'); expect(ship.cargo.茶葉).toBe(1); expect(ship.paid.茶葉).toBeCloseTo(1200);
  });

  it('a computer picks by what its ship stands to lose, never a way it cannot pay for; those who want goods only come with goods aboard', () => {
    const g = newGame(5), r = rules(g), p = g.players[0], ship = r.ship(p);
    for (const x of g.players) x.cards = [];
    let careful = 0;
    for (let k = 0; k < 40; k++) {
      p.cash = 100000; ship.cargo = { 茶葉: 60 }; ship.paid = { 茶葉: 100000 }; ship.supplies = 0; ship.jinx = false; ship.guard = false;
      if (cards(run(r.encounter(p, enc('ss-e-storm'))).steps)[0].text.includes('選了「繞開它」')) careful++;
    }
    // (a seat nobody plays yet reads as 簡單: it answers at random — SS_SAILORS.choice)
    expect(careful).toBeGreaterThan(5); expect(careful).toBeLessThan(35);
    p.whoPlays = 2; (g as unknown as { testLevels: number[] }).testLevels = [3, 3, 3, 3];
    careful = 0;
    for (let k = 0; k < 40; k++) {
      p.cash = 100000; ship.cargo = { 茶葉: 60 }; ship.paid = { 茶葉: 100000 }; ship.supplies = 0; ship.jinx = false; ship.guard = false;
      if (cards(run(r.encounter(p, enc('ss-e-storm'))).steps)[0].text.includes('選了「繞開它」')) careful++;
    }
    expect(careful).toBe(40);   // 地獄: always the option worth most
    ship.cargo = {}; ship.paid = {}; ship.supplies = 0;
    for (let k = 0; k < 300; k++) {
      p.cash = 0; p.node = node(g, 'NJ'); ship.held = 0;
      const c = cards(run(r.encounter(p)).steps)[0];
      expect(p.cash).toBeGreaterThanOrEqual(0);
      expect(c.text.split('\n')[0]).not.toMatch(/（/);
      expect(SS_ENCOUNTERS.find(e => e.id === c.local)!.cargo ?? false).toBe(false);
      ship.cargo = {}; ship.paid = {}; ship.deck = []; ship.supplies = 0; p.cards = []; p.tools.fill(0);
    }
  });

  it('an end that cannot come true on this ship stands in with something near it', () => {
    const g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p);
    for (const x of g.players) x.cards = [];
    p.cash = 50000; ship.cargo = {}; ship.paid = {}; ship.supplies = 0;
    let c = cards(meet(r, p, 'ss-e-reef', '走捷徑', 'good').steps)[0];
    expect(c.text).toContain('可惜船上沒有貨'); expect(p.cash).toBe(52000);
    c = cards(meet(r, p, 'ss-e-pirates', '交買路錢', 'bad').steps)[0];
    expect(c.text).toContain('好在船上沒有貨'); expect(p.cash).toBe(50000);
    c = cards(meet(r, p, 'ss-e-storm', '繞開它', 'bad', 'supply').steps)[0];
    expect(c.text).toContain('餓著肚子'); expect(ship.morale).toBe(-10);
    ship.cargo = { 茶葉: ship.hold }; ship.paid = { 茶葉: 1200 * ship.hold };
    c = cards(meet(r, p, 'ss-e-storm', '繞開它', 'good').steps)[0];
    expect(c.text).toContain('貨倉放不下'); expect(ship.morale).toBe(10); expect(ship.supplies).toBe(0);
    const pts = p.points;
    meet(r, p, 'ss-e-leak', '停船修補', 'good');
    expect(ship.guard).toBe(true);
    c = cards(meet(r, p, 'ss-e-leak', '停船修補', 'good').steps)[0];
    expect(c.text).toContain('已經有一道護身'); expect(p.points).toBe(pts + 30);
    meet(r, p, 'ss-e-omen', '不當回事', 'bad');
    expect(ship.jinx).toBe(true);
    ship.morale = undefined;
    meet(r, p, 'ss-e-omen', '不當回事', 'bad');
    expect(ship.morale).toBe(-10);
    p.cash = 0;
    c = cards(meet(r, p, 'ss-e-bet', '不賭', 'good').steps)[0];
    expect(c.text).not.toMatch(/undefined/);
  });

  it('a 護身 wards the next disaster off (not a small loss), a 晦氣 doubles it, morale is for the next port only', () => {
    const g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p);
    for (const x of g.players) x.cards = [];
    ship.supplies = 4; p.cash = 100000;
    meet(r, p, 'ss-e-mazu', '擺香案', 'good');
    expect(ship.guard).toBe(true); expect(p.cash).toBe(99500);
    meet(r, p, 'ss-e-storm', '繞開它', 'bad', 'supply');
    expect(ship.supplies).toBe(3); expect(ship.guard).toBe(true);
    const c = cards(meet(r, p, 'ss-e-ransom', '交錢', 'bad').steps)[0];
    expect(c.text).toContain('護身用掉了');
    expect(p.cash).toBe(97500); expect(ship.guard).toBe(false);
    meet(r, p, 'ss-e-omen', '不當回事', 'bad');
    meet(r, p, 'ss-e-reef', '走捷徑', 'bad');
    expect(ship.supplies).toBe(1); expect(ship.jinx).toBe(false);
    meet(r, p, 'ss-e-storm', '硬闖過去', 'good', 'morale');
    const port = Object.keys(SS_PORTS).find(c => r.sellPrice(c, '茶葉') > 0 && !r.forSale(c).includes('茶葉'))!;
    expect(r.sellPrice(port, '茶葉', p)).toBeGreaterThan(r.sellPrice(port, '茶葉'));
    expect(r.priceNote(port, '茶葉', p)).toContain('士氣 +20%');
    p.node = node(g, port);
    run(g.land(p), () => null);
    expect(r.sellPrice(port, '茶葉', p)).toBe(r.sellPrice(port, '茶葉'));
  });

  it('held: the ship is taken to a gate of the last region opened and sits its days out', () => {
    const g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p);
    for (const x of g.players) x.cards = [];
    r.s.open.push('西洋');
    p.node = node(g, 'QZ');
    meet(r, p, 'ss-e-forbidden', '摸黑前進', 'bad');
    expect(p.node).toBe(node(g, 'G1'));
    const days = ship.held!;
    expect(days).toBeGreaterThanOrEqual(3); expect(days).toBeLessThanOrEqual(5);
    for (let k = 0; k < days; k++) expect(run(r.turnHold(g, p)).value).toBe(true);
    expect(run(r.turnHold(g, p)).value).toBe(false);
    // no gate opened yet: held where it is
    const g2 = newGame(3), r2 = rules(g2), q = g2.players[0];
    q.cards = []; q.node = node(g2, 'QZ');
    meet(r2, q, 'ss-e-plague', '繼續趕路', 'bad');
    expect(q.node).toBe(node(g2, 'QZ')); expect(r2.ship(q).held).toBeGreaterThanOrEqual(3);
  });

  it('a gift is a card or a tool that works at sea and costs less than 100 點券 (the user 2026-12-08); a thief takes a card or a tool, a 補給 when there is neither', () => {
    const held = (p: Game['players'][number]) => p.cards.length + p.tools.reduce((a, b) => a + b, 0);
    {
      // what may be given: every sea card but the 天使卡 (160), the cheap tools — no 飛彈 (200 at sea), no 傳送機
      const g = newGame(3), r = rules(g), p = g.players[0];
      p.cards = []; p.tools.fill(0);
      const pool = r.giftPool(p);
      expect(pool.filter(x => x.card).map(x => x.card).sort((a, b) => a - b)).toEqual(SS_SEA_CARDS.filter(id => id !== 9).sort((a, b) => a - b));
      expect(pool.filter(x => x.tool).map(x => x.tool).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 8]);
      expect(SS_GIFT_UNDER).toBe(100);
    }
    let gotCard = 0, gotTool = 0;
    for (let seed = 1; seed <= 40; seed++) for (const [id, label] of [['ss-e-reef', '走大路'], ['ss-e-passenger', '載他一程']]) {
      const g = newGame(seed), r = rules(g), p = g.players[0];
      p.cards = []; p.tools.fill(0);
      const met = meet(r, p, id, label, 'good', 'gift').steps, c = cards(met)[0];
      expect(held(p)).toBe(1);
      // shown as a card square of the city shows its card: the '?' turning over the ship first (the user 2026-12-08)
      expect(met.filter(x => x.t === 'fx' && (x.kind === 'card-received' || x.kind === 'tool-received')).map(x => (x.data as { flip?: boolean }).flip)).toEqual([true]);
      if (p.cards.length) { gotCard++; expect(r.giftPool(g.players[1]).some(x => x.card === p.cards[0]) || SS_SEA_CARDS.includes(p.cards[0])).toBe(true); expect(p.cards[0]).not.toBe(9); expect(c.text).toMatch(/得到一張.+卡（.+）$/); }
      else { gotTool++; expect([1, 2, 3, 4, 8]).toContain(p.tools.findIndex(n => n > 0) + 1); expect(c.text).toMatch(/得到一個.+（.+）$/); }
    }
    expect(gotCard).toBeGreaterThan(0); expect(gotTool).toBeGreaterThan(0);
    // some encounters give one BESIDES what they do — on their good end or their bad one (the user 2026-12-08: 「不管好事件
    // 還是壞事件 都挑幾種，除了事件本身外 額外可以獲得一個卡片或道具」)
    expect(Object.values(SS_BONUS_GIFT).filter(t => t === 'good')).toHaveLength(5); expect(Object.values(SS_BONUS_GIFT).filter(t => t === 'bad')).toHaveLength(5);
    for (const [id, tone] of Object.entries(SS_BONUS_GIFT)) {
      const e = SS_ENCOUNTERS.find(x => x.id === id)!;
      expect(e, id).toBeTruthy();
      for (const side of ['good', 'bad'] as const) {
        const g = newGame(5), r = rules(g), p = g.players[0], ship = r.ship(p);
        for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
        p.cards = []; p.tools.fill(0); p.cash = 200000; ship.supplies = 3; ship.cargo = { 茶葉: 4 }; ship.paid = { 茶葉: 4000 };
        const i = e.options.findIndex(o => o[side].some(x => x.effect.t !== 'gift' && x.effect.t !== 'stolen'));
        const k = e.options[i][side].findIndex(x => x.effect.t !== 'gift' && x.effect.t !== 'stolen');
        const steps = run(r.encounter(p, e, { option: i, tone: side, k })).steps;
        expect(held(p), `${id} ${side}`).toBe(side === tone ? 1 : 0);
        expect(steps.some(x => x.t === 'say' && /另外還有一份意外的收穫|不過這一趟也不算白折騰/.test(String(x.text))), `${id} ${side}`).toBe(side === tone);
      }
    }
    const g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p);
    const thief = () => cards(meet(r, p, 'ss-e-repair', '派木匠過去', 'bad').steps)[0].text;
    p.cards = [21]; p.tools.fill(0); ship.supplies = 2;
    expect(thief()).toContain('被偷走一張免罪卡');
    expect(p.cards).toEqual([]); expect(ship.supplies).toBe(2);
    p.tools[7] = 1;
    expect(thief()).toContain('被偷走一個遙控骰子');
    expect(p.tools[7]).toBe(0);
    thief();
    expect(ship.supplies).toBe(1);
    ship.supplies = 0;
    expect(thief()).toContain('什麼也沒丟');
  });

  it('免費卡 stops a robbery above 5,000, 免罪卡 being held; the 天使卡 stops no disaster any more (the user 2026-12-08: it builds a village)', () => {
    const used = (steps: Record<string, unknown>[]) => steps.filter(x => x.t === 'fx' && x.kind === 'card').map(x => (x.data as { card: number }).card);
    let g = newGame(3), r = rules(g), p = g.players[0], ship = r.ship(p);
    const storm = () => used(meet(r, p, 'ss-e-storm', '硬闖過去', 'bad').steps), robbed = () => used(meet(r, p, 'ss-e-smallpirates', '敲鑼放銃', 'bad').steps);
    // the 天使卡 stays in hand: a supply goes, then the boxes
    p.cards = [9]; ship.supplies = 1; ship.cargo = { 茶葉: 10 }; ship.paid = { 茶葉: 12000 };
    expect(storm()).toEqual([]);
    expect(ship.supplies).toBe(0); expect(p.cards).toEqual([9]);
    expect(storm()).toEqual([]);
    expect(ship.cargo.茶葉 ?? 0).toBeLessThan(10); expect(p.cards).toEqual([9]);
    // 免費卡: not for a small sum, for a large one
    p.cards = [20, 9]; p.cash = 100000;
    expect(robbed()).toEqual([]);
    expect(p.cash).toBeLessThan(100000); expect(p.cards).toEqual([20, 9]);
    p.cash = 1000000;
    expect(robbed()).toEqual([20]);
    expect(p.cash).toBe(1000000); expect(p.cards).toEqual([9]);
    // 免罪卡: not held, not carried off
    p.cards = [21]; r.s.open.push('西洋'); p.node = node(g, 'QZ');
    expect(used(meet(r, p, 'ss-e-forbidden', '摸黑前進', 'bad').steps)).toEqual([21]);
    expect(p.node).toBe(node(g, 'QZ')); expect(ship.held ?? 0).toBe(0);
    // a human is asked, with the loss in view, and may say no
    g = newGame(3, true); r = rules(g); p = g.players[0]; ship = r.ship(p);
    p.placed = true; p.whoPlays = 1; p.cards = [20]; p.cash = 1000000;
    const asked: string[] = [];
    meet(r, p, 'ss-e-smallpirates', '敲鑼放銃', 'bad', undefined, q => { asked.push(String((q.q as { text: string } | undefined)?.text ?? q.text)); return false; });
    expect(asked).toHaveLength(1); expect(asked[0]).toContain('是否使用免費卡擋掉？');
    expect(p.cash).toBeLessThan(1000000); expect(p.cards).toEqual([20]);
    p.cash = 1000000;
    meet(r, p, 'ss-e-smallpirates', '敲鑼放銃', 'bad', undefined, () => true);
    expect(p.cash).toBe(1000000); expect(p.cards).toEqual([]);
  });

  it('the sea has no 物價指數 (the user 2026-12-08: 「整個地圖 沒有物價指數，把物價指數去掉」): it stays 1 however rich the ships are', () => {
    const g = newGame(3), r = rules(g);
    for (const x of g.players) { x.placed = true; x.whoPlays = 2; x.cash = 5e7; x.bank = 5e7; }
    expect(r.noPriceIndex).toBe(true);
    g.updatePriceIndex(); expect(g.priceIndex).toBe(1);
    // (a save from before: back to 1 at the next turn)
    g.priceIndex = 4;
    run(r.turnHold(g, g.players[0])); expect(g.priceIndex).toBe(1);
    expect([...SS_RESORT_FEE]).toEqual([1000, 3000, 5000]); expect([...SS_MALL_FEE]).toEqual([1000, 3000, 6000]);
  });

  it('地獄\'s computers like their 飛彈 (the user 2026-12-08: 「地獄難度的電腦 比較喜歡用飛彈」): bought first at a 道具店, fired at the fullest rival ship out of the clouds', () => {
    const g = newGame(11), r = rules(g), [a, b, c] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 2; x.tools.fill(0); x.cards = []; }
    const level = (n: number) => { (g as unknown as { aiLevel: () => number }).aiLevel = () => n; };
    a.node = node(g, 'NJ'); g.players[3].node = node(g, 'NJ');
    const home = g.node(a.node);
    const off = g.board.nodes.filter(n => r.regionOf.get(n.id) === '南洋' && !g.board.seaKeys?.[n.id] && !g.board.specials?.[n.id]
      && (Math.abs(n.x - home.x) > SS_AI_MISSILE.clear * 3 || Math.abs(n.y - home.y) > SS_AI_MISSILE.clear * 3));
    const spot = off[0], other = off.find(n => Math.abs(n.x - spot.x) > 300 || Math.abs(n.y - spot.y) > 300)!;
    b.node = spot.id; c.node = other.id;
    Object.assign(r.ship(b), { hold: 30, supplies: 2, cargo: { 絲綢: 6 }, paid: { 絲綢: 6000 } });
    Object.assign(r.ship(c), { hold: 30, supplies: 0, cargo: { 絲綢: 20 }, paid: { 絲綢: 20000 } });
    a.tools[6] = 1;
    // the other levels keep to the original's judgement
    level(2); expect(r.aiMissile(a)).toBe(0);
    level(3); expect(r.aiMissile(a)).toBe(c.node);   // (the fullest)
    // nothing worth it aboard, a ship beside its own, none left: not fired
    r.ship(c).cargo = { 絲綢: 3 }; expect(r.aiMissile(a)).toBe(b.node);
    r.ship(b).cargo = { 絲綢: 2 }; expect(r.aiMissile(a)).toBe(0);
    r.ship(c).cargo = { 絲綢: 20 }; c.node = a.node; expect(r.aiMissile(a)).toBe(0);
    c.node = other.id;
    const out = run(r.aiTools(g, a));
    expect(out.value).toBe(true); expect(a.tools[6]).toBe(0);
    expect(Object.values(r.ship(c).cargo).reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(8);   // (40–70 % of a hold of 30)
    expect(r.aiMissile(a)).toBe(0);
    // the shop: 飛彈 first, two aboard
    a.points = 1000; a.node = g.board.nodes.find(n => n.event === 15)!.id;
    run(g.land(a));
    expect(a.tools[6]).toBeGreaterThanOrEqual(SS_AI_MISSILE.keep); expect(a.points).toBeLessThanOrEqual(1000 - 2 * SS_TOOL_PRICE[7]);
    level(2); b.points = 1000; b.tools.fill(0); b.node = a.node;
    run(g.land(b));
    expect(b.tools[6]).toBeLessThanOrEqual(1);
  });

  it('天使卡 at sea builds one of the player\'s own villages to level 3 at once (the user 2026-12-08: 「天使卡改成升級指定的村莊吧。一下升到3級」)', () => {
    const g = newGame(8, true), r = rules(g), [a, b, c] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const ids = [...new Set(Object.values(g.board.seaKeys!).filter(v => v.startsWith('V')).map(v => Number(v.slice(1))))].slice(0, 5);
    const vnode = (id: number) => Number(Object.entries(g.board.seaKeys!).find(([, v]) => v === `V${id}`)![0]);
    const [v1, v2, v3, v4, v5] = ids;
    r.s.villages = { [v1]: { n: 1, owner: a.id, kind: 'mall', lv: 1 }, [v2]: { n: 1, owner: a.id }, [v3]: { n: 1, owner: b.id, kind: 'resort', lv: 1 },
      [v4]: { n: 1, owner: a.id, kind: 'coach', lv: 3 }, [v5]: { n: 1 } };
    // only his own, with something built, not yet at the top — wherever they are; a village with nothing built: no
    // (the user 2026-12-08: 「不能用在沒有村莊的村莊上」)
    expect(r.angelVillages(a).map(x => x.id)).toEqual([v1]);
    const cards = g.cards as unknown as { play(p: unknown, id: number, human: boolean): Flow<boolean> };
    const play = (p: typeof a, human: boolean, pick: number, kind = 1) => {
      p.cards = [9];
      const res = run(cards.play(p, 9, human), q => (q.t === 'pick-node' ? pick : q.t === 'choose' ? kind : true));
      return { ok: res.value, steps: res.steps };
    };
    const ship = r.ship(a);
    ship.rep = 5; ship.supplies = 0;
    let out = play(a, true, vnode(v1));
    const asked = out.steps.find(x => x.t === 'pick-node')!;
    expect(asked.nodes).toEqual([vnode(v1)]); expect(asked.cancellable).toBe(true);
    expect(out.ok).toBe(true); expect(a.cards).toEqual([]);
    expect(r.s.villages[v1]).toMatchObject({ kind: 'mall', lv: 3, owner: a.id }); expect(ship.rep).toBe(5 + SS_VILLAGE_TOP_REP); expect(ship.supplies).toBe(0);
    expect(r.villageRep(v1)).toBe(SS_VILLAGE_HEAD_REP + SS_VILLAGE_TOP_REP);
    // nothing built: not with this card; none left: the card is kept; cancelled: kept
    out = play(a, true, vnode(v2));
    expect(out.ok).toBe(false); expect(a.cards).toEqual([9]); expect(r.s.villages[v2].kind).toBeUndefined(); expect(ship.rep).toBe(5 + SS_VILLAGE_TOP_REP);
    expect(out.steps.some(x => x.t === 'pick-node')).toBe(false);
    r.s.villages[v1].lv = 2;
    expect(play(a, true, 0).ok).toBe(false); expect(a.cards).toEqual([9]); expect(r.s.villages[v1].lv).toBe(2);
    expect(play(b, true, vnode(v1)).ok).toBe(false);   // (somebody else's village)
    // a computer: when it has such a village — the lowest first
    expect(r.aiCardEffect(g, c, 9)).toBe(false);
    r.s.villages[v3] = { n: 1, owner: c.id };
    expect(r.aiCardEffect(g, c, 9)).toBe(false);   // (nothing built on it)
    r.s.villages[v5] = { n: 1, owner: c.id, kind: 'resort', lv: 2 }; r.s.villages[v3] = { n: 1, owner: c.id, kind: 'mall', lv: 1 };
    expect(r.aiCardEffect(g, c, 9)).toBe(true);
    expect(play(c, false, 0).ok).toBe(true);
    expect(r.s.villages[v3]).toMatchObject({ kind: 'mall', lv: 3 }); expect(r.s.villages[v5].lv).toBe(2);
  });

  it('嫁禍卡 sends a disaster to another ship before its size is known; that ship may stop it or pass it on', () => {
    const g = newGame(3), r = rules(g), p = g.players[0];
    for (const x of g.players) { x.placed = true; x.whoPlays = 2; x.cards = []; x.cash = 100000; r.ship(x).supplies = 0; }
    p.cards = [19];
    const { steps } = meet(r, p, 'ss-e-smallpirates', '敲鑼放銃', 'bad');
    const boards = cards(steps);
    expect(boards).toHaveLength(1); expect(boards[0].text).toContain('眼看就要破財了');
    expect(p.cards).toEqual([]); expect(p.cash).toBe(100000);
    const hit = g.players.filter(x => x.cash < 100000);
    expect(hit).toHaveLength(1); expect(hit[0].id).not.toBe(p.id);
    // the one framed holds a 免罪卡: nobody is held
    for (const x of g.players) { x.cards = x.id === p.id ? [19] : [21]; }
    meet(r, p, 'ss-e-plague', '繼續趕路', 'bad');
    expect(g.players.every(x => !r.ship(x).held)).toBe(true);
    expect(g.players.filter(x => x.id !== p.id && x.cards.length === 0)).toHaveLength(1);
    // passed on in turn: every 嫁禍卡 on the way is used up, the last ship takes it
    for (const x of g.players) { x.cards = x.id < 2 ? [19] : []; x.cash = 100000; }
    g.players[1].cards = [19]; g.players[2].cards = []; g.players[3].cards = [];
    meet(r, p, 'ss-e-collision', '不理他', 'bad');
    expect(p.cards).not.toContain(19);   // (this encounter's bad end hands out a card or a tool besides: SS_BONUS_GIFT)
    expect(g.players.filter(x => x.cash < 100000)).toHaveLength(1);
    // a human who says no takes it
    const g2 = newGame(3, true), r2 = rules(g2), q = g2.players[0];
    for (const x of g2.players) { x.placed = true; x.whoPlays = 1; }
    q.cards = [19]; q.cash = 100000;
    meet(r2, q, 'ss-e-smallpirates', '敲鑼放銃', 'bad', undefined, () => false);
    expect(q.cards).toEqual([19]); expect(q.cash).toBeLessThan(100000);
  });

  it('the 塘報 in force are listed with what each does and its days left', () => {
    const g = newGame(5), r = rules(g), p = g.players[0];
    r.s.named.push(...Object.keys(SS_PORTS));
    expect(r.newsList()).toEqual([]);
    for (const t of SS_NEWS) {
      r.s.news = [];
      run(r.tangbao(p, t));
      const [n] = r.newsList();
      expect(n.head.length, t.id).toBeGreaterThan(0);
      expect(n.days, t.id).toBeGreaterThanOrEqual(SS_NEWS_DAYS[0]); expect(n.days, t.id).toBeLessThanOrEqual(SS_NEWS_DAYS[1]);
      expect(n.note, t.id).toMatch(/[+−]\d+%$/);
      expect(n.note, t.id).not.toMatch(/undefined|null|NaN|[{}]/);
    }
    r.s.news = [];
    run(r.tangbao(p, tpl('ss-n-supply')));
    expect(r.newsList()[0].note).toBe('補給價 −50%');
  });

  it('the small events: on and back along the lane, 點券, a carry to a port', () => {
    for (const m of SS_MOVES) {
      const { r, p } = onLane(newGame(5), m.effect.t === 'port');
      p.points = 100;
      const c = cards(run(r.moveEvent(p, m), () => null).steps)[0];
      expect(c.tag, m.id).toBe('事件');
      expect(c.head + c.text, m.id).not.toMatch(/[{}]|undefined|NaN/);
    }
    let t = onLane(newGame(5));
    run(t.r.moveEvent(t.p, mv('ss-m-wind2')), () => null);
    expect(t.p.node).toBe(t.ahead.path[1]);
    t = onLane(newGame(5));
    run(t.r.moveEvent(t.p, mv('ss-m-against2')), () => null);
    expect(t.p.node).toBe(t.behind.path[1]);
    expect(t.ship.dest).toBe(t.ahead.to);
    expect(t.g.node(t.p.node).adjacent).toContain(t.ship.path[0]);   // the course on is kept
    expect(t.ship.path.length).toBe(t.ahead.path.length + 2);
    // back never onto the station left
    t = onLane(newGame(5));
    t.p.node = t.behind.path[t.behind.path.length - 2]; t.ship.path = [];
    run(t.r.moveEvent(t.p, mv('ss-m-against2')), () => null);
    expect(t.r.isStation(t.p.node)).toBe(false);
    t = onLane(newGame(5));
    t.p.points = 10;
    run(t.r.moveEvent(t.p, mv('ss-m-m20')), () => null);
    expect(t.p.points).toBe(0);
    t = onLane(newGame(5), true);
    run(t.r.moveEvent(t.p, mv('ss-m-ahead')), () => null);
    expect(t.p.node).toBe(t.ahead.to);
    expect(t.r.s.known).toContain(t.r.code.get(t.ahead.to));   // the port was entered
    t = onLane(newGame(5));
    const sea = t.r.regionOf.get(t.p.node);
    run(t.r.moveEvent(t.p, mv('ss-m-convoy')), () => null);
    expect(t.r.regionOpen(SS_PORTS[t.r.code.get(t.p.node) ?? '']?.region)).toBe(true); expect(t.r.code.get(t.p.node)).not.toBe('NJ');   // (a port of a sea already open)
    // a port of this sea, seen or not
    t = onLane(newGame(5));
    run(t.r.moveEvent(t.p, mv('ss-m-weed')), () => null);
    expect(SS_PORTS[t.r.code.get(t.p.node) ?? '']?.region).toBe(sea);
    // over the whole chart (the user 2026-12-08: 「在第三個海域 也有可能被傳送到第一個海域 從頭開始走的」): any port of any sea
    // already open — never one of a sea still shut, never 南京
    {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        const w = onLane(newGame(seed));
        w.r.s.open.push('西洋', '西域');
        run(w.r.moveEvent(w.p, mv(seed % 2 ? 'ss-m-fog' : 'ss-m-lost')), () => null);
        const c = w.r.code.get(w.p.node) ?? '';
        expect(SS_PORTS[c], String(seed)).toBeTruthy(); expect(c).not.toBe('NJ');
        expect(['南洋', '西洋', '西域']).toContain(SS_PORTS[c].region);
        expect(w.r.ship(w.p)).toMatchObject({ from: 0 });
        seen.add(SS_PORTS[c].region);
      }
      expect([...seen].sort()).toEqual(['南洋', '西洋', '西域'].sort());
    }
    // drawn (the user 2026-12-08: 「60%港口傳送 20%傳送到未被發現的村莊（如果解鎖海域村莊全被發現，那麼這個就不再出現） 20%其他事件」):
    // the kind first — and with every village of the open seas found, the ports take the villages' share (80 / 20)
    {
      const N = 400, tally = (found: boolean) => {
        let ports = 0, villages = 0;
        for (let seed = 1; seed <= N; seed++) {
          const w = onLane(newGame(seed));
          if (found) for (const v of w.r.hiddenVillages()) w.r.s.villages[v.id] = { ...(w.r.s.villages[v.id] ?? { n: 0 }), owner: w.g.players[1].id };
          const head = String(cards(run(w.r.moveEvent(w.p), () => null).steps)[0]?.head ?? '');
          if (/^到了.+港$/.test(head)) ports++;
          if (head === '到了一座沒人到過的村莊') villages++;
        }
        return { ports, villages };
      };
      const a = tally(false);
      expect(a.ports).toBeGreaterThan(N * 0.52); expect(a.ports).toBeLessThan(N * 0.68);
      expect(a.villages).toBeGreaterThan(N * 0.13); expect(a.villages).toBeLessThan(N * 0.27);
      const b = tally(true);
      expect(b.villages).toBe(0);
      expect(b.ports).toBeGreaterThan(N * 0.72); expect(b.ports).toBeLessThan(N * 0.88);
    }
    // to a village nobody has found yet: one of a sea already open, with no 村長 — the ship is set down on it, its course
    // dropped; a village with a 村長 or of a sea still shut is never the one
    {
      const seas = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const w = onLane(newGame(seed));
        if (seed % 2) w.r.s.open.push('西洋');
        const open = w.r.hiddenVillages(), taken = open[0];
        expect(open.length, String(seed)).toBeGreaterThan(0);
        w.r.s.villages[taken.id] = { ...(w.r.s.villages[taken.id] ?? { n: 0 }), owner: w.g.players[1].id };
        expect(w.r.hiddenVillages().map(v => v.id)).not.toContain(taken.id);
        const st = run(w.r.moveEvent(w.p, mv(['ss-m-smoke', 'ss-m-fisher', 'ss-m-birds', 'ss-m-shelter'][seed % 4])), () => null).steps;
        expect(cards(st)[0].head).toBe('到了一座沒人到過的村莊');
        const key = w.g.board.seaKeys?.[w.p.node] ?? '';
        expect(key, String(seed)).toMatch(/^V\d+$/); expect(key).not.toBe(`V${taken.id}`);
        expect(open.map(v => `V${v.id}`)).toContain(key);
        expect(w.r.regionOpen(w.r.regionOf.get(w.p.node))).toBe(true);
        expect(w.r.ship(w.p)).toMatchObject({ dest: 0, from: 0, path: [] });
        seas.add(w.r.regionOf.get(w.p.node) ?? '');
      }
      expect(seas.has('南洋')).toBe(true); expect(seas.has('西洋')).toBe(true);
      // none left: the event cannot be forced either, and nothing moves
      const w = onLane(newGame(3));
      for (const v of w.r.hiddenVillages()) w.r.s.villages[v.id] = { ...(w.r.s.villages[v.id] ?? { n: 0 }), owner: w.g.players[1].id };
      expect(w.r.hiddenVillages()).toEqual([]);
    }
    // any port of the open seas, seen or not: entered, its picture another event's
    t = onLane(newGame(5));
    t.r.s.named.length = 0; t.r.s.known.length = 0;
    const fog = cards(run(t.r.moveEvent(t.p, mv('ss-m-fog')), () => null).steps)[0], at = t.r.code.get(t.p.node) ?? '';
    expect(t.r.regionOpen(SS_PORTS[at]?.region)).toBe(true); expect(at).not.toBe('NJ'); expect(t.r.s.known).toContain(at);
    expect((fog as unknown as { id: string }).id).toBe('ss-m-against3'); expect(fog.head).toBe(`到了${SS_PORTS[at].name}港`); expect(fog.text).toContain(`${SS_PORTS[at].name}港`);
    // the port after the one ahead: a port a lane on from it runs to, never back where the ship came from
    let skipped = 0;
    {
      const g = newGame(5), r = rules(g), p = g.players[0], ship = r.ship(p);
      for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
      for (const a of Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === '南洋' && c !== 'NJ')) for (const w of r.routes(node(g, a))) {
        if (w.path.length < 3) continue;
        const A = node(g, a), sq = w.path[0];
        const on = r.choices(p, A, w.to).map(o => o.to).filter(n => SS_PORTS[r.code.get(n) ?? ''] && r.code.get(n) !== 'NJ' && r.regionOpen(SS_PORTS[r.code.get(n)!].region));
        p.node = sq; p.lastNode = w.path[1]; ship.dest = A; ship.from = w.to; ship.path = [A]; ship.nav = undefined;
        if ((r.routes(sq).find(x => x.to === A)?.path.length ?? 0) !== 1) continue;
        run(r.moveEvent(p, mv('ss-m-skip')), () => null);
        if (on.length) { skipped++; expect(on, a).toContain(p.node); expect(r.s.known).toContain(r.code.get(p.node)); }
        else expect(p.node, a).toBe(A);   // (none: the port ahead)
      }
    }
    expect(skipped).toBeGreaterThan(0);
  });

  it('four small events move the 幸運值: up or down 5–20 for 3–15 days, adding up, gone when the days are over', () => {
    const luck = SS_MOVES.filter(m => m.effect.t === 'luck');
    expect(luck.map(m => m.id)).toEqual(['ss-m-dolphin', 'ss-m-against3', 'ss-m-p50', 'ss-m-m10']);
    expect(luck.filter(m => m.effect.t === 'luck' && m.effect.up)).toHaveLength(2);
    const seen = new Set<number>(), spans = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) for (const m of luck) {
      const { g, r, p, ship } = onLane(newGame(seed)), base = r.luck(p), at = p.node;
      const c = cards(run(r.moveEvent(p, m), () => null).steps)[0];
      const [, sign, n, days] = c.head.match(/^幸運值 ([+−])(\d+)（(\d+) 天）$/)!;
      const v = Number(n), d = Number(days), up = m.effect.t === 'luck' && m.effect.up;
      expect(sign).toBe(up ? '+' : '−');
      expect([5, 10, 15, 20]).toContain(v); expect(d).toBeGreaterThanOrEqual(3); expect(d).toBeLessThanOrEqual(15);
      seen.add(v); spans.add(d);
      expect(p.node).toBe(at);
      expect(r.luck(p)).toBe(base + (up ? v : -v));
      expect(ship.lucky).toEqual([{ v: up ? v : -v, until: g.daysElapsed + d }]);
      g.daysElapsed += d - 1;
      expect(r.luck(p)).toBe(base + (up ? v : -v));
      g.daysElapsed += 1;
      expect(r.luck(p)).toBe(base);
    }
    expect(seen.size).toBe(4); expect(spans.size).toBeGreaterThanOrEqual(10);
    // two at once add up; the 幸運值 stays within 10–90
    const { r, p, ship } = onLane(newGame(3));
    ship.lucky = [{ v: 20, until: 99999 }, { v: 15, until: 99999 }];
    expect(r.luck(p)).toBe(75);
    ship.mazu = 3; ship.lucky.push({ v: 20, until: 99999 });
    expect(r.luck(p)).toBe(90);
    ship.mazu = 0; ship.lucky = [{ v: -20, until: 99999 }, { v: -20, until: 99999 }];
    expect(r.luck(p)).toBe(10);
  });

  it('塘報: every piece fills in its names, moves the prices it says for 30 days, at most six at once', () => {
    for (const n of SS_NEWS) {
      const g = newGame(9), r = rules(g), p = g.players[0];
      r.s.named.push('QZ', 'GZ');
      const c = cards(run(r.tangbao(p, n)).steps)[0];
      expect(r.s.news[0].port).not.toBe('NJ');
      expect(c.kind).toBe('news'); expect(c.category).toBe('塘報'); expect(c.local).toBe(n.id);
      expect(c.head + c.text, n.id).not.toMatch(/[{}]|undefined|NaN/);
      expect(r.s.news.length).toBe(1);
      expect(r.s.news[0].pct).toBeGreaterThanOrEqual(n.lo); expect(r.s.news[0].pct).toBeLessThanOrEqual(n.hi);
    }
    const g = newGame(9), r = rules(g), p = g.players[0];
    run(r.tangbao(p, tpl('ss-n-short1')));
    const it0 = r.s.news[0], x = it0.good!;
    const port = Object.keys(SS_PORTS).find(c => !r.forSale(c).includes(x))!;
    expect(r.newsShift(port, x, 'sell')).toBeCloseTo(it0.pct / 100);
    expect(r.newsShift(port, x, 'buy')).toBe(0);
    expect(r.priceNote(port, x)).toContain(`塘報 +${it0.pct}%`);
    const with1 = r.sellPrice(port, x);
    g.daysElapsed += 31; r.daily();
    expect(r.s.news.length).toBe(0);
    expect(r.sellPrice(port, x)).toBeLessThan(with1);
    run(r.tangbao(p, tpl('ss-n-supply')));
    expect(r.supplyPrice()).toBe(500);
    p.node = node(g, 'QZ');
    run(r.tangbao(p, tpl('ss-n-pirates')));
    expect(r.luck(p)).toBe(30);   // 南洋 is the only sea open: the news is about it
    for (const n of SS_NEWS.slice(0, 7)) run(r.tangbao(p, n));   // (the goods' news: no port is named yet)
    expect(r.s.news.length).toBe(6);
  });

  // ---------------------------------------------------------------- the computers' judgement (core/shengshi-ai.ts)

  /** A game whose four seats are computers of `level`, ready to play. */
  const crew = (level: number, seed = 7) => {
    const g = newGame(seed), r = rules(g);
    for (const p of g.players) { p.whoPlays = 2; p.placed = true; p.node = node(g, 'NJ'); }
    (g as unknown as { testLevels: number[] }).testLevels = [level, level, level, level];
    return { g, r, p: g.players[0], ship: r.ship(g.players[0]), cap: r.captain };
  };
  /** Sails p station by station by its captain's course (ports passed, not entered) until a station of `code`; the stations made. */
  const sailTo = (g: Game, p: Game['players'][number], code: string, max = 40) => {
    const r = rules(g), seen: string[] = [];
    let back = 0;
    for (let k = 0; k < max; k++) {
      const opts = r.choices(p, p.node, back).length ? r.choices(p, p.node, back) : r.choices(p, p.node, 0);
      const w = r.captain.course(p, opts);
      back = p.node; p.node = w.to;
      seen.push(r.code.get(w.to)!);
      if (r.code.get(w.to) === code) return seen;
    }
    return seen;
  };

  it('the levels at sea: the better one wanders less, plans its trade, keeps fewer 補給, answers a 遭遇 by its worth', () => {
    expect(SS_SAILORS.length).toBe(4);
    expect(SS_SAILORS.map(d => d.wander)).toEqual([...SS_SAILORS.map(d => d.wander)].sort((a, b) => b - a));
    expect(SS_SAILORS.map(d => d.choice)).toEqual([...SS_SAILORS.map(d => d.choice)].sort((a, b) => b - a));
    expect(SS_SAILORS.map(d => d.spend)).toEqual([...SS_SAILORS.map(d => d.spend)].sort((a, b) => a - b));
    expect(SS_SAILORS.map(d => d.plan)).toEqual([false, false, true, true]);
    expect(SS_SAILORS[3].wander).toBe(0); expect(SS_SAILORS[3].dice).toBe(2); expect(SS_SAILORS[0].dice).toBe(0);
    const { r, p, cap } = crew(2);
    expect(cap.dial(p)).toBe(SS_SAILORS[2]);
    expect(r.captain).toBe(cap);
  });

  it('a ship knows what it is for: the gate it can pay, 麻林 once every sea is open, 長崎關 and home once it would pass', () => {
    for (const level of [1, 2, 3]) {
      const { g, r, p, ship, cap } = crew(level, 11);
      (SS_SAILORS[level] as { wander: number }).wander = 0;   // (中級 goes astray one time in ten: not in this test)
      // short of 聲望: no gate is made for
      p.cash = 400000; ship.rep = 0;
      expect(cap.canPay(p, '西洋')).toBe(false);
      // 聲望 39 with any money: still not (money stands for none at a pass); 40 and the price in hand: the 西洋關, by the shortest way
      ship.rep = 39;
      expect(cap.canPay(p, '西洋')).toBe(false);
      ship.rep = 40;
      expect(cap.canPay(p, '西洋')).toBe(true);
      expect(sailTo(g, p, 'G1').pop(), `level ${level}`).toBe('G1');
      // every sea open: 麻林 first
      r.s.open.push('西洋', '西域', '東非');
      p.node = node(g, 'NJ');
      expect(cap.nextShut()).toBeUndefined(); expect(cap.homeward(p)).toBe(false);
      expect(sailTo(g, p, 'ML', 60).pop(), `level ${level}`).toBe('ML');
      // 麻林 seen, 聲望 500, five kinds aboard: 長崎關, then 南京
      ship.ports.push('ML'); ship.rep = 500;
      ship.cargo = { 茶葉: 1, 青花瓷: 1, 雲錦: 1, 胡椒: 1, 象牙: 1 }; ship.paid = { 茶葉: 1000, 青花瓷: 1000, 雲錦: 1000, 胡椒: 1000, 象牙: 1000 };
      // …and a million of 總資產 (the user 2026-12-07): short of it the ship is not racing home yet
      expect(r.homeCheck(p).ok).toBe(false); expect(cap.racing(p)).toBe(false);
      p.bank = SS_HOME_WEALTH;
      expect(r.homeCheck(p).ok).toBe(true); expect(cap.homeward(p)).toBe(true); expect(cap.racing(p)).toBe(true);
      expect(sailTo(g, p, 'G5', 60).pop(), `level ${level}`).toBe('G5');
      expect(sailTo(g, p, 'NJ', 3).pop(), `level ${level}`).toBe('NJ');
      // a port on the way home is not entered
      expect(cap.enter(p, 'QZ')).toBe(false);
    }
    SS_SAILORS[1].wander = 10;
  });

  it('a planner sells where a known port pays most and fills its hold with what earns most; the simple rules sell a tenth over cost', () => {
    const plan = crew(3, 11), simple = crew(0, 11);
    for (const { r } of [plan, simple]) r.s.known.push(...Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === '南洋'));
    // 茶葉 aboard at cost; the 南洋 port that pays least for it and the one that pays most
    const tea = SS_GOODS.find(x => x.name === '茶葉')!;
    const buyers = Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === '南洋' && c !== 'NJ' && plan.r.sellPrice(c, '茶葉', plan.p) > tea.price * 1.1)
      .sort((a, b) => plan.r.sellPrice(a, '茶葉', plan.p) - plan.r.sellPrice(b, '茶葉', plan.p));
    const low = buyers[0], high = buyers[buyers.length - 1];
    expect(plan.r.sellPrice(high, '茶葉', plan.p)).toBeGreaterThan(plan.r.sellPrice(low, '茶葉', plan.p) * 1.25);
    for (const { p, ship } of [plan, simple]) { ship.cargo = { 茶葉: 6 }; ship.paid = { 茶葉: 6 * tea.price }; p.cash = 60000; }
    plan.p.node = node(plan.g, low); simple.p.node = node(simple.g, low);
    expect(simple.cap.sells(simple.p, low)).toEqual([['茶葉', 6]]);      // a tenth over cost: sold
    expect(plan.cap.sells(plan.p, low)).toEqual([]);                    // a known port pays a quarter more: kept
    plan.p.node = node(plan.g, high);
    expect(plan.cap.sells(plan.p, high)).toEqual([['茶葉', 6]]);
    // boxes a 行會 asked for are not for sale; on the way home one of each kind stays aboard
    plan.ship.quests = [{ kind: 'cargo', star: 1, good: '茶葉', n: 4, reward: 3000, due: 99 }];
    expect(plan.cap.sells(plan.p, high)).toEqual([['茶葉', 2]]);
    plan.ship.quests = [];
    plan.r.s.open.push('西洋', '西域', '東非'); plan.ship.ports.push('ML');
    expect(plan.cap.sells(plan.p, high)).toEqual([['茶葉', 5]]);
    plan.r.s.open.length = 0;
    // buying: what the hold takes, the cash in hand kept (a quarter of the ship's worth, 10,000 at least)
    plan.ship.cargo = {}; plan.ship.paid = {}; plan.ship.supplies = 3; plan.p.cash = 60000;
    const buys = plan.cap.buys(plan.p, high), cost = buys.reduce((a, [x, n]) => a + n * plan.r.buyPrice(high, x, plan.p), 0);
    expect(buys.length).toBeGreaterThan(0);
    expect(buys.reduce((a, [, n]) => a + n, 0)).toBeLessThanOrEqual(plan.ship.hold - 3);
    expect(plan.p.cash - cost).toBeGreaterThanOrEqual(15000);
    for (const [x] of buys) expect(plan.r.forSale(high)).toContain(x);
    // going for a pass (聲望 enough, cash and cargo worth its price): the pass's price is not spent
    plan.ship.rep = 40; plan.p.cash = 160000;
    expect(plan.cap.bids(plan.p)).toBe('西洋');
    expect(plan.cap.buys(plan.p, high)).toEqual([]);
    plan.p.cash = 260000;
    expect(plan.cap.buys(plan.p, high).reduce((a, [x, n]) => a + n * plan.r.buyPrice(high, x, plan.p), 0)).toBeLessThanOrEqual(100000);
    simple.ship.rep = 25; simple.p.cash = 170000; simple.ship.cargo = {}; simple.ship.paid = {};
    expect(simple.cap.bids(simple.p)).toBeUndefined();                  // 簡單 does not save for it
  });

  it('the dice: 困難 all its sail gives, a gate ahead or not (its pass is sold in passing); 地獄 slows down for a 學院 with 發現物 aboard', () => {
    const { g, r, p, ship, cap } = crew(2, 11);
    ship.sail = 2; ship.rep = 25; p.cash = 200000;
    const way = r.routes(node(g, 'G1')).sort((a, b) => b.path.length - a.path.length)[0];   // a lane to the gate, sailed backwards
    const lane = [...way.path].reverse().slice(1).concat(node(g, 'G1'));
    for (const L of [4, 7, 10]) {
      if (lane.length < L) continue;
      ship.path = lane.slice(-L); p.dice = 0;
      cap.dice(p);
      expect(p.dice, `${L} squares off`).toBe(3);
    }
    // 地獄: a 學院 three squares on with finds aboard — one die lands there most often
    const hell = crew(3, 11), academy = Object.entries(hell.g.board.specials ?? {}).find(([, v]) => v === 'academy')!;
    const at = Number(academy[0]), fromSt = [...hell.r.code.keys()].find(n => hell.r.routes(n).some(w => w.path.includes(at)))!;
    const w = hell.r.routes(fromSt).find(x => x.path.includes(at))!, i = w.path.indexOf(at);
    hell.ship.sail = 2; hell.ship.finds = [0, 1, 2]; hell.p.cash = 50000;
    if (i >= 1 && i <= 5) {
      hell.p.node = i >= 3 ? w.path[i - 3] : fromSt;
      hell.ship.path = w.path.slice(i >= 3 ? i - 2 : 0);
      hell.cap.dice(hell.p);
      expect(hell.p.dice).toBe(1);
    }
  });

  it('a yard, a 行會, a village: the better level buys every step it can pay, takes the quest it can finish, feasts where it may find', () => {
    const hell = crew(3, 11), easy = crew(0, 11);
    // 120,000 in hand: 簡單 wants three times the price (the hold: 50,000), 地獄 half again
    hell.p.cash = 120000; easy.p.cash = 120000;
    expect(easy.cap.upgrade(easy.p)).toBeUndefined();
    expect(hell.cap.upgrade(hell.p)).toBe('hold');
    easy.p.cash = 200000;
    expect(easy.cap.upgrade(easy.p)).toBe('hold');
    // the parts each level upgrades at all (the user 2026-12-06): 簡單 only the 貨倉, 中級 and 困難 never the 媽祖像, 地獄 everything
    expect(SS_SAILORS.map(d => [...d.parts].sort().join())).toEqual(['hold', 'hold,sail', 'hold,sail', 'hold,mazu,sail']);
    for (const lv of [0, 1, 2, 3]) {
      const c = crew(lv, 11), bought = new Set<string>();
      c.p.cash = 5e7;
      for (let k = 0; k < 20; k++) { const u = c.cap.upgrade(c.p); if (!u) break; bought.add(u); c.ship[u === 'hold' ? 'holdLv' : u] += 1; if (u === 'hold') c.ship.hold += 5; }
      expect([...bought].sort().join(), `level ${lv}`).toBe([...SS_SAILORS[lv].parts].sort().join());
    }
    // quests: a letter to a sea still shut cannot be delivered; boxes already aboard can be handed in
    hell.ship.cargo = { 茶葉: 4 }; hell.ship.paid = { 茶葉: 8000 };
    const far = Object.keys(SS_PORTS).find(c => SS_PORTS[c].region === '西域')!;
    const offers = [
      { kind: 'letter' as const, star: 3, port: far, reward: 30000, due: 90 },
      { kind: 'cargo' as const, star: 1, good: '茶葉', n: 3, reward: 3000, due: 30 },
      { kind: 'find' as const, star: 3, grade: 'A', reward: 30000, due: 90 },
    ];
    expect(hell.cap.quest(hell.p, offers)).toBe(1);
    hell.ship.cargo = {}; hell.ship.paid = {}; hell.ship.supplies = hell.ship.hold;   // (no room for the boxes either)
    expect(hell.cap.quest(hell.p, offers)).toBe(-1);
    // a village: with 補給 to spare always; the last ones only where the odds are fair
    const s = SS_DISCOVERIES.findIndex(d => d.grade === 'S'), d = SS_DISCOVERIES.findIndex(x => x.grade === 'D');
    hell.ship.rep = 40; hell.p.cash = 50000;                // (聲望 enough for the next check, the money not: trading)
    expect(hell.cap.seeking(hell.p)).toBe(false);
    hell.ship.supplies = 3;
    expect(hell.cap.feasts(hell.p, s, 3)).toBe(false);      // 1 %: not with its last 補給
    hell.ship.supplies = 1;
    expect(hell.cap.feasts(hell.p, d, 1)).toBe(true);       // 80 %
    hell.ship.supplies = 5;
    expect(hell.cap.feasts(hell.p, s, 3)).toBe(true);
    expect(hell.cap.supplies(hell.p)).toBe(3);
    expect(easy.cap.supplies(easy.p)).toBe(5);
  });

  it('money against 聲望: 困難 and 地獄 go after 聲望 once the money for the next check is there, 簡單 and 中級 never weigh them', () => {
    expect(SS_SAILORS.map(d => d.balance)).toEqual([0, 0, 1, 2]);
    expect(SS_SAILORS.map(d => d.sight)).toEqual([0, 1, 2, 3]);
    const s = SS_DISCOVERIES.findIndex(d => d.grade === 'S');
    for (const lv of [2, 3]) {
      const c = crew(lv, 11);
      // both short: a point of 聲望 is worth something, the ship still trades
      c.ship.rep = 0; c.p.cash = 50000;
      expect(c.cap.seeking(c.p)).toBe(false);
      expect(c.cap.supplies(c.p)).toBe(5);
      // the pass's price in hand, 聲望 short: after 聲望 — 補給 for the villages (four tenths of the hold), any feast taken
      c.p.cash = 400000;
      expect(c.cap.seeking(c.p)).toBe(true);
      expect(c.cap.supplies(c.p)).toBe(4);
      c.ship.supplies = 3;
      expect(c.cap.feasts(c.p, s, 3)).toBe(true);
      c.ship.hold = 30;
      expect(c.cap.supplies(c.p)).toBe(8);
      // 聲望 there as well: back to trading
      c.ship.rep = 40;
      expect(c.cap.seeking(c.p)).toBe(false);
      // 地獄 looks past the next check: the money for every pass left in hand, 長崎關's 聲望 is what remains to earn
      c.ship.rep = 60; c.p.cash = 3000000;
      expect(c.cap.seeking(c.p), `level ${lv}`).toBe(lv === 3);
    }
    for (const lv of [0, 1]) {
      const c = crew(lv, 11);
      c.ship.rep = 0; c.p.cash = 400000;
      expect(c.cap.seeking(c.p)).toBe(false);
      expect(c.cap.supplies(c.p)).toBe(5);
    }
  });

  it('the prices a level looks at: 簡單 none (it buys what the port makes itself), 中級 the lists of its own sea, 困難 and 地獄 the whole chart', () => {
    const ports = (reg: string) => Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === reg && c !== 'NJ');
    const [here, near] = ports('南洋'), far = ports('西洋')[0];
    const buysIt = (lv: number, where: string) => {
      const c = crew(lv, 11);
      const x = c.r.forSale(here).find(k => c.r.buyPrice(here, k, c.p) > SS_GOODS.find(o => o.name === k)!.price * 1.05)!;   // a neighbour's good, dearer here
      const price = c.r.buyPrice(here, x, c.p);
      c.p.node = node(c.g, here); c.p.cash = 400000;
      c.r.s.open.push('西洋');
      c.r.s.known.push(...Object.keys(SS_PORTS));   // (every list seen: nothing is bought on a guess)
      // only `where` pays well for it (three times its price here), everywhere else half
      (c.r as unknown as { sellPrice: unknown }).sellPrice = (k: string, good: string) => (good !== x ? 1 : k === where ? price * 3 : Math.round(price / 2));
      return c.cap.buys(c.p, here).some(([good]) => good === x);
    };
    // a port of another sea pays three times as much: only 困難 and 地獄 see it
    expect([0, 1, 2, 3].map(lv => buysIt(lv, far))).toEqual([false, false, true, true]);
    // a port of this sea does: 中級 sees it too; 簡單 looks at no list and buys only what the port makes itself
    expect([0, 1, 2, 3].map(lv => buysIt(lv, near))).toEqual([false, true, true, true]);
    const easy = crew(0, 11);
    easy.p.node = node(easy.g, here); easy.p.cash = 400000;
    for (const [good] of easy.cap.buys(easy.p, here)) expect(easy.r.buyPrice(here, good, easy.p)).toBeLessThanOrEqual(SS_GOODS.find(o => o.name === good)!.price * 1.05);
  });
  // ---------------------------------------------------------------- 銀行, 道具店 at sea (the user 2026-11-30 / 12-06)

  /** Runs a flow answering every question (the bank's and the shop's too); the questions asked. */
  const asked = (f: Flow<unknown>, answer: (q: Record<string, unknown>) => unknown) => {
    const qs: Record<string, unknown>[] = [];
    let s = f.next();
    for (let n = 0; !s.done; n++) {
      if (n > 20000) throw new Error('runaway');
      const v = s.value as Record<string, unknown>;
      if ('ask' in v) { qs.push(v); s = f.next(answer(v) as never); } else s = f.next(undefined as never);
    }
    return qs;
  };

  /** A visit to a counter: the desk's questions as they came, answered in turn from `answers`, then left. */
  const visit = (f: Flow<unknown>, answers: unknown[]) => {
    const seen: Record<string, unknown>[] = [];
    const all = asked(f, q => { if (q.t !== 'ss-desk') return true; seen.push(q); return answers.shift() ?? { act: 0 }; });
    expect(all.some(q => q.t === 'bank' || q.t === 'shop')).toBe(false);   // never the original bank's or shop's screen
    return seen;
  };

  it('a 錢莊 at sea, on the sea\'s own counter: money in, money out and a loan paid back — stopped on or passed by — but never a new loan', () => {
    const g = newGame(3, true), p = g.players[0];
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const bank = g.board.nodes.find(n => n.event === 14)!.id;
    // stopped on: the counter with the money in hand and in the deposit; 70,000 kept in hand, the rest put in
    p.node = bank; p.cash = 100000; p.bank = 0; p.loan = 0;
    let qs = visit(g.land(p), [{ bank: { cash: 70000, repay: 0 } }]);
    expect(qs.length).toBe(2);
    expect(qs[0]).toMatchObject({ kind: 'bank', bank: { cash: 100000, bank: 0, loan: 0, canWithdraw: true } });
    expect(String(qs[0].title)).toMatch(/.+錢莊$/);
    expect(String(qs[0].bg)).toMatch(/^bank-/); expect(String(qs[0].host)).toMatch(/-bank$/);
    expect(qs[1]).toMatchObject({ bank: { cash: 70000, bank: 30000 } });
    expect(String(qs[1].say)).toContain('存入 30,000 元');
    expect([p.cash, p.bank, p.loan]).toEqual([70000, 30000, 0]);
    // with a loan: its days left shown; a repayment comes off the deposit first, then the cash asked for is kept in hand
    p.loan = 60000; p.loanDue = pack(2027, 3, 1);
    qs = visit(g.land(p), [{ bank: { cash: 40000, repay: 20000 } }]);
    expect((qs[0].bank as { loan: number; days: number })).toMatchObject({ loan: 60000 });
    expect((qs[0].bank as { days: number }).days).toBeGreaterThan(0);
    expect(String(qs[0].say)).toContain('不放新的貸款');
    expect([p.cash, p.bank, p.loan]).toEqual([40000, 40000, 40000]);
    // passed by: the same counter
    qs = visit((g as unknown as { stepDone: (p: unknown, left: number) => Flow<number> }).stepDone(p, 2), [{ bank: { cash: 10000, repay: 20000 } }]);
    expect(qs[0]).toMatchObject({ kind: 'bank' });
    expect([p.cash, p.bank, p.loan]).toEqual([10000, 50000, 20000]);
    // an answer asking for more than there is: cut to the loan and to the money there is — nothing is ever lent
    visit(g.land(p), [{ bank: { cash: 9999999, repay: 9999999 } }]);
    expect([p.cash, p.bank, p.loan, p.loanDue]).toEqual([40000, 0, 0, 0]);
    // 不能提款: money goes in only
    p.noLoan = 3; p.cash = 30000; p.bank = 10000;
    qs = visit(g.land(p), [{ bank: { cash: 40000, repay: 0 } }, { bank: { cash: 5000, repay: 0 } }]);
    expect(qs[0]).toMatchObject({ bank: { canWithdraw: false } });
    expect([p.cash, p.bank]).toEqual([5000, 35000]);
    // a computer: its deposit taken aboard as trading money, never a loan
    const c = newGame(3), q = c.players[1];
    for (const x of c.players) { x.placed = true; x.whoPlays = 2; }
    q.node = bank; q.cash = 5000; q.bank = 80000;
    asked(c.land(q), () => true);
    expect([q.cash, q.bank, q.loan]).toEqual([85000, 0, 0]);
  });

  it('short of money at sea with cargo aboard (the user 2026-12-08): no bankruptcy and no sale on the spot — the cash goes below zero, the ship sails on, the first port it comes to it enters by itself and everything aboard is sold there; still short: bankrupt', () => {
    const say = (st: Record<string, unknown>[]) => st.filter(x => x.t === 'say').map(x => String(x.text)).join('|');
    const setup = () => {
      const g = newGame(3), r = rules(g), p = g.players[0];
      for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
      return { g, r, p, ship: r.ship(p) };
    };
    const good = SS_GOODS.find(x => x.price >= 5000 && !x.rare)!;
    // a loan falling due: the deposit, the cash — and what is still short is owed, the cargo untouched
    let { g, r, p, ship } = setup();
    p.node = node(g, 'NB'); p.cash = 3000; p.bank = 10000; p.loan = 13000 + 7000;
    ship.cargo = { [good.name]: 10 }; ship.paid = { [good.name]: good.price * 10 };
    const owed = run(g.forcedDebit(p, p.loan));
    expect(p.bankrupt).toBeFalsy(); expect(g.over).toBeFalsy();
    expect(ship.cargo[good.name]).toBe(10);
    expect([p.cash, p.bank]).toEqual([-7000, 0]); expect(r.inDebt(g, p)).toBe(true);
    expect(say(owed.steps)).toContain('先欠著');
    // a second charge on top: owed too (a payment to somebody is made in full)
    const q = g.players[1], had = q.cash;
    run(g.transfer(p.id, q.id, 2000, 1, '測試'));
    expect(p.cash).toBe(-9000); expect(q.cash).toBe(had + 2000); expect(p.bankrupt).toBeFalsy();
    // sailing past a port: the roll ends there, the ship goes in
    const port = Object.keys(SS_PORTS).find(c => c !== 'NJ' && SS_PORTS[c].region === '南洋' && r.sellPrice(c, good.name, p) > 0)!;
    const way = r.routes(node(g, port))[0];
    p.node = node(g, port); ship.from = way.to; ship.path = [p.node]; ship.dest = p.node;
    expect(run(r.step(g, p, 3)).value).toBe(0); expect(ship.dest).toBe(p.node);
    // …and in port everything is sold at this port's price, the debt paid out of it
    const price = r.sellPrice(port, good.name, p);
    const st = run(r.landSquare(g, p, g.node(p.node)), () => undefined).steps;
    expect(say(st)).toContain('全部賣掉還債'); expect(say(st)).toContain('債還清了');
    expect(p.bankrupt).toBeFalsy(); expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(st.some(x => x.t === 'pay' && x.to === p.id && x.amount === price * 10)).toBe(true);
    // the sale does not cover it: the deposit makes up what it can — then bankrupt
    ({ g, r, p, ship } = setup());
    p.node = node(g, port); p.cash = -10_000_000; p.bank = 500;
    ship.cargo = { [good.name]: 2 }; ship.paid = { [good.name]: good.price * 2 };
    const broke = run(r.landSquare(g, p, g.node(p.node)), () => undefined).steps;
    expect(say(broke)).toContain('還不上'); expect(p.bankrupt).toBeTruthy(); expect(ship.cargo[good.name] ?? 0).toBe(0);
    // nothing aboard and nothing in hand: bankrupt at once, as ever
    ({ g, r, p, ship } = setup());
    p.node = node(g, 'NB'); p.cash = 100; p.bank = 0; ship.cargo = {}; ship.paid = {};
    run(g.forcedDebit(p, 50000));
    expect(p.bankrupt).toBeTruthy();
    // with money in hand a ship is not stopped at a port it passes
    ({ g, r, p, ship } = setup());
    p.node = node(g, port); ship.from = way.to; ship.path = [p.node]; ship.dest = p.node; p.cash = 5000;
    if (r.choices(p, p.node, ship.from).length) expect(run(r.step(g, p, 3)).value).toBe(3);
  });

  it('a 道具店 at sea, on the sea\'s own counter: only what works at sea, at the original prices; a computer buys nothing else there and sells none of them off', () => {
    const g = newGame(3, true), r = rules(g), p = g.players[0];
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const shop = g.board.nodes.find(n => n.event === 15)!.id;
    expect(r.shopOnly(g, p)).toMatchObject({ cards: SS_SEA_CARDS, tools: SS_SEA_TOOLS });
    type Sheet = { points: number; shelf: { kind: string; id: number; price: number; use: string; off?: string }[]; own: { kind: string; id: number; price: number }[] };
    p.node = shop; p.points = 500; p.cards = []; p.tools.fill(0);
    const qs = visit(g.land(p), [{ shopBuy: 0 }, { shopSell: 0 }]);
    const first = qs[0].shop as Sheet, bought = first.shelf[0];
    expect(qs[0]).toMatchObject({ kind: 'shop' });
    expect(String(qs[0].title)).toMatch(/.+道具店$/);
    expect(String(qs[0].title)).not.toContain('南京');
    expect(String(qs[0].bg)).toMatch(/^shop-/); expect(String(qs[0].host)).toMatch(/-shop$/);
    // the shelf: one cell a card or a tool, only what works at sea, each saying what it does there
    expect(first.shelf.every(x => (x.kind === 'card' ? SS_SEA_CARDS.includes(x.id) : SS_SEA_TOOLS.includes(x.id)))).toBe(true);
    expect(first.shelf.every(x => x.use.length > 0)).toBe(true);
    expect(first.own).toEqual([]);
    // twelve cells: every kind there is once, and no kind more than twice (the user: 「每樣最好就只弄一個，個別的弄兩個」)
    for (let seed = 1; seed <= 40; seed++) {
      const c = newGame(seed, true), q = c.players[0];
      for (const x of c.players) { x.placed = true; x.whoPlays = 1; }
      q.node = shop;
      const sh = visit(c.land(q), [])[0].shop as Sheet;
      const count = new Map<string, number>();
      for (const x of sh.shelf) count.set(`${x.kind}${x.id}`, (count.get(`${x.kind}${x.id}`) ?? 0) + 1);
      const kinds = SS_SEA_CARDS.length + SS_SEA_TOOLS.length;
      expect(sh.shelf.length).toBe(Math.min(12, kinds * 2));
      expect(count.size).toBe(Math.min(12, kinds));
      expect(Math.max(...count.values())).toBeLessThanOrEqual(2);
      // 遙控骰子 and 路障 at every visit (the user 2026-12-08: 「每次進商店 必有遙控骰子和路障」)
      expect(count.has('tool8'), `seed ${seed}`).toBe(true); expect(count.has('tool2'), `seed ${seed}`).toBe(true);
    }
    {
      // …sold out or not (地獄 apart: there a tool is only as many as the players)
      const c = newGame(4, true), q = c.players[0];
      for (const x of c.players) { x.placed = true; x.whoPlays = 1; }
      q.node = shop; c.tools.shopStock[7] = 0; c.tools.shopStock[1] = 0;
      const sh = visit(c.land(q), [])[0].shop as Sheet;
      expect(sh.shelf.filter(x => x.kind === 'tool' && (x.id === 8 || x.id === 2)).map(x => x.id).sort()).toEqual([2, 8]);
    }
    // bought: the 點券 paid, the card aboard, its cell sold
    const second = qs[1].shop as Sheet;
    expect(second.points).toBe(500 - bought.price);
    expect(second.shelf[0].off).toBe('已換走');
    expect(second.shelf.length).toBe(first.shelf.length);
    expect(second.own).toMatchObject([{ kind: 'card', id: bought.id, price: Math.floor(bought.price * 0.9) }]);
    // sold back at 90 %
    expect(p.cards).toEqual([]);
    expect(p.points).toBe(500 - bought.price + Math.floor(bought.price * 0.9));
    // a cell is sold once
    p.points = 60000;
    visit(g.land(p), Array.from({ length: 5 }, () => ({ shopBuy: 0 })));
    expect(p.cards.length).toBe(1);
    // the ship's own: one cell each, two of a card two cells
    p.cards = [SS_SEA_CARDS[0], SS_SEA_CARDS[0]];
    expect((visit(g.land(p), [])[0].shop as Sheet).own.length).toBe(2);
    p.cards = [];
    // short of 點券 a cell says so and is not sold
    p.points = 1; p.cards = [];
    const poor = visit(g.land(p), [{ shopBuy: 0 }])[0].shop as Sheet;
    expect(poor.shelf.every(x => x.off === '點券不夠')).toBe(true);
    expect(p.cards).toEqual([]);
    // a computer, at every level: only those, and the ones it holds are kept even with few 點券
    for (const lv of [0, 1, 2, 3]) {
      const c = newGame(5 + lv), q = c.players[1];
      for (const x of c.players) { x.placed = true; x.whoPlays = 2; }
      c.testLevels = [lv, lv, lv, lv] as Game['testLevels'];
      q.node = shop; q.points = 5; q.cards = [SS_SEA_CARDS[0]];
      const tools0 = [...q.tools];
      asked(c.land(q), () => true);
      expect(q.cards).toEqual([SS_SEA_CARDS[0]]);
      q.points = 600;
      asked(c.land(q), () => true);
      expect(q.cards.length).toBeGreaterThan(1);
      expect(q.cards.every(id => SS_SEA_CARDS.includes(id))).toBe(true);
      expect(q.tools.every((n, i) => n <= tools0[i] || SS_SEA_TOOLS.includes(i + 1))).toBe(true);
    }
  });

  it('the original\'s cards and tools at sea (the user 2026-12-06): a 紅卡 names the goods aboard, a 黑卡 the rivals\' — 10% dearer / cheaper for every ship at its next port; 轉向卡 turns a ship back, 陷害卡 has it held, 停留卡 and 烏龜卡 as ever; a 路障 stops a ship, a 機器娃娃 clears its lane, a 遙控骰子 at a station still sets the course', () => {
    const g = newGame(31, true), r = rules(g), [a, b, c] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = node(g, 'GL'); x.lastNode = 0; }
    const cards = g.cards as unknown as { play(p: unknown, id: number, human: boolean): Flow<boolean> };
    /** plays card `id` of p's, picking spot `pick` when asked whom */
    const play = (p: typeof a, id: number, pick = 0) => {
      p.cards = [id];
      const steps: Record<string, unknown>[] = [];
      const f = cards.play(p, id, true);
      let st = f.next();
      for (let n = 0; !st.done && n < 20000; n++) { const v = st.value as Record<string, unknown>; steps.push(v); st = f.next(('ask' in v ? (v.t === 'pick-map' ? pick : true) : undefined) as never); }
      return { ok: st.value as boolean, steps };
    };
    expect([6, 13, 14, 17, 24, 25, 30].every(id => SS_SEA_CARDS.includes(id))).toBe(true);
    // 紅卡: what is aboard the player's own ship, for everyone
    const port = Object.keys(SS_PORTS).find(k => SS_GOODS.filter(x => r.sellPrice(k, x.name) > 0).length >= 2)!;
    const [G1, G2] = SS_GOODS.filter(x => r.sellPrice(port, x.name) > 0).sort((x, y) => y.price - x.price).map(x => x.name);   // (dear ones: the rounding stays small)
    Object.assign(r.ship(a), { cargo: { [G1]: 5 } }); Object.assign(r.ship(b), { cargo: { [G2]: 4 } }); Object.assign(r.ship(c), { cargo: {} });
    const silk = r.sellPrice(port, G1, a), tea = r.sellPrice(port, G2, b);
    const red = play(a, 24);
    expect(red.ok).toBe(true); expect(a.cards).toEqual([]);
    expect(red.steps.find(x => x.t === 'fx' && x.kind === 'ss-card')).toMatchObject({ data: { card: 24, pct: 10, goods: [{ name: G1 }] } });
    for (const x of [a, b, c]) expect(r.ship(x).tint).toEqual({ [G1]: 10 });
    expect(r.sellPrice(port, G1, a)).toBeGreaterThan(silk);
    { const with10 = r.sellPrice(port, G1, b), t = r.ship(b).tint; r.ship(b).tint = undefined; const bare = r.sellPrice(port, G1, b); r.ship(b).tint = t;
      expect(Math.abs(with10 / bare - 1.1)).toBeLessThan(0.03); }
    expect(r.priceNote(port, G1, a)).toContain('紅卡 +10%');
    // 黑卡: what the rivals carry
    const black = play(a, 25);
    expect(black.ok).toBe(true);
    expect(black.steps.find(x => x.t === 'fx' && x.kind === 'ss-card')).toMatchObject({ data: { card: 25, pct: -10, goods: [{ name: G2 }] } });
    expect(r.ship(b).tint).toEqual({ [G1]: 10, [G2]: -10 });
    expect(r.sellPrice(port, G2, b)).toBeLessThan(tea);
    expect(r.priceNote(port, G2, b)).toContain('黑卡 -10%');
    // nothing to name: the card is kept
    Object.assign(r.ship(c), { cargo: {} });
    expect(play(c, 24).ok).toBe(false); expect(c.cards).toEqual([24]);
    Object.assign(r.ship(a), { cargo: {} }); Object.assign(r.ship(b), { cargo: {} });
    expect(play(c, 25).ok).toBe(false); expect(c.cards).toEqual([25]);
    // a computer: the 紅卡 with five boxes aboard, not with one
    Object.assign(r.ship(a), { cargo: { [G1]: 1 } });
    expect(r.aiCardEffect(g, a, 24)).toBe(false);
    Object.assign(r.ship(a), { cargo: { [G1]: 6 } });
    expect(r.aiCardEffect(g, a, 24)).toBe(true);
    expect(r.aiCardEffect(g, a, 13)).toBeUndefined();
    expect(r.cardText(g, a, 24)).toContain('10%');
    // the port call is where it ends
    b.node = g.board.nodes.find(n => n.event !== 15 && r.at.get(port)?.includes(n.id))?.id ?? node(g, port);
    visit(g.land(b), []);
    expect(r.ship(b).tint).toBeUndefined();

    // 轉向卡: a ship three squares out of 南京 sails back there
    const way = r.routes(node(g, 'NJ'))[0], lane = way.path;
    const out = (p: typeof a, i: number) => { p.node = lane[i]; p.lastNode = lane[i - 1]; Object.assign(r.ship(p), { from: node(g, 'NJ'), dest: way.to, path: lane.slice(i + 1), held: 0 }); };
    out(b, 2);
    expect(r.steer(g, b.id, b.node)).toBe(lane[3]);
    expect(play(a, 6, 1).ok).toBe(true);
    expect(r.ship(b).dest).toBe(node(g, 'NJ'));
    expect(r.steer(g, b.id, b.node)).toBe(lane[1]);
    // 停留卡 and 烏龜卡 as the original's
    expect(play(a, 14, 1).ok).toBe(true); expect(b.stay).toBe(1);
    b.stay = 0;
    expect(play(a, 30, 1).ok).toBe(true); expect(b.turtle).toBeGreaterThan(0);
    b.turtle = 0;
    // 陷害卡: held where it is (no region opened yet), five days; nobody in a prison
    b.cards = [];
    expect(play(a, 17, 0).ok).toBe(true);
    expect(r.ship(b).held).toBe(5); expect(b.prison).toBe(0);

    // a 路障 laid on the lane; a 機器娃娃 sent from behind it keeps to the ship's course and clears it
    out(b, 1);
    a.tools.fill(0); a.tools[1] = 1;
    run(g.tools.use(a, 2, lane[3]));
    expect(g.objects.at(lane[3])?.type).toBe(16);
    b.tools.fill(0); b.tools[0] = 1;
    run(g.tools.use(b, 1));
    expect(g.objects.at(lane[3])).toBeFalsy(); expect(b.tools[0]).toBe(0);
    // a 遙控骰子 at a station: the course is asked before the ship moves off
    c.node = node(g, 'NJ'); c.lastNode = 0; Object.assign(r.ship(c), { path: [], dest: 0, from: 0, held: 0 });
    g.tools.remoteDice = 2;
    asked((g as unknown as { depart(p: unknown): Flow<void> }).depart(c), q => (q.t === 'ss-course' ? 0 : true));
    expect(r.ship(c).dest).toBe(way.to);   // (南京 has one way out: chosen without a question, and the ship goes two squares along it)
    expect(c.node).toBe(lane[1]);
  });

  it('改建卡, 拆除卡 and 查封卡 at sea work on what a 村長 built on his village (the user 2026-12-08); there is no 購地卡', () => {
    const g = newGame(31, true), r = rules(g), [a, b] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; }
    const cards = g.cards as unknown as { play(p: unknown, id: number, human: boolean): Flow<boolean> };
    const play = (p: typeof a, id: number, answer: (v: Record<string, unknown>) => unknown = () => 0, human = true) => {
      p.cards = [id];
      const steps: Record<string, unknown>[] = [];
      const f = cards.play(p, id, human);
      let st = f.next();
      for (let n = 0; !st.done && n < 20000; n++) { const v = st.value as Record<string, unknown>; steps.push(v); st = f.next(('ask' in v ? answer(v) : undefined) as never); }
      return { ok: st.value as boolean, steps, said: steps.filter(x => x.t === 'say').map(x => String(x.text)).join() };
    };
    expect([7, 12, 28].every(id => SS_SEA_CARDS.includes(id))).toBe(true); expect(SS_SEA_CARDS).not.toContain(3);
    expect(r.shopOnly().cards).toContain(28);
    const vsq = g.board.nodes.find(n => g.board.seaKeys?.[n.id] === 'V2')!, name = SS_DISCOVERIES[2].name;
    a.node = vsq.id; b.node = node(g, 'GL'); r.ship(a).supplies = 0;
    // 改建卡: what is built on the village the ship is stopped at becomes another of the three, the level kept
    expect(play(a, 7).ok).toBe(false); expect(a.cards).toEqual([7]);   // (nothing built there)
    r.s.villages[2] = { n: 1, owner: b.id, kind: 'resort', lv: 2 };
    const re = play(a, 7, v => (v.t === 'choose' ? 1 : 0));
    expect(re.ok).toBe(true); expect(a.cards).toEqual([]);
    expect((re.steps.find(x => x.t === 'choose')!.options as { label: string }[]).map(o => o.label)).toEqual(['購物中心', '船商渡口']);
    expect(r.s.villages[2]).toMatchObject({ kind: 'coach', lv: 2, owner: b.id }); expect(re.said).toContain(`「${name}」村的度假村改成了船商渡口`);
    expect(play(a, 7, () => -1).ok).toBe(false); expect(a.cards).toEqual([7]);   // (cancelled: kept)
    // 拆除卡: somebody else's building in sight, one level off; a top level takes its 聲望 along; the last level: gone, the 村長 stays
    r.s.villages[2] = { n: 1, owner: b.id, kind: 'mall', lv: 3, rep: SS_VILLAGE_HEAD_REP + SS_VILLAGE_TOP_REP }; r.ship(b).rep = 50;
    let d = play(a, 12);
    expect(d.ok).toBe(true); expect((d.steps.find(x => x.t === 'pick-map')!.spots as { label: string }[])[0].label).toBe(`${name}村的購物中心`);
    expect(r.s.villages[2]).toMatchObject({ kind: 'mall', lv: 2, rep: SS_VILLAGE_HEAD_REP }); expect(r.ship(b).rep).toBe(50 - SS_VILLAGE_TOP_REP);
    play(a, 12); d = play(a, 12);
    expect(d.said).toContain('拆光了'); expect(r.s.villages[2].kind).toBeUndefined(); expect(r.s.villages[2].owner).toBe(b.id);
    expect(play(a, 12).ok).toBe(false); expect(a.cards).toEqual([12]);   // (nothing left to take down)
    // one's own is never named, nor a village still under the clouds
    r.s.villages[2] = { n: 1, owner: a.id, kind: 'mall', lv: 2 };
    expect(r.cardVillages(a)).toEqual([]);
    const far = Number(Object.entries(g.board.seaKeys!).find(([n, v]) => v.startsWith('V') && r.regionOf.get(Number(n)) === '東非')![1].slice(1));
    r.s.villages[far] = { n: 1, owner: b.id, kind: 'resort', lv: 3 };
    expect(r.cardVillages(a)).toEqual([]);
    // 查封卡: no business for five days — nothing paid, nobody lodged, said on the square's note; then as before
    r.s.villages[2] = { n: 1, owner: b.id, kind: 'resort', lv: 1 };
    expect(play(a, 28).ok).toBe(true);
    expect(r.sealedDays(2)).toBe(SS_SEAL_DAYS); expect(r.villageState(2)).toMatchObject({ owner: b.id, kind: 'resort', lv: 1, sealed: SS_SEAL_DAYS });
    expect(r.squareNote(g, vsq)).toEqual([r.villageName(Number((g.board.seaKeys?.[vsq.id] ?? '').slice(1))), `村長 ${g.name(b.id)}`, '度假村 1 級']);
    expect(r.cardVillages(a, true)).toEqual([]);   // (not sealed twice)
    expect(play(a, 28).ok).toBe(false); expect(a.cards).toEqual([28]);
    a.cash = 50000; const had = b.cash;
    const stop = () => run(r.landSquare(g, a, vsq), () => ({ act: 0 })).steps;
    const shut = stop();
    expect(shut.some(x => x.t === 'pay')).toBe(false); expect(a.cash).toBe(50000); expect(b.cash).toBe(had); expect(a.hotel).toBe(0);
    expect(shut.filter(x => x.t === 'say').map(x => String(x.text)).join()).toContain('被查封了');
    g.daysElapsed += SS_SEAL_DAYS;
    expect(r.sealedDays(2)).toBe(0); expect(r.villageState(2).sealed).toBeUndefined();
    stop();
    expect(a.cash).toBeLessThan(50000); expect(b.cash).toBeGreaterThan(had); expect(a.hotel).not.toBe(0);
    a.hotel = 0;
    // a sealed 船商渡口 sails no boat, its 村長's own neither
    r.s.villages[2] = { n: 1, owner: a.id, kind: 'coach', lv: 3, sealed: g.daysElapsed + 3 };
    expect(stop().filter(x => x.t === 'ss-desk')).toHaveLength(0);
    // a computer: a 拆除卡 for a rival's 度假村 / 購物中心 of level 2 or more, a 改建卡 on such a one it is stopped at, a 查封卡 for one on the lane ahead
    r.s.villages = { 2: { n: 1, owner: b.id, kind: 'resort', lv: 1 } };
    expect(r.aiCardEffect(g, a, 12)).toBe(false); expect(r.aiCardEffect(g, a, 7)).toBe(false); expect(r.aiCardEffect(g, a, 28)).toBe(false);
    r.s.villages[2].lv = 2;
    expect(r.aiCardEffect(g, a, 12)).toBe(true); expect(r.aiCardEffect(g, a, 7)).toBe(true);
    r.ship(a).path = [vsq.id];
    expect(r.aiCardEffect(g, a, 28)).toBe(true);
    expect(play(a, 28, () => 0, false).ok).toBe(true); expect(r.sealedDays(2)).toBe(SS_SEAL_DAYS);
    expect(play(a, 12, () => 0, false).ok).toBe(true); expect(r.s.villages[2].lv).toBe(1);
    r.s.villages[2].lv = 2;
    expect(play(a, 7, () => 0, false).ok).toBe(true); expect(r.s.villages[2].kind).toBe('coach');
    // a save keeps the seal
    const g2 = newGame(31, true), r2 = rules(g2);
    r2.loadState(JSON.parse(JSON.stringify(r.saveState())));
    g2.daysElapsed = g.daysElapsed;
    expect(r2.sealedDays(2)).toBe(SS_SEAL_DAYS);
  });

  it('a 傳送機 at sea (brought out of the city, the user 2026-12-06): ships and what lies on the sea, no village; a ship only onto a square out of the clouds in an open sea, never the last lane home; its course is chosen again', () => {
    const g = newGame(17, true), r = rules(g), [a, b, c, d] = g.players, nj = node(g, 'NJ');
    const way = r.routes(nj)[0], lane = way.path;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = nj; x.lastNode = 0; }
    expect(SS_SEA_TOOLS).toContain(11); expect(SS_SEA_TOOLS).not.toContain(13);
    expect(g.tools.toolShelf(SS_SEA_TOOLS)).not.toContain(11);   // (not sold out here)
    b.node = lane[1]; b.lastNode = lane[0]; Object.assign(r.ship(b), { from: nj, dest: way.to, path: lane.slice(2) });
    c.node = way.to; d.node = way.to;
    run(g.tools.use(a, 3, lane[2]));   // (no mine aboard: nothing laid)
    a.tools.fill(0); a.tools[2] = 1; a.tools[10] = 2;
    run(g.tools.use(a, 3, lane[2]));
    expect(g.objects.at(lane[2])?.type).toBe(17);
    // what may be picked up: the four ships and the mine — no village
    let spots: { at: string; id: number }[] = [], nodes: number[] = [];
    const use = (pick: (s: typeof spots) => number, to: (n: number[]) => number) => asked(g.tools.use(a, 11), q => {
      if (q.t === 'pick-map') { spots = q.spots as typeof spots; return pick(spots); }
      if (q.t === 'pick-node') { nodes = q.nodes as number[]; return to(nodes); }
      return true;
    });
    const zone = r.blastZone(g, a);
    // ship b to 南京: only squares known, in an open sea, off the lane home
    const home = (n: number) => { const ends = r.routes(n).map(x => r.code.get(x.to)); return !r.isStation(n) && ends.includes('NJ') && ends.includes('G5'); };
    use(sp => sp.findIndex(x => x.at === 'actor' && x.id === b.id), ns => ns.find(n => r.isStation(n) && n !== way.to) ?? ns[0]);
    expect(spots.filter(x => x.at === 'actor').length).toBe(4);
    expect(spots.filter(x => x.at === 'node').map(x => x.id)).toContain(lane[2]);
    expect(spots.filter(x => x.at === 'node').every(x => zone.aim(g.node(x.id)))).toBe(true);   // (nothing from under the clouds)
    expect(spots.some(x => x.at === 'plot')).toBe(false);
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.every(n => zone.aim(g.node(n)) && r.regionOpen(r.regionOf.get(n)) && !home(n))).toBe(true);
    expect(g.board.nodes.some(n => home(n.id))).toBe(true);
    expect(g.board.nodes.filter(n => home(n.id)).every(n => !zone.berth(n, b))).toBe(true);
    expect(a.tools[10]).toBe(1);
    expect(b.node).not.toBe(lane[1]);
    expect(r.ship(b)).toMatchObject({ path: [], dest: 0, from: 0 });
    // the mine to another square
    const mines = () => g.objects.slots.filter(o => o.type === 17 && o.node).map(o => o.node), before = mines();
    use(sp => sp.findIndex(x => x.at === 'node' && x.id === lane[2]), ns => ns.find(n => n !== lane[2] && !r.isStation(n)) ?? ns[0]);
    expect(g.objects.at(lane[2])).toBeFalsy(); expect(mines().length).toBe(before.length);
    expect(mines().filter(n => !before.includes(n)).length).toBe(1);
    expect(a.tools[10]).toBe(0);
    // set down on a lane, the ship picks its way again when it moves off: both ends of the lane are offered
    b.node = lane[1]; b.lastNode = 0; r.moved(g, b);
    expect(r.choices(b, b.node).map(x => x.to).sort()).toEqual([nj, way.to].sort());
  });

  it('blown up at sea (the user 2026-12-08): a mine or a time bomb takes the load of 20–50 % of the hold\'s squares, a missile of 40–70 % — boxes and 補給 alike — and one time in two one level of ONE upgraded part; nobody goes to a hospital', () => {
    const boxes = (sh: { cargo: Record<string, number> }) => Object.values(sh.cargo).reduce((a, b) => a + b, 0);
    expect(SS_BLAST).toEqual({ small: [20, 50], missile: [40, 70], partPct: 50 });
    let cargoHits = 0, supplyHits = 0, parts = 0;
    const N = 400;
    for (let seed = 1; seed <= N; seed++) {
      const g = newGame(seed), r = rules(g), p = g.players[0], sh = r.ship(p);
      for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
      const at = p.node;
      Object.assign(sh, { hold: 30, holdLv: 3, sail: 2, mazu: 1, supplies: 8, cargo: { 絲綢: 12, 瓷器: 6 }, paid: { 絲綢: 12000, 瓷器: 12000 } });
      // a mine / a time bomb: 20–50 % of 30 squares = 6–15, cargo and 補給 mixed
      run(g.sendTo(p, 'hospital', 3, seed % 2 ? 'mine' : 'bomb'));
      const dc = 18 - boxes(sh), ds = 8 - sh.supplies;
      expect(dc + ds).toBeGreaterThanOrEqual(6); expect(dc + ds).toBeLessThanOrEqual(15);
      cargoHits += dc; supplyHits += ds;
      expect(sh.paid.絲綢 ?? 0).toBeCloseTo((sh.cargo.絲綢 ?? 0) * 1000, 5);   // (what the lost boxes had cost is off the books)
      expect([sh.holdLv, sh.sail, sh.mazu]).toEqual([3, 2, 1]);
      // a missile: 40–70 % of 30 = 12–21; one time in two one part one level down
      Object.assign(sh, { supplies: 8, cargo: { 絲綢: 12, 瓷器: 6 }, paid: { 絲綢: 12000, 瓷器: 12000 } });
      run(g.sendTo(p, 'hospital', 3, 'missile'));
      const down = (3 - sh.holdLv) + (2 - sh.sail) + (1 - sh.mazu);
      expect(down === 0 || down === 1).toBe(true);
      parts += down;
      const gone = 26 - boxes(sh) - sh.supplies;
      if (sh.holdLv === 3) { expect(gone).toBeGreaterThanOrEqual(12); expect(gone).toBeLessThanOrEqual(21); }
      else { expect(sh.hold).toBe(SS_YARD.hold.levels[1].v); expect(boxes(sh) + sh.supplies).toBeLessThanOrEqual(sh.hold); }
      // still at sea, where it was
      expect(p.hospital).toBe(0); expect(p.prison).toBe(0); expect(p.node).toBe(at);
      // anything else that would send a ship's crew away: nothing
      run(g.sendTo(p, 'prison', 5));
      expect(p.prison).toBe(0); expect(p.node).toBe(at);
    }
    // (18 boxes and 8 補給 aboard: about that share of what goes)
    expect(cargoHits).toBeGreaterThan(supplyHits * 1.5); expect(supplyHits).toBeGreaterThan(N);
    expect(parts).toBeGreaterThan(N * 0.4); expect(parts).toBeLessThan(N * 0.6);
    // nothing upgraded: only the load; an empty ship loses nothing; only cargo / only 補給 aboard: that one
    for (let seed = 1; seed <= 120; seed++) {
      const g = newGame(seed), r = rules(g), p = g.players[0], sh = r.ship(p);
      for (const x of g.players) { x.placed = true; x.whoPlays = 2; }
      Object.assign(sh, { cargo: { 絲綢: 10 }, paid: { 絲綢: 10000 }, supplies: 0 });
      run(g.sendTo(p, 'hospital', 3, 'missile'));
      expect([sh.hold, sh.holdLv, sh.sail, sh.mazu]).toEqual([SS_HOLD, 0, 0, 0]);
      expect(10 - boxes(sh)).toBeGreaterThanOrEqual(Math.min(10, Math.round(SS_HOLD * 0.4)));
      Object.assign(sh, { cargo: {}, paid: {}, supplies: 3 });
      run(g.sendTo(p, 'hospital', 3, 'bomb'));
      expect(sh.supplies).toBeLessThan(3);
      Object.assign(sh, { cargo: {}, paid: {}, supplies: 0 });
      run(g.sendTo(p, 'hospital', 5, 'bomb')); run(g.sendTo(p, 'hospital', 3, 'missile'));
      expect(p.hospital).toBe(0); expect(sh.supplies).toBe(0);
    }
  });

  it('a mine, a time bomb and a missile used at sea: the square mined costs the ship that stops on it, a missile every ship in reach and no village; the 道具店 sells them, the 飛彈 for 200', () => {
    const g = newGame(21, true), r = rules(g), [a, b, c] = g.players;
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = node(g, 'GL'); }
    expect([...SS_SEA_TOOLS]).toEqual([1, 2, 3, 4, 7, 8, 11]);   // (no 核子飛彈 at sea; the 傳送機 out of the city: the user 2026-12-06)
    expect(SS_TOOL_PRICE[7]).toBe(200);
    const boxes = (p: typeof a) => Object.values(r.ship(p).cargo).reduce((x, y) => x + y, 0);
    const load = (p: typeof a) => Object.assign(r.ship(p), { hold: 30, supplies: 0, cargo: { 絲綢: 20 }, paid: { 絲綢: 20000 } });
    // a mine laid on a square: the ship stopping there is hit, the mine is gone
    const lane = r.routes(node(g, 'NJ'))[0].path;
    a.tools.fill(0); a.tools[2] = 1;
    run(g.tools.use(a, 3, lane[2]));
    expect(g.objects.at(lane[2])?.type).toBe(17); expect(a.tools[2]).toBe(0);
    load(b); b.node = lane[2]; b.lastNode = lane[1];
    run(g.objects.step(b, 0));
    expect(g.objects.at(lane[2])).toBeFalsy();
    expect(boxes(b)).toBeGreaterThanOrEqual(5); expect(boxes(b)).toBeLessThanOrEqual(14);   // (20–50 % of a hold of 30)
    expect(b.hospital).toBe(0); expect(b.node).toBe(lane[2]);
    // a missile on a ship: it and the ship beside it lose cargo, the one far off nothing; no village is touched
    const levels = g.board.facilities.map(f => f.level);
    load(b); load(c); load(a);
    c.node = lane[3]; a.node = node(g, 'GL');
    a.tools[6] = 1;
    run(g.tools.use(a, 7, lane[2]));
    expect(a.tools[6]).toBe(0);
    expect(boxes(b)).toBeLessThanOrEqual(15); expect(boxes(c)).toBeLessThanOrEqual(15); expect(boxes(a)).toBe(20);
    expect(g.board.facilities.map(f => f.level)).toEqual(levels);
    expect([b, c].every(x => !x.hospital)).toBe(true);
    // the shop: tools among the twelve cells, the 飛彈 at 200, bought for that
    let seen = false;
    for (let seed = 1; seed <= 60 && !seen; seed++) {
      const h = newGame(seed, true), q = h.players[0];
      for (const x of h.players) { x.placed = true; x.whoPlays = 1; }
      q.node = h.board.nodes.find(n => n.event === 15)!.id; q.points = 1000; q.tools.fill(0);
      const first = visit(h.land(q), [])[0].shop as { shelf: { kind: string; id: number; price: number; use: string }[] };
      const i = first.shelf.findIndex(x => x.kind === 'tool' && x.id === 7);
      expect(first.shelf.filter(x => x.kind === 'tool').every(x => SS_SEA_TOOLS.includes(x.id) && x.use.length > 0)).toBe(true);
      if (i < 0) continue;
      seen = true;
      expect(first.shelf[i].price).toBe(200);
      visit(h.land(q), [{ shopBuy: i }]);
      // (a new visit draws a new shelf: buy on the first cell that is a 飛彈)
    }
    expect(seen).toBe(true);
  });


  it('the ships that roam the sea (docs/rules/38 §七; the user 2026-12-06): eight and the 西洋帆船, each in its own sea off the stations and the lanes by 南京; a day sails each 1–6 squares along its lanes; saved', () => {
    const g = newGame(23), r = rules(g), roam = r.s.roam!;
    expect(roam.length).toBe(9);
    const kinds = roam.map(m => m.kind);
    for (const k of SS_ROAM_ALWAYS) expect(kinds.filter(x => x === k).length).toBe(SS_ROAM_ALWAYS.filter(x => x === k).length);
    for (const pair of SS_ROAM_EITHER) expect(kinds.filter(x => pair.includes(x)).length).toBe(1);
    expect(kinds.filter(x => x === 'west').length).toBe(1);
    const west = roam.find(m => m.kind === 'west')!;
    expect(west.look).not.toBe('west'); expect(['zhenghe', 'chen']).not.toContain(west.look);   // (it looks like one of the others)
    expect(['南洋', '西洋', '西域']).toContain(west.region);
    expect(new Set(roam.map(m => m.region)).size).toBe(5);
    const fine = () => {
      for (const m of roam) {
        expect(r.regionOf.get(m.node), m.kind).toBe(m.region);
        expect(r.isStation(m.node), m.kind).toBe(false);
        expect(r.routes(m.node).some(x => r.code.get(x.to) === 'NJ'), m.kind).toBe(false);
      }
      expect(new Set(roam.map(m => m.node)).size).toBe(roam.length);
    };
    fine();
    // the same seed, the same ships; another seed, others
    expect(rules(newGame(23)).s.roam).toEqual(roam);
    expect(rules(newGame(24)).s.roam).not.toEqual(roam);
    // thirty days: they move (each along squares that touch), stay in their seas, never onto a ship
    const ship = g.players[0]; ship.placed = true; ship.node = roam[0].node === 0 ? 0 : g.node(roam[0].node).adjacent.find(a => a && !r.isStation(a) && !roam.some(m => m.node === a)) ?? 0;
    let moved = 0;
    for (let d = 0; d < 30; d++) {
      const before = roam.map(m => m.node);
      g.daysElapsed++; r.daily();
      fine();
      roam.forEach((m, i) => {
        if (m.node === before[i]) return;
        moved++;
        expect(g.node(m.node).adjacent).toContain(m.last);
        // at most six squares on, and one or two more off a station
        const seen = new Set([before[i]]); let edge = [before[i]];
        for (let k = 0; k < 14 && !seen.has(m.node); k++) { edge = edge.flatMap(id => g.node(id).adjacent.filter(a => a && !seen.has(a))); edge.forEach(a => seen.add(a)); }
        expect(seen.has(m.node), m.kind).toBe(true);
      });
      if (ship.node) expect(roam.some(m => m.node === ship.node)).toBe(false);
    }
    expect(moved).toBeGreaterThan(100);
    // what the board draws, what a 傳送機 may pick up
    expect(r.roamShown().length).toBe(9);
    expect(r.roamPicks().map(x => x.label)).toEqual(roam.map(m => SS_ROAM[m.look].name));
    // saved and loaded; a save from before the ships gets its seed's ships
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(g))), parseBoard(raw));
    expect(rules(back).s.roam).toEqual(roam);
    const old = JSON.parse(JSON.stringify(saveGame(g)));
    const strip = (o: unknown): void => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o as Record<string, unknown>)) { if (k === 'roam' && Array.isArray(v)) delete (o as Record<string, unknown>)[k]; else strip(v); } };
    strip(old);
    const b2 = loadGame(old, parseBoard(raw)), r2 = rules(b2);
    expect(r2.s.roam).toEqual(rules(newGame(23)).s.roam);   // (the ships of its seed, as a new game sets them out)
    b2.daysElapsed++; r2.daily();
    expect(r2.roamShown().length).toBe(9);
  });

  it('a roaming ship met — passed by or stopped on: the 補給船 fills every empty box with 補給, the 朝貢船 gives goods, the 引水船 a tool or a card, the 番商 names a port, a 海盜小船 robs or steals, the 奸商 swaps dear goods for cheap; each then turns up elsewhere in its sea', () => {
    const g = newGame(31, true), r = rules(g), p = g.players[0], ship = r.ship(p), nj = node(g, 'NJ');
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = nj; x.lastNode = 0; }
    const fx = (f: Flow<unknown>) => run(f).steps.filter(x => x.t === 'fx' && x.kind === 'ss-roam').map(x => x.data as { kind: string; name: string; tone: string; text: string; human: boolean });
    const one = (kind: SsRoamKind) => { const m: Roamer = { kind, look: kind, node: 0, last: 0, region: '南洋' }; m.node = r.nodesOfRegion('南洋').find(n => r.roamBerth(r.s.roam!.push(m) - 1, n))!; return m; };
    // 補給船: up to five, as far as the hold lets it
    let m = one('supply'); const at0 = m.node;
    ship.supplies = 2; ship.cargo = {}; ship.paid = {};
    let cards = fx(r.meet(p, m));
    expect(ship.supplies).toBe(ship.hold); expect(r.free(ship)).toBe(0); expect(cards).toHaveLength(1);   // (every empty box: the user 2026-12-06)
    expect(cards[0]).toMatchObject({ kind: 'supply', name: '補給船', tone: 'good', human: true }); expect(cards[0].text).toContain(`${ship.hold - 2} 份補給`);
    expect(m.node).not.toBe(at0); expect(m.region).toBe('南洋'); expect(m.with).toBeUndefined();   // (it sails off and roams on)
    cards = fx(r.meet(p, m)); expect(ship.supplies).toBe(ship.hold); expect(cards[0].text).toContain('已經滿了');
    // goods aboard: only the boxes left over
    const some = SS_GOODS.filter(x => !x.rare)[0].name;
    ship.supplies = 1; ship.cargo = { [some]: 4 }; ship.paid = { [some]: 4000 };
    cards = fx(r.meet(p, m)); expect(ship.supplies).toBe(ship.hold - 4); expect(cards[0].text).toContain(`${ship.hold - 5} 份補給`);
    // met on the way: the ship sails over its square
    ship.supplies = 1; ship.cargo = {}; ship.paid = {};
    const sq = r.nodesOfRegion('南洋').find(n => r.roamBerth(r.s.roam!.indexOf(m), n))!;
    m.node = sq; p.node = sq; ship.path = [];
    const steps = run(r.step(g, p, 2)).steps;
    expect(steps.some(x => x.t === 'fx' && x.kind === 'ss-roam')).toBe(true); expect(ship.supplies).toBe(ship.hold);
    p.node = nj; ship.supplies = 2;
    // 朝貢船: one or two boxes
    m = one('tribute');
    cards = fx(r.meet(p, m));
    expect(Object.values(ship.cargo).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1); expect(cards[0].tone).toBe('good');
    // 引水船: a tool of the sea's, or a card
    m = one('pilot'); p.tools.fill(0); p.cards = [];
    cards = fx(r.meet(p, m, { tool: true }));
    expect(SS_ROAM_TOOLS.filter(t => p.tools[t - 1] > 0)).toHaveLength(1); expect(cards[0].text).toContain('引水船');
    cards = fx(r.meet(p, m, { tool: false }));
    expect(p.cards).toHaveLength(1); expect(SS_SEA_CARDS).toContain(p.cards[0]);
    // 番商: the best port for what is most aboard — or another, when it lies
    m = one('trader');
    const good = SS_GOODS.filter(x => !x.rare).sort((a, b) => b.price - a.price)[0].name;
    ship.cargo = { [good]: 5 }; ship.paid = { [good]: 5 * 1000 };
    const ports = Object.keys(SS_PORTS).filter(c => c !== 'NJ' && r.regionOpen(SS_PORTS[c].region) && r.sellPrice(c, good) > 0).sort((a, b) => r.sellPrice(b, good) - r.sellPrice(a, good));
    cards = fx(r.meet(p, m, { truth: true }));
    expect(cards[0].text).toContain(good); expect(cards[0].text).toContain(SS_PORTS[ports[0]].name);
    cards = fx(r.meet(p, m, { truth: false }));
    expect(cards[0].text).not.toContain(`拿到${SS_PORTS[ports[0]].name}去賣`);
    expect(ports.slice(1).some(c => cards[0].text.includes(`拿到${SS_PORTS[c].name}去賣`))).toBe(true);
    ship.cargo = {}; ship.paid = {};
    cards = fx(r.meet(p, m)); expect(cards[0].text).toContain('空空的貨倉');
    // 海盜小船: the cash robbed, or a card / a tool stolen
    m = one('pirate'); p.cash = 50000; p.cards = []; p.tools.fill(0);
    cards = fx(r.meet(p, m, { rob: true }));
    expect(p.cash).toBeLessThan(50000); expect(cards[0]).toMatchObject({ kind: 'pirate', tone: 'bad' });
    p.cards = [14]; const cash = p.cash;
    cards = fx(r.meet(p, m, { rob: false }));
    expect(p.cards).toEqual([]); expect(p.cash).toBe(cash);
    // a 天使卡 does not stop the robbery any more (the user 2026-12-08: it builds a village)
    p.cards = [9]; p.cash = 50000;
    run(r.meet(p, m, { rob: true }), () => true);
    expect(p.cash).toBeLessThan(50000); expect(p.cards).toEqual([9]);
    // 奸商: one or two boxes of the dearest aboard for as many of the cheapest good
    m = one('cheat');
    const junk = SS_GOODS.filter(x => !x.rare).sort((a, b) => a.price - b.price)[0].name;
    ship.cargo = { [good]: 4 }; ship.paid = { [good]: 4000 };
    cards = fx(r.meet(p, m));
    const lost = 4 - ship.cargo[good];
    expect([1, 2]).toContain(lost); expect(ship.cargo[junk]).toBe(lost); expect(cards[0].tone).toBe('bad');
    ship.cargo = { [junk]: 3 }; ship.paid = { [junk]: 300 };
    cards = fx(r.meet(p, m)); expect(ship.cargo).toEqual({ [junk]: 3 });
    // a computer's meeting is a card too, marked as not the player's own
    g.players[1].whoPlays = 2;
    expect(fx(r.meet(g.players[1], one('supply')))[0].human).toBe(false);
  });

  it('鄭和寶船, 海盜王陳祖義 and the 瘟船 sail alongside for ten turns: every 遭遇 ends well / badly, a 補給 more each turn; a new one sends the old one off; the 西洋帆船 speaks to a human only, opens the next sea and is gone', () => {
    const g = newGame(37, true), r = rules(g), [p, q] = g.players, ship = r.ship(p), nj = node(g, 'NJ');
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = nj; x.lastNode = 0; }
    r.s.roam = [];
    const one = (kind: SsRoamKind, look: SsRoamKind = kind) => { const m: Roamer = { kind, look, node: 0, last: 0, region: '南洋' }; m.node = r.nodesOfRegion('南洋').find(n => r.roamBerth(r.s.roam!.push(m) - 1, n))!; return m; };
    const cards = (f: Flow<unknown>) => run(f).steps.filter(x => x.t === 'fx' && x.kind === 'ss-roam').map(x => x.data as { kind: string; name: string; tone: string; text: string });
    const base = r.luck(p);
    expect(base).toBeGreaterThan(0); expect(base).toBeLessThan(100);
    const zh = one('zhenghe');
    let c = cards(r.meet(p, zh));
    expect(c[0]).toMatchObject({ kind: 'zhenghe', tone: 'good' }); expect(c[0].text).toContain(`${SS_ROAM_TURNS} 回合`);
    expect(zh).toMatchObject({ with: p.id, turns: SS_ROAM_TURNS });
    expect(r.follower(p)).toBe(zh); expect(r.roamAt(zh.node)).toBeUndefined();   // (no longer on its square)
    expect(r.luck(p)).toBe(100); expect(r.luck(q)).toBe(r.luck(q));
    expect(r.roamPicks()).toEqual([]);   // (a ship alongside is not picked up by a 傳送機)
    expect(r.roamShown()[0]).toMatchObject({ look: 'zhenghe', with: p.id });
    // 陳祖義 takes its place: 鄭和 sails off and roams again
    const chen = one('chen');
    c = cards(r.meet(p, chen));
    expect(c[0].tone).toBe('bad');
    expect(r.follower(p)).toBe(chen); expect(zh.with).toBeUndefined(); expect(r.roamers()).toContain(zh);
    expect(r.luck(p)).toBe(0);
    // ten turns, then gone
    for (let k = 0; k < SS_ROAM_TURNS - 1; k++) { run(r.turnHold(g, p)); expect(r.follower(p)).toBe(chen); }
    const last = run(r.turnHold(g, p)).steps;
    expect(r.follower(p)).toBeUndefined(); expect(chen.with).toBeUndefined(); expect(r.roamers()).toContain(chen);
    expect(last.some(x => JSON.stringify(x).includes('終於走了'))).toBe(true);
    expect(r.luck(p)).toBe(base);
    // 瘟船: a 補給 each turn while there is one
    const pl = one('plague');
    run(r.meet(p, pl)); ship.supplies = 2;
    run(r.turnHold(g, p)); expect(ship.supplies).toBe(1);
    run(r.turnHold(g, p)); expect(ship.supplies).toBe(0);
    run(r.turnHold(g, p)); expect(ship.supplies).toBe(0); expect(pl.turns).toBe(SS_ROAM_TURNS - 3);
    // the 西洋帆船: a computer sails by; a human hears the captain out, gets the next sea's pass, and the ship is gone for good
    const west = one('west', 'trader');
    expect(r.roamShown().find(x => x.key === r.s.roam!.indexOf(west))!.look).toBe('trader');
    q.whoPlays = 2;
    expect(cards(r.meet(q, west))).toEqual([]); expect(west.gone).toBeFalsy();
    expect(r.regionOpen('西洋')).toBe(false);
    const rep = ship.rep;
    c = cards(r.meet(p, west));
    expect(c.length).toBeGreaterThanOrEqual(5); expect(c.every(x => x.kind === 'west')).toBe(true);
    expect(c.some(x => x.name === '爾拉費·卡斯特羅')).toBe(true); expect(c.some(x => x.text.includes('西洋的通關文書'))).toBe(true);
    expect(r.regionOpen('西洋')).toBe(true); expect(r.s.first['西洋']).toBe(p.id); expect(ship.rep).toBeGreaterThan(rep);
    expect(west.gone).toBe(true); expect(r.roamAt(west.node)).toBeUndefined(); expect(r.roamShown().some(x => x.key === r.s.roam!.indexOf(west))).toBe(false);
    // every sea open already: 聲望 instead
    r.s.open = ['西洋', '西域', '東非'];
    const w2 = one('west', 'supply'), rep2 = ship.rep;
    c = cards(r.meet(p, w2));
    expect(ship.rep).toBe(rep2 + SS_ROAM_WEST_REP); expect(c.some(x => x.text.includes(`聲望 +${SS_ROAM_WEST_REP}`))).toBe(true);
  });

  it('a 傳送機 moves a roaming ship (the user 2026-12-06: 「海上遊船其實也可以用傳送機搬」): onto an open square in sight, and its sea is then that one', () => {
    const g = newGame(41, true), r = rules(g), a = g.players[0], nj = node(g, 'NJ');
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = nj; x.lastNode = 0; }
    const way = r.routes(nj).map(x => x.to).find(to => r.routes(to).some(x => x.path.some(n => r.roamBerth(0, n))))!;
    a.node = way;
    const m = r.s.roam![0];
    (r as unknown as { light(x: string): void }).light('南洋');
    const spot = r.nodesOfRegion('南洋').find(n => r.roamBerth(0, n))!;
    r.roamMove(0, spot);
    a.tools.fill(0); a.tools[10] = 1;
    let spots: { at: string; id: number; label?: string }[] = [], nodes: number[] = [];
    asked(g.tools.use(a, 11), q => {
      if (q.t === 'pick-map') { spots = q.spots as typeof spots; return spots.findIndex(x => x.at === 'node' && x.id === spot); }
      if (q.t === 'pick-node') { nodes = q.nodes as number[]; return nodes.find(n => n !== spot) ?? nodes[0]; }
      return true;
    });
    expect(spots.some(x => x.at === 'node' && x.id === spot)).toBe(true);
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.every(n => !r.isStation(n) && !g.players.some(x => x.node === n))).toBe(true);
    expect(m.node).not.toBe(spot); expect(nodes).toContain(m.node);
    expect(m.region).toBe(r.regionOf.get(m.node)); expect(m.last).toBe(0);
    expect(a.tools[10]).toBe(0);
  });

  it('the four mini-games (docs/rules/38 §八): a 小遊戲 square draws one; a human\'s score is asked for and kept inside its range, a computer\'s comes from its level; 點券, cash × the price index, 聲望 for sinking the pirates', () => {
    const g = newGame(43, true), r = rules(g), [p, q] = g.players, nj = node(g, 'NJ');
    for (const x of g.players) { x.placed = true; x.whoPlays = 1; x.node = nj; x.lastNode = 0; }
    // the squares are there, and stopping on one plays a game
    const squares = g.board.nodes.filter(n => g.board.specials?.[n.id] === 'seagame');
    expect(squares.length).toBe(10);
    expect(squares.every(n => !g.board.seaKeys?.[n.id])).toBe(true);   // (never a port's or a village's square)
    type Q = { t: string; p: number; game: SsGameKind; index: number };
    const play = (who: typeof p, kind: SsGameKind | undefined, score: unknown, viaSquare = false) => {
      const asks: Q[] = [], steps: Record<string, unknown>[] = [];
      const f = viaSquare ? r.landSquare(g, who, squares[0]) : r.miniGame(who, kind);
      let s = f.next();
      for (let n = 0; !s.done && n < 500; n++) {
        const v = s.value as Record<string, unknown>;
        steps.push(v);
        const ask = (v.q ?? v) as Q;
        if (ask && ask.t === 'ss-game') { asks.push(ask); s = f.next(score as never); } else s = f.next(undefined as never);
      }
      const card = steps.find(x => x.t === 'fx' && x.kind === 'ss-game-result')?.data as SsGameResult | undefined;
      return { asks, steps, card };
    };
    p.points = 0; p.cash = 100000;
    let out = play(p, undefined, { score: 3 }, true);
    expect(out.asks).toHaveLength(1); expect(SS_GAMES).toContain(out.asks[0].game); expect(out.asks[0]).toMatchObject({ p: p.id, index: 1 });
    expect(out.card).toBeTruthy(); expect(out.card!.human).toBe(true);
    // 牽星定位: 點券, 10–100 in tens
    p.points = 0; out = play(p, 'star', { score: 70 });
    expect(p.points).toBe(70); expect(out.card).toMatchObject({ game: 'star', score: 70, points: 70, cash: 0, rep: 0, gains: ['70 點券'] });
    p.points = 0; play(p, 'star', { score: 99999 }); expect(p.points).toBe(SS_STAR.max);
    p.points = 0; play(p, 'star', { score: -5 }); expect(p.points).toBe(SS_STAR.min);
    p.points = 0; play(p, 'star', { score: 44 }); expect(p.points).toBe(40);
    p.points = 0; play(p, 'star', null); expect(p.points).toBe(SS_STAR.min);   // (no answer: the least)
    // 掌舵過礁: 1,000 every 2 seconds, × the price index
    let cash = p.cash; out = play(p, 'helm', { score: 13 });
    expect(p.cash - cash).toBe(6000); expect(out.card!.how).toContain('撐了 13 秒');
    cash = p.cash; play(p, 'helm', { score: 500 }); expect(p.cash - cash).toBe(10000);
    cash = p.cash; out = play(p, 'helm', { score: 1 }); expect(p.cash).toBe(cash); expect(out.card!.gains).toEqual([]);
    g.priceIndex = 3;
    cash = p.cash; out = play(p, 'helm', { score: 20 }); expect(p.cash - cash).toBe(30000); expect(out.asks[0].index).toBe(3); expect(out.card!.how).toContain('平安穿過');
    // 炮打海盜船: 3,000 a hit; all three sink her: 聲望 +3
    const ship = r.ship(p); let rep = ship.rep;
    cash = p.cash; play(p, 'cannon', { score: 2 }); expect(p.cash - cash).toBe(2 * 3000 * 3); expect(ship.rep).toBe(rep);
    cash = p.cash; out = play(p, 'cannon', { score: 9 }); expect(p.cash - cash).toBe(3 * 3000 * 3); expect(ship.rep).toBe(rep + SS_CANNON.rep);
    expect(out.card!.gains).toEqual(['27,000 元', `聲望 +${SS_CANNON.rep}`]);
    g.priceIndex = 1;
    // 記旗號: 10 點券 a round
    p.points = 0; play(p, 'flags', { score: 3 }); expect(p.points).toBe(60);
    p.points = 0; play(p, 'flags', { score: 60 }); expect(p.points).toBe(SS_FLAGS.rounds * SS_FLAGS.per);
    p.points = 0; out = play(p, 'flags', { score: 0 }); expect(p.points).toBe(0); expect(out.card!.how).toContain('一輪旗號也沒記住');
    // a computer: no question, a result of its level (the better level the better on the whole), the same game from the same seed
    q.whoPlays = 2;
    for (const kind of SS_GAMES) {
      const mean = [0, 3].map(lv => {
        const g2 = newGame(47), r2 = rules(g2), c = g2.players[1];
        g2.testLevels = [lv, lv, lv, lv] as never;
        for (const x of g2.players) { x.placed = true; x.whoPlays = 2; x.node = node(g2, 'NJ'); }
        let sum = 0;
        for (let k = 0; k < 300; k++) {
          const f = r2.miniGame(c, kind); let s = f.next(), sc = -1;
          for (let n = 0; !s.done && n < 100; n++) {
            const v = s.value as Record<string, unknown>;
            expect((v.q as Q | undefined)?.t).not.toBe('ss-game');
            if (v.t === 'fx' && v.kind === 'ss-game-result') { const d = v.data as SsGameResult; sc = d.score; expect(d.human).toBe(false); expect(r2.gameScore(kind, d.score)).toBe(d.score); }
            s = f.next(undefined as never);
          }
          expect(sc).toBeGreaterThanOrEqual(0);
          sum += sc;
        }
        return sum / 300;
      });
      expect(mean[1], kind).toBeGreaterThan(mean[0]);
    }
    // the user 2026-12-06: a computer clears a game outright 10 / 20 / 25 / 30 % of the time by its level (簡單…地獄), whichever game
    for (let lv = 0; lv < 4; lv++) {
      const g2 = newGame(53 + lv), r2 = rules(g2), c = g2.players[1];
      g2.testLevels = [lv, lv, lv, lv] as never;
      for (const x of g2.players) { x.placed = true; x.whoPlays = 2; x.node = node(g2, 'NJ'); }
      for (const kind of SS_GAMES) {
        let full = 0;
        const N = 1500;
        for (let k = 0; k < N; k++) {
          const f = r2.miniGame(c, kind); let s = f.next();
          for (let n = 0; !s.done && n < 100; n++) {
            const v = s.value as Record<string, unknown>;
            if (v.t === 'fx' && v.kind === 'ss-game-result' && (v.data as SsGameResult).score >= SS_GAME_FULL[kind]) full++;
            s = f.next(undefined as never);
          }
        }
        expect(Math.abs(full / N * 100 - SS_GAME_CLEAR[lv]), `${kind} level ${lv}: ${(full / N * 100).toFixed(1)} %`).toBeLessThan(4);
      }
    }
    rep = r.ship(q).rep; cash = q.cash; const pts = q.points;
    out = play(q, 'cannon', { score: 3 });
    expect(out.asks).toHaveLength(0); expect(out.card!.human).toBe(false);
    expect(q.cash - cash).toBe(out.card!.cash); expect(q.points).toBe(pts);
  });
  it('there is no 黑市 at sea (the user 2026-12-06)', () => {
    expect(newGame(3).noMarket).toBe(true);
  });
  it('a ship tapped on the chart tells its money, 聲望, hold and levels (the info box); the 塘報 in force are listed for the status strip', () => {
    const g = newGame(31), r = rules(g), p = g.players[1], ship = r.ship(p);
    ship.cargo = { 雲錦: 4, 青花瓷: 3 }; ship.supplies = 2; ship.rep = 35; ship.sail = 1; ship.finds = [3];
    const note = r.playerNote(g, p);
    expect(note[0]).toBe(`現金 ${p.cash.toLocaleString('en-US')}・存款 ${p.bank.toLocaleString('en-US')}`);
    expect(note[1]).toBe(`聲望 35・貨倉 9/${ship.hold}・補給 2`);
    expect(note[2]).toBe('雲錦×4、青花瓷×3');
    expect(note[3]).toBe('帆 1 級・媽祖像 0 級・發現物 1 件');
    ship.cargo = {};
    expect(r.playerNote(g, p)[2]).toBe('船上沒有貨');
    ship.held = 3;
    expect(r.playerNote(g, p).at(-1)).toBe('扣押中，還剩 3 天');
    // (ui/statuses.ts reads newsList)
    expect(r.newsList()).toEqual([]);
    run(r.tangbao(p));
    const list = r.newsList();
    expect(list.length).toBe(1);
    expect(list[0].days).toBeGreaterThan(0);
    expect(list[0].note.length).toBeGreaterThan(3);
  });

});
