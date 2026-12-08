/**
 * 盛世起航's four mini-games at sea (core/shengshi.ts miniGame; docs/rules/38 §八, 39 §七; the user 2026-12-06: 「你開始做
 * 小遊戲吧」), played by the human who stopped on a 小遊戲 square. One question { t: 'ss-game', p, game, index } → { score }:
 *
 * - star 牽星定位 → the 點券 (10…100): the star rides up and down its track; a tap stops it — the nearer the upper edge of
 *   the 牽星板 (the line), the better; three sightings, each quicker.
 * - helm 掌舵過礁 → the seconds held out (0…20): the ship sails on by itself, rows of reefs come down; slide (or the
 *   arrow keys) to steer between them; one touched and it is over.
 * - cannon 炮打海盜船 → the hits (0…3): the pirate ship sails to and fro; press, slide to turn the gun, let go to fire —
 *   the ball takes a moment, so aim ahead of her; three shots.
 * - flags 記旗號 → the rounds read (0…5): a string of the eight signal flags is shown, tapped back in order; 5 flags the
 *   first round, two more each; a wrong flag (or none in time) ends it.
 *
 * Everyone then sees the result card { t: 'fx', kind: 'ss-game-result' } (a computer's game is only that card); the
 * phone that has just played skips it. The stage and its parts are 清明上河's (qm-games.ts): landscape 1600 × 900, upright
 * 900 × 1600. Pictures: tools/tycoon-art/sea_games.py → maps/remake/maker/sea-games; the pirate ship is the roaming 海盜王's.
 */
import { askScreens, fxScreens } from './registry';
import { fitOverlay } from './bank';
import { audio, Sfx } from '../audio';
import { ASSETS } from '../assets';
import { cnPreload, cnSound } from '../cn-sound';
import { banner, cover, float, HUD, hudWho, intro, loop, shake, showClock, showScore, shut, stage, type Stage } from './qm-games';
import {
  CANNON_FLY, CANNON_HULL, cannonAim, cannonHit, cannonLand, cannonSail, cannonShip, cannonSpeed, flagCount, flagPace, flagString, helmGeo, helmPace, helmPrize,
  helmSpawn, helmWrecked, starAt, starGrade, starPoints, starRounds, starWorth, type HelmRock,
} from './ss-games-logic';
import { SS_CANNON, SS_FLAGS, SS_GAME_NAME, SS_HELM, SS_STAR, type SsGameKind } from '../../core/shengshi-data';
import './cn-ui.css';
import './cn-move.css';
import './qm-games.css';
import './ss-roam.css';
import './ss-games.css';

const ART = `${ASSETS}/maps/remake/maker/sea-games`;
const ROAM = `${ASSETS}/maps/remake/maker/sea-roam`;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const money = (n: number) => Math.trunc(n).toLocaleString('en-US');
const wait = (o: Stage, ms: number) => new Promise<void>(res => { const t = setTimeout(res, ms); o.onClose.push(() => { clearTimeout(t); res(); }); });

interface GameAsk { t: 'ss-game'; p: number; game: SsGameKind; index: number }
interface GameResult { game: SsGameKind; score: number; cash: number; points: number; rep: number; human: boolean; how: string; gains: string[] }

/** The player who has just played a game on this phone (their result card is skipped: the game's own banner said it). */
let played: { p: number; at: number } | null = null;

