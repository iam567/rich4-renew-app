/**
 * 盛世起航 · 南京城's own news and fate decks (shengshi-city-events.ts, docs/rules/41): the counts and tones the user
 * asked for, effects the deck runner knows, nothing that evens money out, and every card run on the map.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseBoard } from './board';
import { Game, MAP_RULES } from './game';
import { pack } from './date';
import { drawCnDeck } from './changan';
import { NANJING_MAP, NANJING_PAPER, ShengshiCityRules } from './shengshi-city';
import './shengshi-voyage'; // registers map 112 (the city's decks play through the voyage's rules)
import { SS_CITY_FATE, SS_CITY_NEWS } from './shengshi-city-events';

/** The effects modules/regional-events.ts runs, by deck (regional-data.ts FateEffect / NewsEffect). */
const FATE_EFFECTS = ['gain', 'fine', 'hospital', 'prison', 'stay', 'card', 'tool', 'vanish', 'turn', 'points', 'upgrade', 'repair', 'lose-card'];
const NEWS_EFFECTS = ['stay', 'per-lot', 'per-level', 'value-tax', 'facility', 'damage', 'area', 'stocks', 'company', 'street', 'everyone', 'top-owner',
  'renovate', 'cards-all', 'tools-all', 'take-tools', 'turn-all', 'one-hospital', 'typhoon'];

describe('盛世起航 · 南京城 decks', () => {
  it('20 news and 20 fates, the fates 8 good to 12 bad', () => {
    expect(SS_CITY_NEWS).toHaveLength(20);
    expect(SS_CITY_FATE).toHaveLength(20);
    expect(SS_CITY_FATE.filter(e => e.tone === 'good')).toHaveLength(8);
    expect(SS_CITY_FATE.filter(e => e.tone === 'bad')).toHaveLength(12);
    expect(SS_CITY_NEWS.filter(e => e.tone === 'good')).toHaveLength(8);
    expect(SS_CITY_NEWS.filter(e => e.tone === 'bad')).toHaveLength(12);
  });

  it('ids are unique, in the map\'s own names, and fit a picture file name', () => {
    const ids = [...SS_CITY_NEWS, ...SS_CITY_FATE].map(e => e.id);
    expect(new Set(ids).size).toBe(40);
    for (const e of SS_CITY_NEWS) expect(e.id).toMatch(/^nj-n-[a-z0-9-]+$/);
    for (const e of SS_CITY_FATE) expect(e.id).toMatch(/^nj-f-[a-z0-9-]+$/);
    expect(new Set([...SS_CITY_NEWS, ...SS_CITY_FATE].map(e => e.head)).size).toBe(40);
  });

  it('only effects the runner knows, and none that evens money out', () => {
    for (const e of SS_CITY_NEWS) expect(NEWS_EFFECTS, e.id).toContain(e.effect.t);
    for (const e of SS_CITY_FATE) expect(FATE_EFFECTS, e.id).toContain(e.effect.t);
    // no original entries in other words (均富 / 均貧 and their like live in the original decks)
    for (const e of [...SS_CITY_NEWS, ...SS_CITY_FATE]) {
      expect(['orig', 'wreck', 'exile'], e.id).not.toContain(e.effect.t);
      expect(e.text, e.id).not.toMatch(/均富|均貧|平分|平均/);
    }
  });

  it('every card: a story line and a result line, the tone matching the effect', () => {
    for (const e of [...SS_CITY_NEWS, ...SS_CITY_FATE]) {
      expect(e.text.split('\n'), e.id).toHaveLength(2);
      expect(e.head.length, e.id).toBeLessThanOrEqual(8);
      const fx = e.effect as { t: string; amount?: number | { min: number; max: number }; up?: boolean; factor?: number };
      const sum = typeof fx.amount === 'object' ? fx.amount.min : fx.amount;
      if (fx.t === 'gain' || fx.t === 'card' || fx.t === 'tool' || fx.t === 'upgrade') expect(e.tone, e.id).toBe('good');
      if (fx.t === 'fine' || fx.t === 'prison' || fx.t === 'hospital' || fx.t === 'repair' || fx.t === 'lose-card') expect(e.tone, e.id).toBe('bad');
      if (fx.t === 'points' || fx.t === 'everyone' || fx.t === 'per-lot') expect(e.tone, e.id).toBe(sum! > 0 ? 'good' : 'bad');
      if (fx.t === 'stocks' || fx.t === 'company') expect(e.tone, e.id).toBe(fx.up ? 'good' : 'bad');
      if (fx.t === 'street') expect(e.tone, e.id).toBe(fx.factor! > 1 ? 'good' : 'bad');
    }
  });

  it('map 112 plays by these decks', () => {
    expect(MAP_RULES[NANJING_MAP]).toBeTypeOf('function');
  });
});

