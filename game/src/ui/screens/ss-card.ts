/**
 * 盛世起航: a 紅卡 / 黑卡 used at sea (core/shengshi.ts priceCard; the user 2026-12-06: 「給我看看紅卡和黑卡的使用效果」).
 * There is no stock market out here, so the card names goods instead — the player's own for the 紅卡, the rivals' for the
 * 黑卡 — and they sell 10% dearer / cheaper for every ship at the next port it enters. The result on a card of the chart's
 * blue over the dimmed sea (cn-move's sea card, its look): the original's card picture, the percentage large, every good
 * named drawn with its name. A tap or a moment and it goes.
 */
import { fxScreens } from './registry';
import { fitOverlay } from './bank';
import { audio } from '../audio';
import { ASSETS } from '../assets';
import { CHARACTERS } from '../../core/characters';
import './cn-ui.css';
import './cn-move.css';
import './ss-card.css';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const GOODS_ART = `${ASSETS}/maps/remake/maker/goods`;

interface CardFx { card: number; pct: number; human: boolean; goods: { name: string; img: number }[] }

fxScreens['ss-card'] = async (ctx, fx) => {
  const d = fx.data as unknown as CardFx, up = d.pct > 0, goods = d.goods ?? [];
  // (a smaller stage than cn-move's, so the card comes out larger: a phone held upright shows it nearly as wide as the map)
  const size = (tall: boolean): [number, number] => (tall ? [500, 640] : [780, 540]);
  const ov = fitOverlay(ctx.area, 'cnm-ov', size, undefined, 0);
  ov.scene.classList.add('cn-scene', 'cnm-scene', 'cnm-sea', 'ssc-scene', up ? 'up' : 'down');
  const p = ctx.game.players[fx.p ?? 0], ch = p ? CHARACTERS[p.character] : undefined, face = ch ? ctx.bank.art('Data', 2, ch.id) : null;
  const pic = ctx.bank.art('Data', 570 + d.card);
  const n = Math.abs(d.pct);
  ov.scene.innerHTML = `
    <div class="cnm-card ssc-card${goods.length > 8 ? ' many' : ''}">
      <div class="cnm-tag">${up ? '紅卡' : '黑卡'}</div>
      <div class="ssc-top">
        ${pic ? `<img class="ssc-pic" src="${pic.src}" alt="" draggable="false">` : ''}
        <div class="ssc-say">
          <div class="cnm-head">${face ? `<img src="${face.src}" alt="">` : ''}<b>${up ? '貨價看漲' : '貨價看跌'}</b></div>
          <div class="ssc-pct">${up ? '+' : '−'}${n}<i>%</i></div>
          <div class="ssc-who">${up ? '自己船上的貨' : '對手船上的貨'}</div>
        </div>
      </div>
      <div class="ssc-goods">${goods.map((x, i) => `<span style="--i:${i}">${x.img >= 0 ? `<img src="${GOODS_ART}/${x.img}.webp" alt="" draggable="false">` : ''}<b>${esc(x.name)}</b><em>${up ? '▲' : '▼'}</em></span>`).join('')}</div>
      <div class="ssc-foot">每艘船進下一個港口時，這幾種貨${up ? '多' : '少'}賣 ${n}%</div>
    </div>`;
  const card = ov.scene.querySelector<HTMLElement>('.cnm-card')!;
  // (a great many goods named: the card never grows past the stage)
  const room = size(ov.isTall())[1] - 40;
  if (card.offsetHeight > room) card.style.scale = String(room / card.offsetHeight);
  card.animate([{ transform: 'perspective(900px) rotateY(90deg) scale(.6)', opacity: 0 }, { transform: 'perspective(900px) rotateY(-8deg) scale(1.04)', opacity: 1, offset: 0.7 },
    { transform: 'perspective(900px) rotateY(0) scale(1)', opacity: 1 }], { duration: 520, easing: 'ease-out' });
  audio.ui('yes');
  await new Promise<void>(res => {
    const t = window.setTimeout(res, d.human ? 5000 : 2600 * Math.max(0.6, ctx.scale()));   // (the player's own: time to read the goods, whatever the game's speed; a tap ends it)
    ov.root.addEventListener('pointerup', () => { clearTimeout(t); res(); }, { once: true });
  });
  await card.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.7) translateY(40px)', opacity: 0 }], { duration: 220, fill: 'forwards' }).finished.catch(() => {});
  ov.close();
};