/** A pointer's place on the stage (the scene is scaled to the screen). */
function at(o: Stage, e: PointerEvent): { x: number; y: number } {
  const r = o.ov.scene.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * o.W(), y: (e.clientY - r.top) / r.height * o.H() };
}
/** The game's backdrop covering the stage: the wide picture or the upright one, by how the phone is held. */
function backdrop(o: Stage, name: string) {
  const pic = o.$('.ssg-bg');
  const set = () => { pic.style.backgroundImage = `url(${ART}/${name}-${o.tall() ? 'tall' : 'wide'}.webp)`; };
  set();
  o.flip.push(set);
  cover(o, pic, () => (o.tall() ? 1024 / 1536 : 1536 / 1024));
}
function scoreLabel(o: Stage, text: string) { o.$('.qmg-score span').textContent = text; }
/** A short tone (the flags' voices), on the game's own effects channel. */
function tone(hz: number, secs = 0.22, vol = 0.18) {
  const a = audio.ambience();
  if (!a) return;
  const osc = a.ctx.createOscillator(), g = a.ctx.createGain(), t = a.ctx.currentTime;
  osc.type = 'triangle'; osc.frequency.value = hz;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + secs);
  osc.connect(g).connect(a.out); osc.start(t); osc.stop(t + secs + 0.05);
}
/** A picture set down at (x, y) for a moment (a splash, an explosion), then gone. */
function puff(layer: HTMLElement, name: string, x: number, y: number, w: number, ms = 700) {
  const im = document.createElement('img');
  im.className = 'ssg-puff'; im.src = `${ART}/${name}.webp`; im.alt = ''; im.draggable = false;
  Object.assign(im.style, { left: `${x}px`, top: `${y}px`, width: `${w}px` });
  layer.append(im);
  im.animate([{ transform: 'translate(-50%,-90%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-100%) scale(1.1)', opacity: 1, offset: 0.3 },
    { transform: 'translate(-50%,-100%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-105%) scale(1.05)', opacity: 0 }], { duration: ms, easing: 'ease-out' }).onfinish = () => im.remove();
}

// ================================================================ 牽星定位

async function star(o: Stage, _a: GameAsk): Promise<number> {
  backdrop(o, 'star');
  scoreLabel(o, '點券');
  const layer = o.$('.ssg-layer');
  layer.innerHTML = `
    <div class="ssg-track"></div>
    <img class="ssg-board" src="${ART}/board.webp" alt="" draggable="false">
    <div class="ssg-line"><i></i></div>
    <div class="ssg-star"><i></i></div>
    <div class="ssg-pips">${Array.from({ length: SS_STAR.tries }, () => '<b></b>').join('')}</div>
    <div class="qmg-round ssg-say"></div>`;
  const track = o.$('.ssg-track'), board = o.$('.ssg-board'), line = o.$('.ssg-line'), st = o.$('.ssg-star'), say = o.$('.ssg-say');
  // the track: down the middle of the sky, above the rail
  const geo = () => { const W = o.W(), H = o.H(); return o.tall() ? { x: W / 2, top: H * 0.3, len: H * 0.42, bw: 300 } : { x: W / 2, top: H * 0.32, len: H * 0.4, bw: 230 }; };
  const rounds = starRounds(Math.random);
  const worths: number[] = [];
  const place = (k: number) => {
    const g = geo(), y = g.top + rounds[k].line * g.len;
    Object.assign(track.style, { left: `${g.x}px`, top: `${g.top}px`, height: `${g.len}px` });
    Object.assign(line.style, { top: `${y}px` });
    // (the board's upper edge is the line: the star is sighted over it)
    Object.assign(board.style, { left: `${g.x}px`, top: `${y}px`, width: `${g.bw}px` });
  };
  place(0);
  await intro(o, SS_GAME_NAME.star, ['星星沿著天幕上下移動，<b>點一下</b>讓它停住。', '停得離<b>牽星板的上緣</b>（金線）越近，分數越高。', `一共看 ${SS_STAR.tries} 次，一次比一次快。最多 <b>${SS_STAR.max} 點券</b>。`]);
  for (let k = 0; k < SS_STAR.tries && !o.closed; k++) {
    place(k);
    say.textContent = `第 ${k + 1} 次`;
    const r = rounds[k], LIMIT = 6;
    let stop = false, pos = 0;
    const tap = (e: Event) => { e.preventDefault(); stop = true; };
    await wait(o, 350);
    o.ov.scene.addEventListener('pointerdown', tap);
    await loop(o, t => {
      const g = geo();
      pos = starAt(t, r.period, r.phase);
      Object.assign(st.style, { left: `${g.x}px`, top: `${g.top + pos * g.len}px` });
      showClock(o, LIMIT - t, LIMIT);
      return !stop && t < LIMIT;
    });
    o.ov.scene.removeEventListener('pointerdown', tap);
    if (o.closed) break;
    const d = pos - r.line, w = starWorth(d), grade = starGrade(d);
    worths.push(w);
    const g = geo();
    st.classList.add('held');
    audio.ui(grade === 'far' ? 'no' : 'yes');
    if (grade === 'bull') cnSound('coins', 0.5);
    float(layer, g.x, g.top + pos * g.len - 60, { bull: '正中！', near: '很近', off: '差一點', far: '偏了' }[grade], grade === 'bull' ? 'band-red' : grade === 'far' ? 'band-miss' : '');
    o.$('.ssg-pips').children[k]?.classList.add(grade);
    showScore(o, starPoints(worths, SS_STAR.tries));
    await wait(o, 1000);
    st.classList.remove('held');
  }
  const pts = starPoints(worths, SS_STAR.tries);
  if (!o.closed) await banner(o, pts >= 60, `${pts} 點券`, pts >= 90 ? '方位分毫不差！' : pts >= 60 ? '方位定得不錯' : '勉強認出了方位');
  return pts;
}

