/**
 * The in-game modifier (修改器): set a player's cash and deposit, give or clear tools and cards, max the building
 * under a player's feet, change the computers' level and force the dice of a player's next roll. It runs only in a
 * single-player game; 派對模式 shares its state with the other phones, so main.ts blocks it there. Every change marks
 * the game in its ledger, keeping it off the boards.
 */
import { companyOf, facilityOf, landOf, nodeById } from '../core/board';
import { playerName } from '../core/characters';
import { clearForcedRoll, forceNextRoll, forcedRoll } from '../core/forced-roll';
import type { Game } from '../core/game';
import { CARDS, COPY_CARD, HAND_LIMIT, TYCOON_CARDS, cardDef, handSlots, stackOf, type CardDef } from '../core/modules/cards';
import { MAX_HELD, TOOLS, TYCOON_TOOLS, type ToolDef } from '../core/modules/tools';
import { LEVEL_NAMES } from '../core/ranks';
import { ledgerOf } from '../core/stats';
import type { Player } from '../core/types';
import type { World } from '../core/world';
import { audio } from './audio';
import type { Hud } from './hud';
import { FACILITY_TYPES } from './info';
import './modifier.css';

export interface ModifierOptions {
  game: Game;
  /** 大富豪模式: its cities share one Player array and the difficulty belongs to the whole world. */
  world?: World;
  hud: Hud;
  /** The game screen updates its panels and map after a change. */
  changed(): void;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const DICE_OPTS = ['隨機', '1', '2', '3', '4', '5', '6'];
/** The card grid fits 99 tiles; more overflows it. This is a modifier, so it goes past the game's 15-slot hand limit. */
const CARD_SLOTS_MAX = 99;

interface Building {
  kind: 'land' | 'facility';
  obj: { level: number };
  label: string;
  level: number;
  max: number;
}

export function openModifier(opt: ModifierOptions): void {
  const { game, world, hud, changed } = opt;
  const players = world?.players ?? game.players;
  const tools: ToolDef[] = [...TOOLS, ...(world || game.world ? TYCOON_TOOLS : [])];
  for (const t of game.rules?.extraTools ?? []) if (!tools.some(x => x.id === t.id)) tools.push(t);
  const cardIds = new Set<number>(CARDS.map(c => c.id));
  if (world || game.world) { for (const c of TYCOON_CARDS) cardIds.add(c.id); cardIds.add(COPY_CARD); }
  for (const id of game.rules?.ownCards ?? []) cardIds.add(id);
  const cards: CardDef[] = [...cardIds].sort((a, b) => a - b).map(id => cardDef(id)).filter((c): c is CardDef => !!c);
  const stack = stackOf(game);
  const mark = () => { const l = ledgerOf(players); if (l) l.modified = true; };
  const current = players.findIndex(p => p.id === game.current && p.human);
  let sel = current >= 0 ? current : Math.max(0, players.findIndex(p => p.human));
  let toolId = tools[0].id;
  let cardId = cards[0].id;
  let cardQtyDraft: string | null = null;
  let dice: (number | null)[] = [0, 1, 2].map(i => forcedRoll(players[sel])?.[i] ?? null);
  let cashDraft: string | null = null, bankDraft: string | null = null;
  let note = '', noteBad = false;
  const lockLevel = !!game.settings.challenge;
  const levelNow = (): number => (lockLevel ? 2 : world ? world.settings.aiLevel ?? 0 : game.settings.aiLevel ?? 0);
  const toolNow = () => tools.find(t => t.id === toolId) ?? tools[0];
  const cardNow = () => cards.find(c => c.id === cardId) ?? cards[0];
  const target = (): Player => players[sel];
  const cardCount = (p: Player, id: number): number => p.cards.filter(c => c === id).length;
  const maxCardCount = (p: Player, id: number): number => {
    const before = cardCount(p, id), otherSlots = handSlots(p.cards, stack) - Math.ceil(before / stack);
    return Math.max(0, CARD_SLOTS_MAX - otherSlots) * stack;
  };
  /** What p stands on, in the city where p is (大富豪模式 has one board per city). */
  const locationAt = (p: Player) => {
    const cg = world ? (p.map !== undefined && p.map >= 0 && !p.trip ? world.cities[p.map] : undefined) : game;
    if (!cg || p.node <= 0) return null;
    const node = nodeById(cg.board, p.node);
    if (!node) return null;
    return { cg, node, land: landOf(cg.board, node), fac: facilityOf(cg.board, node), company: companyOf(cg.board, node) };
  };
  /** The building under p's feet. */
  const buildingAt = (p: Player): Building | null => {
    const loc = locationAt(p);
    if (!loc) return null;
    const { cg, land, fac } = loc;
    if (land) {
      if (!land.level && !land.chain) return null;
      const owner = land.owner ? `${cg.name(land.owner - 1)}的` : '';
      return { kind: 'land', obj: land, label: `${owner}${land.name}${land.chain ? ' 連鎖店' : ' 房屋'}`, level: land.level, max: land.chain ? 1 : 5 };
    }
    if (fac?.level) {
      const type = cg.rules?.facilityNames?.[fac.type] ?? FACILITY_TYPES[fac.type] ?? '設施';
      const owner = fac.owner ? `${cg.name(fac.owner - 1)}的` : '';
      return { kind: 'facility', obj: fac, label: `${owner}${fac.name}（${type}）`, level: fac.level, max: cg.facilityTop(fac) };
    }
    return null;
  };
  const buildingText = (p: Player): string => {
    const b = buildingAt(p);
    if (b) return `${b.label}：Lv.${b.level}／${b.max}`;
    const loc = locationAt(p);
    if (loc?.land) return `目前位置是空地「${loc.land.name}」，尚未蓋建築`;
    if (loc?.fac) return `目前位置是大型用地「${loc.fac.name}」，尚未蓋建築`;
    if (loc?.company) return `目前位置是公司「${loc.company.name}」，沒有可升級的建築`;
    if (loc?.node.ref === 8001) return '目前位置是醫院，沒有可升級的建築';
    if (loc?.node.ref === 8002) return '目前位置是監獄，沒有可升級的建築';
    return loc?.node.event ? '目前位置是事件格，沒有可升級的建築' : '目前位置是道路格，沒有可升級的建築';
  };
  const syncDice = () => { const f = forcedRoll(target()); dice = [0, 1, 2].map(i => f?.[i] ?? null); };

  const root = document.createElement('div');
  root.className = 'mod-panel';
  const render = () => {
    const p = target(), tool = toolNow(), card = cardNow(), building = buildingAt(p);
    const count = p.tools[tool.id - 1] ?? 0;
    const cardsHeld = cardCount(p, card.id);
    const cash = cashDraft ?? String(p.cash), bank = bankDraft ?? String(p.bank);
    const dieSelect = (i: number) => `<select class="mod-select mod-dice" data-dice="${i}">${DICE_OPTS.map((t, n) =>
      `<option value="${n === 0 ? '' : n}"${(dice[i] ?? null) === (n === 0 ? null : n) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    root.innerHTML = `
      <p class="mod-note${noteBad ? ' bad' : ''}">${note ? esc(note) : '修改後本局不計入排行榜'}</p>
      <div class="mod-sec"><b class="mod-title">對象玩家</b><div class="mod-chips">${players.map((q, i) =>
        `<button class="chip${i === sel ? ' on' : ''}" data-p="${i}">${esc(playerName(q))}${q.human ? '' : '<i>電腦</i>'}</button>`).join('')}</div></div>
      <div class="mod-sec"><b class="mod-title">資金（目前現金 ${p.cash.toLocaleString('en-US')}，存款 ${p.bank.toLocaleString('en-US')}）</b>
        <div class="mod-line">
          <label class="mod-field">現金<input class="mod-input" data-money="cash" inputmode="numeric" autocomplete="off" value="${esc(cash)}"></label>
          <label class="mod-field">存款<input class="mod-input" data-money="bank" inputmode="numeric" autocomplete="off" value="${esc(bank)}"></label>
          <button class="chip mod-chip" data-money-act="apply">套用</button>
        </div></div>
      <div class="mod-sec"><b class="mod-title">道具（${esc(playerName(p))}，${esc(tool.name)} ×${count}）</b>
        <div class="mod-line">
          <select class="mod-select" data-tool-sel>${tools.map(t =>
            `<option value="${t.id}"${t.id === tool.id ? ' selected' : ''}>${esc(t.name)}（持有 ×${p.tools[t.id - 1] ?? 0}）</option>`).join('')}</select>
          ${[['1', '＋1'], ['5', '＋5'], ['9', '設為 9'], ['0', '清零']].map(([n, label]) =>
            `<button class="chip mod-chip" data-tool-act="${n}">${label}</button>`).join('')}
        </div></div>
      <div class="mod-sec"><b class="mod-title">卡片（${esc(playerName(p))}，${esc(card.name)} ×${cardsHeld}）</b>
        <div class="mod-line">
          <select class="mod-select" data-card-sel>${cards.map(c =>
            `<option value="${c.id}"${c.id === card.id ? ' selected' : ''}>${esc(c.name)}（持有 ×${cardCount(p, c.id)}）</option>`).join('')}</select>
          <label class="mod-field">數量<input class="mod-input mod-qty" data-card-qty inputmode="numeric" autocomplete="off" value="${esc(cardQtyDraft ?? '1')}"></label>
          <button class="chip mod-chip" data-card-act="add">加入</button>
          <button class="chip mod-chip" data-card-act="set">設為</button>
          <button class="chip mod-chip" data-card-act="clear">清空</button>
        </div>
        <em class="mod-hint">手牌 ${handSlots(p.cards, stack)}/${CARD_SLOTS_MAX} 格（原版上限 ${HAND_LIMIT} 格；普通每格 1 張，大富豪每格 3 張）</em></div>
      <div class="mod-sec"><b class="mod-title">所在位置建築（${esc(playerName(p))}）</b>
        <div class="mod-line">
          <span class="mod-hint" data-building-info>${esc(buildingText(p))}</span>
          <button class="chip mod-chip" data-building-act="max"${building && building.level < building.max ? '' : ' disabled'}>升到最高</button>
        </div></div>
      <div class="mod-sec"><b class="mod-title">電腦難度${lockLevel ? '（挑戰模式固定「困難」）' : ''}</b>
        <div class="mod-chips">${LEVEL_NAMES.map((name, i) =>
          `<button class="chip${levelNow() === i ? ' on' : ''}" data-level="${i}"${lockLevel ? ' disabled' : ''}>${name}</button>`).join('')}</div></div>
      <div class="mod-sec"><b class="mod-title">骰子（${esc(playerName(p))} 的下一次擲骰）</b>
        <div class="mod-line">
          <label class="mod-field">第 1 顆${dieSelect(0)}</label>
          <label class="mod-field">第 2 顆${dieSelect(1)}</label>
          <label class="mod-field">第 3 顆${dieSelect(2)}</label>
          <button class="chip mod-chip" data-dice-act="apply">套用</button>
          <button class="chip mod-chip" data-dice-act="clear">清除</button>
        </div>
        <em class="mod-hint">只套用下一次；遙控骰子等道具以道具為準</em></div>`;
  };

  const applyMoney = () => {
    const p = target();
    const parse = (s: string | null, cur: number): number | null => {
      if (s === null) return cur;
      const t = s.replace(/[,\s]/g, '');
      if (!/^\d+$/.test(t)) return null;
      const n = Number(t);
      return Number.isSafeInteger(n) && n <= 1_000_000_000 ? n : null;
    };
    const cash = parse(cashDraft, p.cash), bank = parse(bankDraft, p.bank);
    if (cash === null || bank === null) {
      note = '請輸入 0～1,000,000,000 的整數金額'; noteBad = true; audio.ui('error'); render(); return;
    }
    p.cash = cash; p.bank = bank;
    cashDraft = null; bankDraft = null;
    mark(); changed();
    note = `已設定 ${playerName(p)} 現金 ${cash.toLocaleString('en-US')}、存款 ${bank.toLocaleString('en-US')}`; noteBad = false;
    audio.ui('yes'); render();
  };

  const applyTool = (act: number) => {
    const p = target(), tool = toolNow();
    while (p.tools.length < tool.id) p.tools.push(0);
    const before = p.tools[tool.id - 1] ?? 0;
    const after = act === 0 ? 0 : act === 9 ? MAX_HELD : Math.min(MAX_HELD, before + act);
    p.tools[tool.id - 1] = after;
    mark(); changed();
    note = `${playerName(p)} 的${tool.name}：×${before} → ×${after}`; noteBad = false;
    audio.ui(after === before ? 'click' : 'yes'); render();
  };

  const readCardQty = (): number | null => {
    const input = root.querySelector<HTMLInputElement>('[data-card-qty]');
    const raw = (input?.value ?? '1').replace(/[,\s]/g, '');
    if (!/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) ? n : null;
  };

  const setCardCount = (p: Player, id: number, n: number) => {
    let have = cardCount(p, id);
    while (have > n) { p.cards.splice(p.cards.lastIndexOf(id), 1); have -= 1; }
    while (have < n) { p.cards.push(id); have += 1; }
  };

  const applyCard = (act: 'add' | 'set' | 'clear') => {
    const p = target(), card = cardNow(), before = cardCount(p, card.id);
    let after = 0;
    if (act !== 'clear') {
      const qty = readCardQty();
      if (qty === null) { note = '數量請輸入 0 以上的整數'; noteBad = true; audio.ui('error'); render(); return; }
      if (act === 'add' && qty < 1) { note = '加入的數量要大於 0'; noteBad = true; audio.ui('error'); render(); return; }
      after = act === 'add' ? before + qty : qty;
      const max = maxCardCount(p, card.id);
      if (after > max) { note = `卡片格數上限為 ${CARD_SLOTS_MAX} 格：${card.name}最多 ${max} 張`; noteBad = true; audio.ui('error'); render(); return; }
    }
    if (after === before) { note = `${playerName(p)} 的${card.name}沒有變化`; noteBad = false; audio.ui('click'); render(); return; }
    setCardCount(p, card.id, after);
    mark(); changed();
    note = `${playerName(p)} 的${card.name}：×${before} → ×${after}`; noteBad = false;
    audio.ui('yes'); render();
  };

  const applyBuilding = () => {
    const p = target(), b = buildingAt(p);
    if (!b) { note = '目前位置沒有可升級的建築'; noteBad = true; audio.ui('error'); render(); return; }
    if (b.level >= b.max) { note = `${b.label}已經是最高等級`; noteBad = false; audio.ui('click'); render(); return; }
    const before = b.level;
    b.obj.level = b.max;
    mark(); changed();
    note = `${b.label}：Lv.${before} → Lv.${b.max}`; noteBad = false;
    audio.ui('yes'); render();
  };

  const applyLevel = (lv: 0 | 1 | 2 | 3) => {
    if (world) {
      world.settings.aiLevel = lv;
      for (const c of world.cities) c.settings.aiLevel = lv;
    } else game.settings.aiLevel = lv;
    mark(); changed();
    note = `電腦難度已設為「${LEVEL_NAMES[lv]}」`; noteBad = false;
    audio.ui('yes'); render();
  };

  const applyDice = (clear: boolean) => {
    const p = target(), had = !!forcedRoll(p);
    if (clear || dice.every(v => v === null)) {
      clearForcedRoll(p);
      if (had) { mark(); changed(); note = `已清除 ${playerName(p)} 的下一次擲骰`; audio.ui('no'); }
      else { note = '三顆都是隨機，沒有設定'; audio.ui('click'); }
      noteBad = false;
    } else {
      forceNextRoll(p, dice);
      mark(); changed();
      note = `已設定 ${playerName(p)} 的下一次擲骰`; noteBad = false;
      audio.ui('yes');
    }
    render();
  };

  root.addEventListener('click', e => {
    const t = e.target as HTMLElement, b = t.closest<HTMLElement>('button');
    if (!b || b.hasAttribute('disabled')) return;
    if (b.dataset.p !== undefined) {
      sel = Number(b.dataset.p); cashDraft = bankDraft = null; cardQtyDraft = null; note = ''; noteBad = false;
      syncDice(); audio.ui('click'); render(); return;
    }
    if (b.dataset.level !== undefined) { applyLevel(Number(b.dataset.level) as 0 | 1 | 2 | 3); return; }
    if (b.dataset.moneyAct) { applyMoney(); return; }
    if (b.dataset.toolAct !== undefined) { applyTool(Number(b.dataset.toolAct)); return; }
    if (b.dataset.cardAct) { applyCard(b.dataset.cardAct as 'add' | 'set' | 'clear'); return; }
    if (b.dataset.buildingAct) { applyBuilding(); return; }
    if (b.dataset.diceAct) { applyDice(b.dataset.diceAct === 'clear'); return; }
  });
  root.addEventListener('change', e => {
    const t = e.target as HTMLElement;
    if (t.dataset.toolSel !== undefined) { toolId = Number((t as HTMLSelectElement).value); audio.ui('click'); render(); return; }
    if (t.dataset.cardSel !== undefined) { cardId = Number((t as HTMLSelectElement).value); audio.ui('click'); render(); return; }
    if (t.dataset.dice !== undefined) { const i = Number(t.dataset.dice); dice[i] = (t as HTMLSelectElement).value ? Number((t as HTMLSelectElement).value) : null; }
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.money === 'cash') cashDraft = t.value;
    if (t.dataset.money === 'bank') bankDraft = t.value;
    if (t.dataset.cardQty !== undefined) cardQtyDraft = t.value;
  });

  render();
  void hud.settingsSheet('修改器', root, []);
  // The world can move on while the sheet is open (another seat's turn, a save loading, the walk finishing): keep the
  // building row showing where the chosen player stands now.
  const timer = window.setInterval(() => {
    if (!root.isConnected) { window.clearInterval(timer); return; }
    const info = root.querySelector<HTMLElement>('[data-building-info]');
    const text = buildingText(target());
    if (info && info.textContent !== text) info.textContent = text;
    const btn = root.querySelector<HTMLButtonElement>('[data-building-act]');
    if (btn) {
      const b = buildingAt(target());
      const off = !b || b.level >= b.max;
      if (btn.disabled !== off) btn.disabled = off;
    }
  }, 500);
}
