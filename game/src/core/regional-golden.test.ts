import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBoard, type RawMap } from './board';
import { DOOR_STEP, Game, HOLIDAY_GIFT, REMAKE_CARD_POOL, REMAKE_FRAME_CHAIN, REMAKE_FREE_BUILD, REMAKE_HOTEL, REMAKE_HOTEL_BLAST } from './game';
import { pack } from './date';
import { saveGame } from './save';
import { REMAKE_CARD_SUPPLY } from './modules/cards';
import { STOCK_TAX_INDEX } from './modules/events';
import { FORK_LRU, Forks } from './modules/forks';
import { REMAKE_AI_ONE_CARD } from './modules/tools';
import type { GameSettings } from './types';

/**
 * Normal mode stays the original (docs/rules/18 §1): the 大富豪模式 local news / fate and the world-wide decks must not
 * touch a normal game. Every map (the eight originals and the five remake cities, which a normal game can also play)
 * runs 200 computer days from a fixed seed; the hash of every step and of the final save must equal the hashes taken
 * before the local events were added (2026-10-16, commit 5cdb6a8 + the working tree then).
 *
 * 2026-10-18 the fork choices changed on purpose (docs/rules/14 §2: every real road equally likely, 0..5 instead of
 * the relative 直走/左轉/右轉), which changes every path and so every hash: `GOLDEN` was taken once then. With the
 * test hook `Forks.legacy` (the earlier rule) the runs must still give the hashes taken before, bit for bit — the
 * proof that nothing but the fork choices changed.
 *
 * 2026-10-22 the release from the hospital / prison changed on purpose (GitHub issue #2; docs/rules/06 §9.3.1): the one
 * released walks out onto the door square first and that square is resolved (a mine there sends them back in), as the
 * original's who_plays 0x10 step does. Every map's hash changed: on all of them the 'leave-hospital' / 'leave-prison'
 * event now comes at the walk out (after the 'turn' event) instead of at the turn start, and on all but 100 東京 the
 * runs then differ (a mine, a god, a time bomb on a door square, a carried bomb counting the walk-out step). `GOLDEN`
 * was taken again then; with the test hook `DOOR_STEP` off every map gives the hashes taken before (ONE_CARD), and the
 * further tests below turn it off too — the proof that nothing but the release changed.
 *
 * 2026-10-23 the fork arrows changed on purpose (the user: players circled one area for months; docs/rules/14 §2): a
 * player walks out of a fork by the way they took least recently there (never taken first), instead of a choice
 * drawn again with the step's rand(). The step still draws that rand(), but every path and so every hash changed:
 * `GOLDEN` was taken again then; with the test hook `FORK_LRU` off every map gives the hashes taken before (DOOR),
 * and the further tests below turn it off too — the proof that nothing but the way out of the forks changed.
 */
const KEYS: Record<number, string> = { 100: 'tokyo', 101: 'osaka', 102: 'sapporo', 103: 'kyushu', 104: 'okinawa' };
const mapFile = (id: number) => fileURLToPath(new URL(id >= 100 ? `../../../editor/site/assets/remake/${KEYS[id]}.json` : `../../../editor/site/assets/map-${id}.json`, import.meta.url));
const MAPS = [0, 1, 2, 3, 4, 5, 6, 7, 100, 101, 102, 103, 104];
const have = MAPS.every(id => existsSync(mapFile(id)));

/**
 * The rules level the runs play at (core/compat.ts): 1.2.2, before the auction ceiling on the reserve (1.2.3, the
 * user 2026-11-15) — so every hash below stays; AUCTION holds the runs with it (1.2.9, before the 保留股份 on the market, 1.3.0); OPEN at level none: all on.
 */