// ================================================================ 掌舵過礁

async function helm(o: Stage, a: GameAsk): Promise<number> {
  scoreLabel(o, '獎金');
  const bg = o.$('.ssg-bg'), layer = o.$('.ssg-layer');
  bg.classList.add('ssg-water');
  bg.style.backgroundImage = `url(${ART}/water.webp)`;
  Object.assign(bg.style, { left: '0', top: '0', width: '100%', height: '100%' });
  layer.innerHTML = `<div class="ssg-rocks"></div><img class="ssg-ship" src="${ART}/junk.webp" alt="" draggable="false">`;
  const rocksEl = o.$('.ssg-rocks'), ship = o.$('.ssg-ship');
  const geo = () => helmGeo(o.W(), o.H(), o.tall());
  let g = geo(), x = g.W / 2, want = x, vx = 0, drift = 0;
  const size = () => { g = geo(); ship.style.width = `${g.sw}px`; bg.style.backgroundSize = `${g.W}px ${g.W * 3}px`; };
  size();
  o.flip.push(() => requestAnimationFrame(() => { size(); x = Math.min(g.W - 40, x); want = x; }));
  const put = () => { Object.assign(ship.style, { left: `${x}px`, top: `${g.sy}px`, transform: `translate(-50%,-50%) rotate(${(vx / g.max) * 14}deg)` }); };
  put();
  for (const n of ['rock-a', 'rock-b', 'rock-c', 'boom']) { const pre = new Image(); pre.src = `${ART}/${n}.webp`; }
  await intro(o, SS_GAME_NAME.helm, ['船自己往前開，<b>左右滑動</b>（或按方向鍵）躲開礁石。', `撐滿 <b>${SS_HELM.secs} 秒</b>就過關，撞上礁石就結束。越往後礁石越多、越快。`, `每撐 ${SS_HELM.every} 秒得 <b>${money(SS_HELM.per * a.index)} 元</b>。`]);
  // steering: a finger anywhere, the mouse wherever it is, or the arrow keys
  let key = 0;
  const move = (e: PointerEvent) => { want = at(o, e).x; };
  const down = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') key = -1; else if (e.key === 'ArrowRight') key = 1; };
  const up = (e: KeyboardEvent) => { if ((e.key === 'ArrowLeft' && key < 0) || (e.key === 'ArrowRight' && key > 0)) key = 0; };
  o.ov.scene.addEventListener('pointerdown', move);
  o.ov.scene.addEventListener('pointermove', move);
  window.addEventListener('keydown', down); window.addEventListener('keyup', up);
  o.onClose.push(() => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); });
  const rocks: (HelmRock & { el: HTMLElement })[] = [];
  let next = 0, open = Math.floor(g.lanes / 2), secs = 0, wrecked = false;   // (the first row at once: the water is never empty)
  await loop(o, (t, dt) => {
    const pace = helmPace(t);
    if (key) want = Math.max(40, Math.min(g.W - 40, x + key * g.max * 0.4));
    const step = Math.max(-g.max * dt, Math.min(g.max * dt, want - x));
    vx = step / Math.max(dt, 0.001);
    x = Math.max(g.sw * 0.4, Math.min(g.W - g.sw * 0.4, x + step));
    put();
    drift += pace.speed * g.H * dt;
    bg.style.backgroundPositionY = `${drift % (g.W * 3)}px`;
    if (t >= next && t < SS_HELM.secs - 0.8) {
      const row = helmSpawn(Math.random, t, g, open);
      open = row.open; next = t + pace.gap;
      for (const rock of row.rocks) {
        const el = document.createElement('img') as HTMLImageElement;
        el.className = 'ssg-rock'; el.alt = ''; el.draggable = false;
        el.src = `${ART}/rock-${'abc'[Math.floor(Math.random() * 3)]}.webp`;
        el.style.width = `${g.rw}px`;
        rocksEl.append(el);
        rocks.push({ ...rock, el });
      }
    }
    for (let i = rocks.length - 1; i >= 0; i--) {
      const r = rocks[i];
      r.y += pace.speed * g.H * dt;
      r.el.style.transform = `translate(${r.x}px, ${r.y}px) translate(-50%,-50%)`;
      if (r.y > g.H + g.rw) { r.el.remove(); rocks.splice(i, 1); }
    }
    if (helmWrecked(x, g, rocks)) wrecked = true;
    secs = Math.min(SS_HELM.secs, t);
    showClock(o, SS_HELM.secs - secs, SS_HELM.secs);
    const prize = helmPrize(Math.floor(secs), a.index, SS_HELM.every, SS_HELM.per);
    if (o.$('.qmg-score b').textContent !== money(prize)) { showScore(o, 0); o.$('.qmg-score b').textContent = money(prize); }
    return !wrecked && t < SS_HELM.secs;
  });
  o.ov.scene.removeEventListener('pointerdown', move);
  o.ov.scene.removeEventListener('pointermove', move);
  const score = wrecked ? Math.floor(secs) : SS_HELM.secs, prize = helmPrize(score, a.index, SS_HELM.every, SS_HELM.per);
  if (o.closed) return score;
  if (wrecked) {
    audio.sfx(Sfx.smallBlast);
    shake(o.$('.qmg-shake'), 22, 420);
    puff(layer, 'boom', x, g.sy + 40, g.sw * 2.2, 900);
    ship.animate([{ opacity: 1 }, { opacity: 0.25, transform: `translate(-50%,-40%) rotate(${vx >= 0 ? 38 : -38}deg) scale(.86)` }], { duration: 700, fill: 'forwards' });
    await wait(o, 800);
    await banner(o, false, '撞上礁石了！', prize ? `撐了 ${score} 秒　得 ${money(prize)} 元` : `只撐了 ${score} 秒　沒有獎金`);
  } else {
    cnSound('cheer', 0.6);
    await banner(o, true, '平安過礁！', `撐滿 ${SS_HELM.secs} 秒　得 ${money(prize)} 元`);
  }
  return score;
}

