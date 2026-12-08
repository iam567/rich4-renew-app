/**
 * 盛世起航: a roaming ship met at sea (core/shengshi.ts meet; docs/rules/38 §七; the user 2026-12-06: 「你先做海上遊船吧」).
 * cn-move's sea card with the ship drawn on it: its picture riding a strip of water, its name, and what the meeting
 * did (the name is the ship's or its captain's: no player's face beside it) — gold for a good ship, red for a bad one, violet for the 西洋帆船 whose captain speaks card after card.
 * A tap or a moment and it goes.
 */
import { fxScreens } from './registry';
import { fitOverlay } from './bank';
import { audio } from '../audio';
import { ASSETS } from '../assets';
import './cn-ui.css';
import './cn-move.css';
import './ss-roam.css';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ROAM_ART = `${ASSETS}/maps/remake/maker/sea-roam`;

interface RoamFx { kind: string; name: string; tone: 'good' | 'bad' | 'odd'; text: string; human: boolean }

fxScreens['ss-roam'] = async (ctx, fx) => {
  const d = fx.data as unknown as RoamFx;
  const size = (tall: boolean): [number, number] => (tall ? [500, 660] : [820, 520]);
  const ov = fitOverlay(ctx.area, 'cnm-ov', size, undefined, 0);
  ov.scene.classList.add('cn-scene', 'cnm-scene', 'cnm-sea', 'ssr-scene', d.tone);
  // (the text's first lines are what is said or seen; the lines after are what it did, each on its own chip)
  const [say, ...got] = (d.text ?? '').split('\n').filter(Boolean);
  ov.scene.innerHTML = `
    <div class="cnm-card ssr-card">
      <div class="ssr-sea"><img class="ssr-ship" src="${ROAM_ART}/${d.kind}-7.webp" alt="" draggable="false"><i></i><i></i></div>
      <div class="ssr-body">
        <div class="ssr-name"><b>${esc(d.name)}</b></div>
        <div class="ssr-say">${esc(say ?? '')}</div>
        ${got.length ? `<div class="ssr-got">${got.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      </div>
    </div>`;
  const card = ov.scene.querySelector<HTMLElement>('.cnm-card')!;
  const room = size(ov.isTall())[1] - 40;
  if (card.offsetHeight > room) card.style.scale = String(room / card.offsetHeight);
  card.animate([{ transform: 'translateY(30px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'ease-out' });
  audio.ui(d.tone === 'bad' ? 'no' : 'yes');
  await new Promise<void>(res => {
    // (the player's own: time to read, whatever the game's speed; a tap ends it. A computer's passes quickly.)
    const t = window.setTimeout(res, d.human ? 3200 + Math.min(4000, (d.text?.length ?? 0) * 70) : 1800 * Math.max(0.6, ctx.scale()));
    ov.root.addEventListener('pointerup', () => { clearTimeout(t); res(); }, { once: true });
  });
  await card.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(30px) scale(.9)', opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.catch(() => {});
  ov.close();
};