let goldenLevel: string | undefined = '1.2.2';
export function goldenRun(mapId: number, days: number): string {
  const board = parseBoard(JSON.parse(readFileSync(mapFile(mapId), 'utf8')) as RawMap);
  const settings: GameSettings = {
    mapId, players: [0, 4, 9, 11].map(character => ({ character, human: false })),
    fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 10, 14), seed: 9000 + mapId,
    ...(goldenLevel ? { level: goldenLevel } : {}),
  };
  const game = new Game(settings, board);
  const h = createHash('sha256');
  const flow = game.run();
  let boards = 0;
  for (let r = flow.next(); !r.done && game.daysElapsed < days; r = flow.next()) {
    const s = r.value as { t?: string; kind?: string };
    if (s.t === 'fx' && (s.kind === 'news' || s.kind === 'fate')) boards++;
    // The lab's line names its owner since 2026-10-18 (「X的Y開發完成！」, the user): the wording only, hashed as before.
    const say = r.value as { t?: string; text?: string };
    if (say.t === 'say' && say.text && /開發完成！$/.test(say.text)) { h.update(JSON.stringify({ ...say, text: say.text.replace(/^.+?的(?=[^的]+開發完成！$)/, '') })); continue; }
    // Words for watchers only (core/challenge.ts, 2026-11-02): a card that worked, a lab's tool done, what 免罪卡 blocked.
    if (s.t === 'fx' && (s.kind === 'card-done' || s.kind === 'lab-done')) continue;
    const v = r.value as { t?: string; kind?: string; data?: Record<string, unknown> };
    if (v.t === 'fx' && v.kind === 'card' && v.data?.what) { const { what: _w, ...data } = v.data; h.update(JSON.stringify({ ...v, data })); continue; }
    h.update(JSON.stringify(r.value));
  }
  // The run must really cover the days and draw news and fate (else the hash proves nothing).
  if (!game.over && game.daysElapsed < days) throw new Error(`map ${mapId}: only ${game.daysElapsed} days`);
  if (boards < 5) throw new Error(`map ${mapId}: only ${boards} news / fate boards`);
  if (process.env.RICH4_PRINT_GOLDEN) console.log(mapId, game.daysElapsed, boards, !!game.over);
  const save = saveGame(game) as unknown as Record<string, unknown>;
  delete save.savedAt;
  // (the level is the harness's, not the run's)
  delete (save.settings as Record<string, unknown>).level;
  // The task tracker (core/challenge.ts, in every game since 2026-11-02 for the 圖鑑) only watches: left out, like savedAt.
  delete save.challenge;
  // 槓桿 (2026-11-07): the stock module's positions, none in a computer game; left out, so the hash proves nothing else changed.
  const stocks = (save.modules as Record<string, Record<string, unknown>>).stocks;
  if (Array.isArray(stocks.positions) && !stocks.positions.length && stocks.nextPosition === 1) { delete stocks.positions; delete stocks.nextPosition; }
  // ＨＯＴＥＬ１１ (2026-11-07): 派對模式 only, so none here.
  if (stocks.hotelSlot === -1 && stocks.hotelBoss === 0) { delete stocks.hotelSlot; delete stocks.hotelBoss; }
  // 認購上限 (issue #148, compat 'subscribe-cap', 1.3.1): the tile's sales count, empty before it — left out then.
  if (Array.isArray(stocks.subscribed) && !stocks.subscribed.length) delete stocks.subscribed;
  h.update(JSON.stringify(save));
  return h.digest('hex').slice(0, 16);
}

/**
 * 2026-11-03 the holiday gift cards came back (the original's holiday table effect bit 8, docs/rules/01 §4.4; the user:
 * 「原版聖誕節每人送一張卡」): every run here crosses 12/25, so every hash changed. HOLIDAY is the runs with them; with
 * HOLIDAY_GIFT off every map gives GOLDEN below — the proof that nothing else changed.
 */
const HOLIDAY: Record<number, string> = {
  0: 'e9fb15e954d6c89d', 1: '772c600bf47f435c', 2: '369ce5d1cf3d97ae', 3: '69dadee7f72921cd', 4: 'd70913c499ea1a28',
  5: '67a8f3452223b673', 6: 'ed85651f3b874db9', 7: 'aaa1e9dfda8b63f2', 100: 'f72ffe5f0b4bba62', 101: '49d2bb692ec6e0d9',
  102: 'deeaab5ac74681bc', 103: '6a25ee6b91881ea0', 104: '00746d3be2dee08b',
};