// ================================================================ 炮打海盜船

async function cannon(o: Stage, a: GameAsk): Promise<number> {
  backdrop(o, 'cannon');
  scoreLabel(o, '獎金');
  const layer = o.$('.ssg-layer');
  layer.innerHTML = `
    <img class="ssg-pirate" src="${ROAM}/chen-6.webp" alt="" draggable="false">
    <div class="ssg-gun"><i class="ssg-aim"></i><img src="${ART}/cannon.webp" alt="" draggable="false"></div>
    <div class="ssg-ball"></div>
    <div class="ssg-pips ssg-shots">${Array.from({ length: SS_CANNON.shots }, () => '<b></b>').join('')}</div>
    <div class="qmg-round ssg-say"></div>`;
  const pirate = o.$('.ssg-pirate') as HTMLImageElement, gun = o.$('.ssg-gun'), aim = o.$('.ssg-aim'), ball = o.$('.ssg-ball'), say = o.$('.ssg-say');
  for (const n of ['splash', 'boom']) { const pre = new Image(); pre.src = `${ART}/${n}.webp`; }
  { const pre = new Image(); pre.src = `${ROAM}/chen-1.webp`; }
  const geo = () => {
    const W = o.W(), H = o.H(), tall = o.tall();
    return { W, H, lane: H * (tall ? 0.47 : 0.52), cx: W / 2, cy: H - (tall ? 250 : 110), gw: tall ? 190 : 150, pw: cannonShip(tall), barrel: tall ? 200 : 160 };
  };
  let g = geo(), deg = 0, sx = g.W / 2, v = g.W * cannonSpeed(0, Math.random), hits = 0, shots = 0;
  const layout = () => {
    g = geo();
    Object.assign(gun.style, { left: `${g.cx}px`, top: `${g.cy}px`, width: `${g.gw}px` });
    aim.style.height = `${(g.cy - g.lane) * 0.42}px`;
    pirate.style.width = `${g.pw}px`;
  };
  layout();
  o.flip.push(() => requestAnimationFrame(layout));
  const turn = () => { gun.style.transform = `translate(-50%,-78%) rotate(${deg}deg)`; };
  const sail = () => { Object.assign(pirate.style, { left: `${sx}px`, top: `${g.lane}px` }); const src = `${ROAM}/chen-${v < 0 ? 6 : 1}.webp`; if (!pirate.src.endsWith(src.split('/').pop()!)) pirate.src = src; };
  turn(); sail();
  await intro(o, SS_GAME_NAME.cannon, ['海盜船在海上來回跑。<b>按住左右滑動</b>轉炮口，<b>鬆手開炮</b>。', '炮彈要飛一會兒，記得<b>往船頭前面</b>打。海盜船一發比一發跑得快。', `一共 ${SS_CANNON.shots} 發，每中一發 <b>${money(SS_CANNON.per * a.index)} 元</b>；三發全中，聲望 +${SS_CANNON.rep}。`]);
  // (the gun turns far enough to reach the ship wherever she is on a wide screen)
  const TURN = 60;
  let pressed = false, fire = false, flying = false, sunk = false, change = 1.2, shotT = 0;
  const point = (e: PointerEvent) => { const q = at(o, e); deg = cannonAim(g.cx, g.cy, g.lane, q.y < g.cy - 40 ? g.cx + (q.x - g.cx) * (g.cy - g.lane) / Math.max(60, g.cy - q.y) : q.x, TURN); turn(); };
  const pd = (e: PointerEvent) => { if (flying || sunk) return; pressed = true; point(e); };
  const pm = (e: PointerEvent) => { if (flying || sunk) return; if (pressed || e.pointerType === 'mouse') point(e); };
  const pu = () => { if (pressed && !flying) fire = true; pressed = false; };
  const kd = (e: KeyboardEvent) => {
    if (flying || sunk) return;
    if (e.key === 'ArrowLeft') { deg = Math.max(-TURN, deg - 2.5); turn(); } else if (e.key === 'ArrowRight') { deg = Math.min(TURN, deg + 2.5); turn(); } else if (e.key === ' ' || e.key === 'Enter') fire = true;
  };
  o.ov.scene.addEventListener('pointerdown', pd); o.ov.scene.addEventListener('pointermove', pm); o.ov.scene.addEventListener('pointerup', pu);
  window.addEventListener('keydown', kd);
  o.onClose.push(() => window.removeEventListener('keydown', kd));
  const LIMIT = 8, FLY = CANNON_FLY;
  let shot: { t0: number; x0: number; y0: number; land: number } | null = null;
  say.textContent = `第 1 發`;
  await loop(o, (t, dt) => {
    // the pirate ship: to and fro, quicker for every shot, her speed changing now and then (never while a ball is in the air: a fair lead)
    if (!sunk) {
      if (t >= change && !shot) { change = t + 1 + Math.random() * 1.4; v = (Math.random() < 0.3 ? -Math.sign(v) : Math.sign(v)) * g.W * cannonSpeed(shots, Math.random); }
      const half = g.pw * 0.5;
      ({ x: sx, v } = cannonSail(sx, v, dt, half + 10, g.W - half - 10));
      sail();
    }
    if (shot) {
      const k = (t - shot.t0) / FLY;
      if (k < 1) {
        const bx = shot.x0 + (shot.land - shot.x0) * k, by = shot.y0 + (g.lane - shot.y0) * k - Math.sin(k * Math.PI) * g.H * 0.12;
        Object.assign(ball.style, { left: `${bx}px`, top: `${by}px`, transform: `translate(-50%,-50%) scale(${1 - 0.6 * k})`, opacity: '1' });
      } else {
        ball.style.opacity = '0';
        const hit = cannonHit(shot.land, sx, g.pw * CANNON_HULL);
        if (hit) {
          hits++;
          audio.sfx(Sfx.smallBlast);
          puff(layer, 'boom', shot.land, g.lane, g.pw * 0.8, 800);
          shake(pirate, 12, 300);
          float(layer, shot.land, g.lane - g.pw * 0.5, `+${money(SS_CANNON.per * a.index)}`);
          showScore(o, 0); o.$('.qmg-score b').textContent = money(hits * SS_CANNON.per * a.index);
        } else {
          cnSound('land', 0.5);
          puff(layer, 'splash', shot.land, g.lane + 20, g.pw * 0.45, 700);
          float(layer, shot.land, g.lane - 80, '沒打中', 'band-miss');
        }
        o.$('.ssg-shots').children[shots - 1]?.classList.add(hit ? 'bull' : 'far');
        shot = null; flying = false; shotT = t;
        if (shots >= SS_CANNON.shots) {
          if (hits >= SS_CANNON.shots) { sunk = true; pirate.animate([{ transform: 'translate(-50%,-86%)', opacity: 1 }, { transform: 'translate(-50%,-40%) rotate(24deg)', opacity: 0 }], { duration: 1100, fill: 'forwards' }); }
          return false;
        }
        say.textContent = `第 ${shots + 1} 發`;
        // (she makes off quicker after every shot)
        v = Math.sign(v) * g.W * cannonSpeed(shots, Math.random); change = t + 1 + Math.random() * 1.4;
      }
    } else {
      showClock(o, LIMIT - (t - shotT), LIMIT);
      if (fire || t - shotT >= LIMIT) {
        fire = false; pressed = false; flying = true; shots++;
        const rad = deg * Math.PI / 180;
        shot = { t0: t, x0: g.cx + Math.sin(rad) * g.barrel, y0: g.cy - Math.cos(rad) * g.barrel, land: cannonLand(g.cx, g.cy, g.lane, deg) };
        audio.sfx(Sfx.missile);
        gun.animate([{ transform: `translate(-50%,-78%) rotate(${deg}deg) translateY(18px)` }, { transform: `translate(-50%,-78%) rotate(${deg}deg)` }], { duration: 260, easing: 'ease-out' });
      }
    }
    return true;
  });
  o.ov.scene.removeEventListener('pointerdown', pd); o.ov.scene.removeEventListener('pointermove', pm); o.ov.scene.removeEventListener('pointerup', pu);
  if (o.closed) return hits;
  await wait(o, sunk ? 1100 : 500);
  const prize = hits * SS_CANNON.per * a.index;
  await banner(o, hits > 0, hits >= SS_CANNON.shots ? '擊沉海盜船！' : hits ? `打中 ${hits} 發` : '全都落空了', hits >= SS_CANNON.shots ? `得 ${money(prize)} 元　聲望 +${SS_CANNON.rep}` : hits ? `得 ${money(prize)} 元` : '海盜船跑掉了');
  return hits;
}