const FILE = '../editor/site/assets/remake/nanjing.json'; // the map file is not in the repository yet
describe.skipIf(!existsSync(FILE))('盛世起航 · 南京城 decks on the map', () => {
  const raw = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
  const game = (seed: number) => {
    const g = new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map((character, i) => ({ character, human: i === 0 })), fundIndex: 1, traffic: 0,
      landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(1405, 7, 11), seed }, parseBoard(raw));
    for (const q of g.players) {
      const n = g.board.nodes[10 + q.id * 7];
      q.placed = true; q.whoPlays = q.human ? 1 : 2; q.cash = 50000; q.bank = 20000; q.points = 50; q.node = n.id; q.lastNode = n.adjacent.find(Boolean) ?? n.id;
      q.cards = [1, 2]; q.tools[0] = 1;
    }
    g.board.lands.forEach((l, i) => { if (i % 3) { l.owner = i % 4 + 1; l.level = i % 5; } });
    return g;
  };
  const drive = (f: Generator<unknown, unknown, unknown>) => {
    const steps: { t: string; kind?: string; data?: Record<string, unknown> }[] = [];
    let r = f.next();
    for (; !r.done; r = f.next(undefined as never)) steps.push(r.value as never);
    return { steps, value: r.value };
  };

  it('the game picks the city\'s rules, with the stocks the cards name', () => {
    const g = game(1);
    expect((g.rules as unknown as { city: unknown }).city).toBeInstanceOf(ShengshiCityRules); // (through the voyage's rules, core/shengshi-voyage.ts)
    for (const e of SS_CITY_NEWS) {
      for (const m of e.text.matchAll(/\{s(\d+)\}/g)) expect(g.stocks.stocks[Number(m[1])]?.name, e.id).toBeTruthy();
      const fx = e.effect as { t: string; slots?: number[] };
      // the stocks a card names in its words are the ones it moves
      if (fx.t === 'stocks') expect([...e.text.matchAll(/\{s(\d+)\}/g)].map(m => Number(m[1])), e.id).toEqual(fx.slots);
    }
    // the firms the stories are about
    const name = (s: number) => g.stocks.stocks[s].name;
    expect([name(0), name(1), name(2), name(4), name(8), name(11)]).toEqual(['寶鈔提舉司', '預備倉', '南京織造', '龍江船廠', '雲錦坊', '江南米行']);
  });

  for (const [kind, deck] of [['news', SS_CITY_NEWS], ['fate', SS_CITY_FATE]] as const) {
    it(`every ${kind} card runs, in whole words`, () => {
      for (const e of deck) for (const seed of [3, 17]) {
        const g = game(seed);
        if (e.when?.months) g.date = pack(1405, e.when.months[0], 11);
        const { steps, value } = drive(drawCnDeck(g, g.players[0], [e], kind, NANJING_PAPER) as never);
        expect(value, e.id).toBe(true);
        const board = steps.find(s => s.t === 'fx' && s.kind === kind);
        expect(board, e.id).toBeTruthy();
        expect(board!.data!.local, e.id).toBe(e.id);
        if (kind === 'news') expect(board!.data!.category, e.id).toBe(NANJING_PAPER);
        for (const s of steps) expect(JSON.stringify(s.data ?? {}), e.id).not.toMatch(/undefined|null的|NaN|\{\w+\}/);
        const text = String(board!.data!.text);
        expect(text.split('\n')[0], e.id).toBe(e.text.split('\n')[0]);
        expect(text, e.id).not.toMatch(/在地企業|、、|^、|的房屋.*^的房屋/m);
      }
    });
  }

  it('the cards handed out are never 均富卡 or 均貧卡 (the user 2026-12-04)', () => {
    const gifts = [...SS_CITY_NEWS, ...SS_CITY_FATE].filter(e => ['card', 'cards-all'].includes(e.effect.t) && !(e.effect as { id?: number }).id);
    expect(gifts.map(e => e.id).sort()).toEqual(['nj-f-jiming', 'nj-n-qilin']);
    const got = new Set<number>();
    for (const e of gifts) for (let seed = 1; seed <= 150; seed++) {
      const g = game(seed);
      for (const q of g.players) q.cards = [];
      drive(drawCnDeck(g, g.players[0], [e], e.id.startsWith('nj-n') ? 'news' : 'fate', NANJING_PAPER) as never);
      for (const q of g.players) for (const c of q.cards) got.add(c);
    }
    expect(got.size).toBeGreaterThan(10);
    expect(got.has(1)).toBe(false); expect(got.has(2)).toBe(false);
  });

  it('the months a seasonal card is out of, it is skipped', () => {
    const g = game(5);
    g.date = pack(1405, 10, 1);
    const seasonal = SS_CITY_NEWS.filter(e => e.when?.months);
    expect(seasonal.length).toBeGreaterThan(0);
    expect(drive(drawCnDeck(g, g.players[0], seasonal, 'news', NANJING_PAPER) as never).value).toBe(false);
  });

  it('a news or fate square draws from the city\'s decks', () => {
    for (const kind of ['news', 'fate'] as const) {
      const ids = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const g = game(seed);
        const { steps } = drive((kind === 'news' ? g.events.news(g.players[0]) : g.events.fate(g.players[0])) as never);
        const board = steps.find(s => s.t === 'fx' && s.kind === kind);
        if (board) ids.add(String(board.data!.local));
      }
      expect(ids.size, kind).toBeGreaterThan(8);
      for (const id of ids) expect(id).toMatch(kind === 'news' ? /^nj-n-/ : /^nj-f-/);
    }
  });

  it('nobody\'s money is evened out: a card moves everyone\'s the same way or only one player\'s', () => {
    for (const e of SS_CITY_NEWS) {
      const g = game(9);
      if (e.when?.months) g.date = pack(1405, e.when.months[0], 11);
      g.players[0].cash = 500000; g.players[1].cash = 1000; // a saver and a poor player
      const before = g.players.map(q => q.cash + q.bank);
      drive(drawCnDeck(g, g.players[0], [e], 'news', NANJING_PAPER) as never);
      const diff = g.players.map((q, i) => q.cash + q.bank - before[i]);
      // never one up while another is down
      expect(diff.some(d => d > 0) && diff.some(d => d < 0), e.id).toBe(false);
    }
  });
});