/** The runs as the game plays now: HOLIDAY with 證交稅 not × F (issue #87, 2026-11-11). */
const TAX: Record<number, string> = { ...HOLIDAY, 4: '4419de6945338937' };

/** The runs as the game plays now: TAX with a computer's auction ceiling on the reserve (1.2.3, compat 'auction-cap'). */
const AUCTION: Record<number, string> = { ...TAX, 6: 'a395d6d52a753c2d', 7: '987496a163a69af4', 102: '43cd0d0c5ea97696' };

/** The runs as the game plays now: AUCTION with the 嫁禍卡 passed on and a blast's hotel guests to the hospital (2026-11-24). */
const NOW: Record<number, string> = { ...AUCTION };
/** OPEN with a company's tile selling at most 2,000 of its shares in a game (compat 'subscribe-cap', 1.3.1; issue #148). */
const CAP: Record<number, string> = {
  0: '73696ff530178026',
  1: 'b1fdfe3b55317658',
  2: '1ee20cf19743ca59',
  3: '3c931bcff3696131',
  4: 'b9f64466bd64fd2b',
  5: '848b66a0b8703465',
  6: '6f39068f2eaaad05',
  7: '3a0597846ffafe59',
  100: '8cb9be2229cb4870',
  101: 'b8079ab3dfe5c42c',
  102: 'a4166db5c226ceaf',
  103: 'bd1284939270c945',
  104: 'b3218e3a576ed28e',
};
/** CAP with 除夕 by the game's own table (compat 'lunar-table', 1.4.0): only 武俠's run has one — 2027's a day earlier than this machine's ICU has it. */
const LUNAR: Record<number, string> = { ...CAP, 5: '906a3a4a94a0d513' };
/** NOW with a company's 保留股份 on the market (compat 'open-shares', 2026-11-25). */
const OPEN: Record<number, string> = {
  0: '16f7db74a17819ae',
  1: 'cf839ee2e25c3a8b',
  2: 'e86c41e6161d3480',
  3: '4798bedb22d6b931',
  4: '94873037f329c253',
  5: '2e766bdb77fc7ecf',
  6: '22d2675f9d586169',
  7: '96627c743e785d7e',
  100: '95284cc5eac66cb2',
  101: '6c41c467c3391ba0',
  102: '6db26e5c0012da4f',
  103: 'db95a5693b2a61b2',
  104: '302ea4bafb22490c',
};

/** Hashes with the least recently taken way out of every fork (FORK_LRU, 2026-10-23; docs/rules/14 §2). */
const GOLDEN: Record<number, string> = {
  0: 'cdf777b9fad5995f', 1: '777d5182edc286b4', 2: '56ac88c462d20dac', 3: 'd9058ecdead0124e', 4: '743985bc18297c9a',
  5: 'ce80a5aa349d547e', 6: 'b886936e16b42112', 7: '65e1bc9a87c31a2a', 100: 'f028b16f64e42b15', 101: '12c583ed6312246b',
  102: 'fb2f53ccc4b0856f', 103: '75eaae1c0554eb79', 104: 'f02caa6f4d357a0b',
};

/**
 * Before FORK_LRU (the GOLDEN of 2026-10-22): hashes with the walk out of the hospital / prison onto the door square
 * (DOOR_STEP, issue #2). With FORK_LRU off every map gives these, checked by the second test.
 */
const DOOR: Record<number, string> = {
  0: '97a67828cad8a731', 1: 'b991e6216bfd844c', 2: '2619bcb644c36d24', 3: 'c6613ce9f78f8925', 4: 'ca625138d6bc7d25',
  5: '7780a6cbf7941d44', 6: '79fb33090daf03b0', 7: '4e55a87a04404326', 100: '080f2b186fcfa504', 101: '2690839886b9a9b9',
  102: '6e57556a29412ec0', 103: '3715540a1c34196c', 104: '83bed89b24d5bd5d',
};