// ================================================================ 記旗號

const FLAGS = ['red', 'yellow', 'blue', 'green', 'purple', 'white', 'black', 'orange'] as const;
const FLAG_HZ = [392, 440, 494, 523, 587, 659, 698, 784];

async function flags(o: Stage, _a: GameAsk): Promise<number> {
  backdrop(o, 'flags');
  scoreLabel(o, '點券');
  const layer = o.$('.ssg-layer');
  layer.innerHTML = `
    <div class="ssg-flags">${FLAGS.map((c, i) => `<button class="ssg-flag" data-i="${i}"><img src="${ART}/flag-${c}.webp" alt="" draggable="false"></button>`).join('')}</div>
    <div class="qmg-round ssg-say"></div>`;
  const say = o.$('.ssg-say'), btn = [...layer.querySelectorAll<HTMLElement>('.ssg-flag')];
  const all = flagString(Math.random, SS_FLAGS.rounds, SS_FLAGS.first, SS_FLAGS.kinds, SS_FLAGS.step);
  const light = async (i: number, ms: number, cls = 'lit') => { btn[i].classList.add(cls); tone(FLAG_HZ[i], Math.max(0.15, ms / 1000)); await wait(o, ms); btn[i].classList.remove(cls); };
  await intro(o, SS_GAME_NAME.flags, ['旗艦打出一串旗號，<b>看清楚順序</b>。', '輪到你時，<b>照同樣的順序</b>把旗子點一遍。', `第一輪 ${SS_FLAGS.first} 面旗，每輪多 ${SS_FLAGS.step} 面，共 ${SS_FLAGS.rounds} 輪，點錯就結束。記對一輪 <b>${SS_FLAGS.per} 點券</b>，最多 ${SS_FLAGS.rounds * SS_FLAGS.per}。`]);
  let done = 0;
  const LIMIT = 5;
  for (let round = 1; round <= SS_FLAGS.rounds && !o.closed; round++) {
    const want = all.slice(0, flagCount(round, SS_FLAGS.first, SS_FLAGS.step)), pace = flagPace(round, SS_FLAGS.rounds);
    say.textContent = `第 ${round} 輪　看旗號（${want.length} 面）`;
    layer.classList.remove('yours');
    showClock(o, LIMIT, LIMIT);
    await wait(o, 600);
    for (const f of want) { if (o.closed) break; await light(f, pace.on * 1000); await wait(o, pace.off * 1000); }
    if (o.closed) break;
    say.textContent = `第 ${round} 輪　輪到你了　0/${want.length}`;
    layer.classList.add('yours');
    // the taps, each within LIMIT seconds
    let k = 0, wrong = -1, lastT = -1;
    const tap = (e: Event) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.ssg-flag');
      if (!el || k >= want.length || wrong >= 0) return;
      const i = Number(el.dataset.i);
      lastT = -1;
      if (i === want[k]) { k++; say.textContent = `第 ${round} 輪　輪到你了　${k}/${want.length}`; void light(i, 180); } else wrong = i;
    };
    layer.addEventListener('pointerdown', tap);
    let out = false;
    await loop(o, t => {
      if (lastT < 0) lastT = t;
      showClock(o, LIMIT - (t - lastT), LIMIT);
      if (t - lastT >= LIMIT) out = true;
      return k < want.length && wrong < 0 && !out;
    });
    layer.removeEventListener('pointerdown', tap);
    layer.classList.remove('yours');
    if (o.closed) break;
    if (wrong >= 0 || out) {
      audio.ui('no');
      if (wrong >= 0) { btn[wrong].classList.add('wrong'); shake(btn[wrong], 10, 300); }
      say.textContent = out ? '太慢了…' : '點錯了…';
      await wait(o, 350);
      // (the flag it should have been)
      for (let n = 0; n < 2 && !o.closed; n++) { await light(want[k], 260, 'right'); await wait(o, 120); }
      break;
    }
    done = round;
    showScore(o, done * SS_FLAGS.per);
    audio.ui('yes');
    say.textContent = '記對了！';
    await wait(o, 650);
  }
  if (!o.closed) await banner(o, done >= 2, done >= SS_FLAGS.rounds ? '旗號全對！' : done ? `記對 ${done} 輪` : '一輪也沒記住', done ? `得 ${done * SS_FLAGS.per} 點券` : '沒有點券');
  return done;
}