/**
 * Before DOOR_STEP (the GOLDEN of 2026-10-19 to 2026-10-21): hashes with the computer buying at most one copy of each
 * card per shop visit (REMAKE_AI_ONE_CARD, the user 2026-10-19; docs/rules/05 §10.2). Every map but 5 and 100 東京
 * changed (a computer bought a second copy there); with it off every map gives the hashes below (CARD_SUPPLY),
 * checked by the third test.
 */
const ONE_CARD: Record<number, string> = {
  0: 'e4d97f7dcf97b2a1', 1: '839e37c9749bdfed', 2: '8029ac451da73f4a', 3: '3847d9339f293381', 4: 'dacacfce21273218',
  5: 'b23b5f88b3913d53', 6: '4717d843c10d42cc', 7: 'fbc0eec86fe619b4', 100: 'cff54e1e7cf1b3a3', 101: '67bd4827025f8489',
  102: 'f6ff562ee131cd4e', 103: '5d85c5989bca43fa', 104: '47f91258b25626f2',
};

/**
 * Hashes with the remake's copies per card (REMAKE_CARD_SUPPLY, the user 2026-10-19; docs/rules/04 §1): every map's
 * pool differs from day one, so every hash changed. With the original copies every map gives the hashes below
 * (CARD_POOL), checked by the fourth test.
 */
const CARD_SUPPLY: Record<number, string> = {
  0: '3ee254372c8f6c42', 1: '9e27482c05e1ecf1', 2: 'c835a5214aa866fb', 3: '9ca87d7996071b2d', 4: 'a999b750a731a053',
  5: 'b23b5f88b3913d53', 6: '2634aa66c04ebef6', 7: '6a487ce7b1ea11ea', 100: 'cff54e1e7cf1b3a3', 101: '740ca5fbd2abeb5a',
  102: '6e7c3c5ff1d8ca5e', 103: '46fc42cc85c4c9c3', 104: '53cd9bcad31bbfa7',
};

/**
 * Hashes with the card pool that stops at 0 (REMAKE_CARD_POOL, 2026-10-19; docs/rules/04 §2.1): the original's byte
 * wrapped a card handed out when none was left to 255 copies, which then filled the whole draw pool (the user's
 * shelves and draws were all 均富卡). Two maps hit it in these runs: 3 and 100 東京. With it off every map gives the
 * hashes below (FREE_BUILD), checked by the fifth test.
 */
const CARD_POOL: Record<number, string> = {
  0: 'ff64da19cc51dc47', 1: 'f0246854a78ee808', 2: 'e3fcb95c703f1d06', 3: '402fe158a58989ee', 4: '7e01b1cee5d1146e',
  5: 'd21d73aecf156451', 6: '3c325285a23ded9b', 7: '8f129350179c3558', 100: '4d0f94de316caeff', 101: 'b5bc53d6150f8a55',
  102: '33d99b88ea6f0bc5', 103: 'fc429a45646aaf27', 104: '2e436d9ef29514b5',
};

/**
 * Hashes with the construction company's free floors on large plots too (REMAKE_FREE_BUILD, the user 2026-10-18;
 * docs/rules/02 §5): with them off every map gives the hashes below (HOTEL), checked by the sixth test. Four maps
 * changed: 2 (day 193), 100 東京 (days 152, 187) and 101 大阪 (days 73, 124) only in the fireworks flag of a floor
 * that topped a property out on the second step (everything else bit for bit); 102 札幌 from day 17, where the
 * computer's free floors went on an empty large plot (#4005) instead of its level-2 facility.
 */
const FREE_BUILD: Record<number, string> = {
  0: 'ff64da19cc51dc47', 1: 'f0246854a78ee808', 2: 'e3fcb95c703f1d06', 3: '3531ca59818d688a', 4: '7e01b1cee5d1146e',
  5: 'd21d73aecf156451', 6: '3c325285a23ded9b', 7: '8f129350179c3558', 100: '886c4fd637afada1', 101: 'b5bc53d6150f8a55',
  102: '33d99b88ea6f0bc5', 103: 'fc429a45646aaf27', 104: '2e436d9ef29514b5',
};

/**
 * Before REMAKE_FREE_BUILD: hashes with the fork choices of 2026-10-18 (docs/rules/14 §2) and the remake's hotel
 * rules of the same day (REMAKE_HOTEL: 免費卡 / 嫁禍卡 on a stay, 土地公 at check-out; docs/rules/02 §4.3, 06 §5.5).
 * Maps 0, 7, 102 and 103 changed with the hotel rules (a stay framed or a hotel taken at check-out in those runs);
 * with them off every map gives the fork-rule hashes below (FORKS_ONLY), checked by the seventh test.
 */
const HOTEL: Record<number, string> = {
  0: 'ff64da19cc51dc47', 1: 'f0246854a78ee808', 2: 'bda32fecd5e7d8d1', 3: '3531ca59818d688a', 4: '7e01b1cee5d1146e',
  5: 'd21d73aecf156451', 6: '3c325285a23ded9b', 7: '8f129350179c3558', 100: '85ddb441591645bf', 101: 'e7b047bbe7fc0067',
  102: 'c21cd9facece35d5', 103: 'fc429a45646aaf27', 104: '2e436d9ef29514b5',
};

/** The fork-rule hashes of 2026-10-18 before the hotel rules (REMAKE_HOTEL off). */
const FORKS_ONLY: Record<number, string> = {
  0: '1ec7b32d388daaf6', 1: 'f0246854a78ee808', 2: 'bda32fecd5e7d8d1', 3: '3531ca59818d688a', 4: '7e01b1cee5d1146e',
  5: 'd21d73aecf156451', 6: '3c325285a23ded9b', 7: '80b147d1bcc5e179', 100: '85ddb441591645bf', 101: 'e7b047bbe7fc0067',
  102: '292bc4eba5631a1f', 103: 'c6d0981b302b83fb', 104: '2e436d9ef29514b5',
};

/** Hashes taken before the regional events existed, with the earlier fork rule (`Forks.legacy`). */
const LEGACY: Record<number, string> = {
  0: '897efe927eed0cdc', 1: 'f9fc6f63f125f531', 2: '0ced4144f7a073b8', 3: '2fe8ea37cebb1349', 4: '2eb7120b12b7b482',
  5: 'd86c865fcf563ada', 6: '52dd1728be1481bd', 7: 'b40755b198f271f4', 100: 'f9d23758716ca428', 101: '2910bb8883533e34',
  102: 'c1539c9b48b6f16e', 103: '3017f90d8f361881', 104: 'ae6f0403ac401dbc',
};