// ================================================================ the question and the result card

const GAMES: Record<SsGameKind, (o: Stage, a: GameAsk) => Promise<number>> = { star, helm, cannon, flags };
const SUB: Record<SsGameKind, string> = { star: '點一下，讓星星停在金線上', helm: '左右滑動，躲開礁石', cannon: '按住滑動瞄準，鬆手開炮', flags: '記住旗號的順序，照著點一遍' };

askScreens['ss-game'] = async (ctx, ask) => {
  const a = ask as unknown as GameAsk, kind: SsGameKind = GAMES[a.game] ? a.game : 'star';
  cnPreload('cheer', 'boo', 'coins', 'land');
  const o = stage(ctx, `ssg-g-${kind}`, `
    <div class="qmg-shake"><div class="qmg-pic ssg-bg"></div><div class="ssg-layer"></div></div>
    ${HUD(SS_GAME_NAME[kind], SUB[kind])}`);
  o.ov.scene.classList.add('ssg-scene');
  hudWho(o, a.p);
  let score = 0;
  try { score = await GAMES[kind](o, { ...a, index: Math.max(1, Number(a.index) || 1) }); } catch (err) { console.error('ss-game', err); }
  played = { p: a.p, at: Date.now() };
  shut();
  return { score };
};

fxScreens['ss-game-result'] = async (ctx, fx) => {
  const d = (fx.data ?? {}) as unknown as GameResult, p = fx.p ?? 0;
  // this phone's player has just seen it on the game's own screen
  if (played && played.p === p && Date.now() - played.at < 20000) { played = null; return; }
  const size = (tall: boolean): [number, number] => (tall ? [500, 660] : [820, 520]);
  const ov = fitOverlay(ctx.area, 'cnm-ov', size, undefined, 0);
  const good = d.gains?.length > 0 && !(d.game === 'star' && d.points <= SS_STAR.min);
  ov.scene.classList.add('cn-scene', 'cnm-scene', 'cnm-sea', 'ssr-scene', good ? 'good' : 'odd');
  const pic = d.game === 'helm' ? 'water' : `${d.game}-wide`;
  ov.scene.innerHTML = `
    <div class="cnm-card ssr-card">
      <div class="ssr-sea ssg-thumb" style="background-image:url(${ART}/${pic}.webp)">${d.game === 'helm' ? `<img class="ssr-ship" src="${ART}/junk.webp" alt="" draggable="false">` : d.game === 'cannon' ? `<img class="ssr-ship" src="${ROAM}/chen-6.webp" alt="" draggable="false">` : d.game === 'flags' ? `<img class="ssr-ship" src="${ART}/flag-red.webp" alt="" draggable="false">` : `<img class="ssr-ship" src="${ART}/board.webp" alt="" draggable="false">`}</div>
      <div class="ssr-body">
        <div class="ssr-name"><b>${esc(SS_GAME_NAME[d.game] ?? '小遊戲')}</b></div>
        <div class="ssr-say">${esc(d.how ?? '')}</div>
        <div class="ssr-got">${(d.gains?.length ? d.gains : ['什麼也沒得到']).map(x => `<span>${esc(x)}</span>`).join('')}</div>
      </div>
    </div>`;
  const card = ov.scene.querySelector<HTMLElement>('.cnm-card')!;
  card.animate([{ transform: 'translateY(30px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'ease-out' });
  audio.ui(good ? 'yes' : 'no');
  await new Promise<void>(res => {
    const t = window.setTimeout(res, d.human ? 3200 : Math.max(1700, 2400 * ctx.scale()));
    ov.root.addEventListener('pointerup', () => { clearTimeout(t); res(); }, { once: true });
  });
  await card.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(30px) scale(.9)', opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.catch(() => {});
  ov.close();
};