describe.skipIf(!have)('normal mode is unchanged by 大富豪模式 local events', () => {
  // (the holiday gift cards of 2026-11-03 change every map's run at 12/25: the hashes below are all from before them,
  // so they are off here; HOLIDAY below holds the runs with them, and the proof that nothing else changed is that with
  // them off every map gives GOLDEN.)
  // (likewise 證交稅 without × F, issue #87 of 2026-11-11: on, as the original, every run below plays as before; TAX
  // holds the runs as the game plays now — only map 4 meets that news with shares held.)
  // (the 嫁禍卡 passed on and the hotel guests hurt by a blast, 2026-11-24, are off here too: the hashes below are from
  // before them; NOW holds the runs with them, as the game plays now.)
  beforeAll(() => { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; REMAKE_FRAME_CHAIN.on = false; REMAKE_HOTEL_BLAST.on = false; });
  afterAll(() => { HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false; REMAKE_FRAME_CHAIN.on = true; REMAKE_HOTEL_BLAST.on = true; });
  it('as the game plays now (CAP with 除夕 by the table, 1.4.0) every map plays as LUNAR', () => {
    HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false; goldenLevel = undefined; REMAKE_FRAME_CHAIN.on = true; REMAKE_HOTEL_BLAST.on = true;
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      if (process.env.RICH4_PRINT_GOLDEN) console.log('LUNAR', JSON.stringify(got));
      expect(got).toEqual(LUNAR);
    } finally { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; goldenLevel = '1.2.2'; REMAKE_FRAME_CHAIN.on = false; REMAKE_HOTEL_BLAST.on = false; }
  }, 120_000);
  it('at 1.3.3 (OPEN with a company tile selling at most 2,000 shares, 1.3.1; 除夕 by the device\'s calendar) every map plays as CAP', () => {
    HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false; goldenLevel = '1.3.3'; REMAKE_FRAME_CHAIN.on = true; REMAKE_HOTEL_BLAST.on = true;
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      expect(got).toEqual(CAP);
    } finally { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; goldenLevel = '1.2.2'; REMAKE_FRAME_CHAIN.on = false; REMAKE_HOTEL_BLAST.on = false; }
  }, 120_000);
  it('at 1.3.0 (NOW with the 保留股份 on the market, 2026-11-25) every map plays as OPEN', () => {
    HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false; goldenLevel = '1.3.0'; REMAKE_FRAME_CHAIN.on = true; REMAKE_HOTEL_BLAST.on = true;
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      if (process.env.RICH4_PRINT_GOLDEN) console.log('OPEN', JSON.stringify(got));
      expect(got).toEqual(OPEN);
    } finally { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; goldenLevel = '1.2.2'; REMAKE_FRAME_CHAIN.on = false; REMAKE_HOTEL_BLAST.on = false; }
  }, 120_000);
  it('until 1.3 (AUCTION with the 嫁禍卡 passed on and the hotel guests hurt by a blast) every map plays as NOW', () => {
    HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false; goldenLevel = '1.2.9'; REMAKE_FRAME_CHAIN.on = true; REMAKE_HOTEL_BLAST.on = true;
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      if (process.env.RICH4_PRINT_GOLDEN) console.log('NOW', JSON.stringify(got));
      expect(got).toEqual(NOW);
    } finally { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; goldenLevel = '1.2.2'; REMAKE_FRAME_CHAIN.on = false; REMAKE_HOTEL_BLAST.on = false; }
    }, 120_000);
  it('until 1.3 (the 1.2.3 auction ceiling on the reserve, holiday gifts, 證交稅 without × F) every map plays as AUCTION', () => {
    HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false; goldenLevel = '1.2.9';
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      if (process.env.RICH4_PRINT_GOLDEN) console.log('AUCTION', JSON.stringify(got));
      expect(got).toEqual(AUCTION);
    } finally { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; goldenLevel = '1.2.2'; }
  });
  it('at 1.2.2 (the auction ceiling on the price, holiday gifts, 證交稅 without × F) every map plays as TAX', () => {
    HOLIDAY_GIFT.on = true; STOCK_TAX_INDEX.on = false;
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      if (process.env.RICH4_PRINT_GOLDEN) console.log(JSON.stringify(got));
      expect(got).toEqual(TAX);
    } finally { HOLIDAY_GIFT.on = false; STOCK_TAX_INDEX.on = true; }
  });
  it('with the holiday gift cards (12/25) every map plays as HOLIDAY', () => {
    HOLIDAY_GIFT.on = true;
    try {
      const got: Record<number, string> = {};
      for (const id of MAPS) got[id] = goldenRun(id, 200);
      if (process.env.RICH4_PRINT_GOLDEN) console.log(JSON.stringify(got));
      expect(got).toEqual(HOLIDAY);
    } finally { HOLIDAY_GIFT.on = false; }
  });
  it('every map plays bit for bit as before', () => {
    const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
    if (process.env.RICH4_PRINT_GOLDEN) console.log(JSON.stringify(got));
    for (const id of MAPS) expect(got[id], `map ${id}`).toBe(GOLDEN[id]);
  }, 120_000);

  it('with the 0..5 fork choices (FORK_LRU off) every map plays bit for bit as before 2026-10-23', () => {
    FORK_LRU.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (fork choices 0..5)`).toBe(DOOR[id]);
    } finally { FORK_LRU.on = true; }
  }, 120_000);

  it('with the earlier release from the hospital / prison every map plays bit for bit as before 2026-10-22', () => {
    FORK_LRU.on = false; DOOR_STEP.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (door step off)`).toBe(ONE_CARD[id]);
    } finally { FORK_LRU.on = true; DOOR_STEP.on = true; }
  }, 120_000);

  it('with the computer buying as in the original every map plays as with the remake copies per card', () => {
    FORK_LRU.on = false; DOOR_STEP.on = false; REMAKE_AI_ONE_CARD.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (computer buys every copy)`).toBe(CARD_SUPPLY[id]);
    } finally { FORK_LRU.on = true; DOOR_STEP.on = true; REMAKE_AI_ONE_CARD.on = true; }
  }, 120_000);

  it('with the original copies per card every map plays as with the card pool fix', () => {
    FORK_LRU.on = false; DOOR_STEP.on = false; REMAKE_AI_ONE_CARD.on = false; REMAKE_CARD_SUPPLY.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (original copies)`).toBe(CARD_POOL[id]);
    } finally { FORK_LRU.on = true; DOOR_STEP.on = true; REMAKE_AI_ONE_CARD.on = true; REMAKE_CARD_SUPPLY.on = true; }
  }, 120_000);

  it('with the card pool wrapping as in the original every map plays as with the free floors', () => {
    FORK_LRU.on = false; DOOR_STEP.on = false; REMAKE_AI_ONE_CARD.on = false; REMAKE_CARD_SUPPLY.on = false; REMAKE_CARD_POOL.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (card pool wraps)`).toBe(FREE_BUILD[id]);
    } finally { FORK_LRU.on = true; DOOR_STEP.on = true; REMAKE_AI_ONE_CARD.on = true; REMAKE_CARD_SUPPLY.on = true; REMAKE_CARD_POOL.on = true; }
  }, 120_000);

  it('with the free floors on large plots off every map plays as with the hotel rules', () => {
    FORK_LRU.on = false; DOOR_STEP.on = false; REMAKE_AI_ONE_CARD.on = false; REMAKE_CARD_SUPPLY.on = false; REMAKE_CARD_POOL.on = false; REMAKE_FREE_BUILD.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (free floors on large plots off)`).toBe(HOTEL[id]);
    } finally { FORK_LRU.on = true; DOOR_STEP.on = true; REMAKE_AI_ONE_CARD.on = true; REMAKE_CARD_SUPPLY.on = true; REMAKE_CARD_POOL.on = true; REMAKE_FREE_BUILD.on = true; }
  }, 120_000);

  it('with the hotel rules off (and the free floors on large plots) every map plays as with the fork rule alone', () => {
    FORK_LRU.on = false; DOOR_STEP.on = false; REMAKE_AI_ONE_CARD.on = false; REMAKE_CARD_SUPPLY.on = false; REMAKE_CARD_POOL.on = false; REMAKE_HOTEL.on = false; REMAKE_FREE_BUILD.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (hotel rules off)`).toBe(FORKS_ONLY[id]);
    } finally { FORK_LRU.on = true; DOOR_STEP.on = true; REMAKE_AI_ONE_CARD.on = true; REMAKE_CARD_SUPPLY.on = true; REMAKE_CARD_POOL.on = true; REMAKE_HOTEL.on = true; REMAKE_FREE_BUILD.on = true; }
  }, 120_000);

  it('with the earlier fork rule (and the remake rules above off) every map still plays bit for bit as before 2026-10-18', () => {
    Forks.legacy = true; FORK_LRU.on = false; DOOR_STEP.on = false; REMAKE_AI_ONE_CARD.on = false; REMAKE_CARD_SUPPLY.on = false; REMAKE_CARD_POOL.on = false; REMAKE_HOTEL.on = false; REMAKE_FREE_BUILD.on = false;
    try {
      const got = Object.fromEntries(MAPS.map(id => [id, goldenRun(id, 200)]));
      for (const id of MAPS) expect(got[id], `map ${id} (legacy forks)`).toBe(LEGACY[id]);
    } finally { Forks.legacy = false; FORK_LRU.on = true; DOOR_STEP.on = true; REMAKE_AI_ONE_CARD.on = true; REMAKE_CARD_SUPPLY.on = true; REMAKE_CARD_POOL.on = true; REMAKE_HOTEL.on = true; REMAKE_FREE_BUILD.on = true; }
  }, 120_000);
});
