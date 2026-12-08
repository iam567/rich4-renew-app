// Copies only the art and data the game loads into a build (default dist/assets), following the manifests,
// so an app bundle carries ~700 MB instead of every extracted file. Run after `RICH4_NO_ASSETS=1 vite build`.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'public/assets');
const out = resolve(process.argv[2] ?? join(root, 'dist/assets'));
let count = 0, bytes = 0;

function copy(rel) {
  const from = join(src, rel), to = join(out, rel);
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  count++; bytes += readFileSync(from).length;
}
const json = rel => JSON.parse(readFileSync(join(src, rel), 'utf8'));

// Pictures re-encoded for the app (RICH4_WEBP=1): the big redrawn ones at RICH4_SHRINK of their size (default 0.75,
// still 3 pixels per original pixel) and WebP quality RICH4_QUALITY (default 80: the user 2026-12-08, 「安裝包壓到
// 1.5gb左右」 — with 盛世起航's art the app had grown to 1.8 GB at 90, the user's 2026-11-02 「75%尺寸 90品質」; 80 measured
// about 1.5 GB; GitHub takes 2 GB a file). The game draws them by their recorded sizes, so a
// smaller file only means fewer pixels. Jobs run together at the end, one cwebp per core.
const webp = !!process.env.RICH4_WEBP;
const SHRINK = webp ? Number(process.env.RICH4_SHRINK ?? 0.75) : 1;
const QUALITY = String(process.env.RICH4_QUALITY ?? 80);
const ALPHA_Q = String(process.env.RICH4_ALPHA_Q ?? 100); // the transparency's own quality (100: kept exactly)
/** { rel: source, to: output path (relative), w, h: the output size (0: as the source) } */
const encode = [];
/** A file's own size from its header (PNG, WebP), or null. */
function fileSize(rel) {
  try {
    const b = readFileSync(join(src, rel)).subarray(0, 32), u24 = i => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
    if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X') return { w: u24(24) + 1, h: u24(27) + 1 };
    if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
  } catch { /* none */ }
  return null;
}
/** A picture with no recorded size (event pictures, film shots), shrunk by its own size. */
function shrinkOwn(rel) { const z = fileSize(rel); if (z) shrink(rel, z.w, z.h); else copy(rel); }

/** A picture to encode smaller (w × h: its full size), or copied as it is when not shrinking. */
function shrink(rel, w, h) {
  if (SHRINK >= 1 || !w || !h) { copy(rel); return; }
  encode.push({ rel, to: rel.replace(/\.png$/, '.webp'), w: Math.max(1, Math.round(w * SHRINK)), h: Math.max(1, Math.round(h * SHRINK)) });
}

for (const dir of ['maps', 'orig', 'hd', 'audio', 'ground']) rmSync(join(out, dir), { recursive: true, force: true });

// Maps: list, thumbnails, board records and ground textures.
copy('maps/maps.json');
for (const m of json('maps/maps.json').maps) {
  copy(`maps/${m.thumbnail}`);
  copy(`maps/map-${m.id}.json`);
  copy(`maps/map-${m.id}.png`);
}

const walkTree = (dir, f) => { for (const e of readdirSync(join(src, dir), { withFileTypes: true })) e.isDirectory() || (e.isSymbolicLink() && statSync(join(src, dir, e.name)).isDirectory()) ? walkTree(`${dir}/${e.name}`, f) : f(`${dir}/${e.name}`); };
// The remake's own maps (editor/build_tokyo.py): records, ground, thumbnail and the sprites they bring along.
// RICH4_SKIP_MAPS=109,…: maps left out of this build altogether (not listed, no files) — a map still being made stays
// out of an in-game update (重慶 at 1.1.1, the user 2026-11-10: 「其他的慢慢弄吧，弄到1.2再發布」).
const skipMaps = new Set((process.env.RICH4_SKIP_MAPS ?? '').split(',').filter(Boolean).map(Number));
// Maps held for a later version, left out until package.json reaches it (the user 2026-11-19: 「重慶地圖作為1.4版再發布」;
// 2026-12-06, seeing it in the 1.4.0 test build: 重慶「放到後面再做」, 1.4 brings 盛世起航 alone — held until he says).
const HELD = { 109: '99.0.0' };
const verNum = v => v.split('.').map(Number).reduce((a, n) => a * 1000 + (n || 0), 0);
const appVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
for (const [id, from] of Object.entries(HELD)) if (verNum(appVersion) < verNum(from)) skipMaps.add(Number(id));
if (existsSync(join(src, 'maps/remake/index.json'))) {
  const index = json('maps/remake/index.json');
  if (skipMaps.size) {
    index.maps = index.maps.filter(m => !skipMaps.has(m.id));
    mkdirSync(join(out, 'maps/remake'), { recursive: true });
    writeFileSync(join(out, 'maps/remake/index.json'), JSON.stringify(index));
    console.log('left out of this build: maps', [...skipMaps].join(', '));
  } else copy('maps/remake/index.json');
  for (const m of index.maps) {
    for (const f of [m.data, m.image, m.thumbnail]) copy(`maps/${f}`);
    for (const s of Object.values(json(`maps/${m.data}`).sprites ?? {})) for (const f of s.frames) shrink(`maps/${s.dir}/${f.file}`, f.width, f.height);
  }
  // 大富豪模式 (docs/rules/17): the travel pads and the airport / station buildings (read at run time from frames.json).
  for (const res of ['9017', '9018', '1501', '1502', '1503']) {
    const fj = `maps/remake/sprites/${res}/frames.json`;
    if (!existsSync(join(src, fj))) continue;
    copy(fj);
    for (const f of json(fj)) shrink(`maps/remake/sprites/${res}/${f.file}`, f.width, f.height);
  }
  // The 原版地圖's postcards (tools/tycoon-art/map_thumbs.py build-orig) and their list.
  if (existsSync(join(src, 'maps/remake/orig-postcards.json'))) {
    copy('maps/remake/orig-postcards.json');
    for (const id of json('maps/remake/orig-postcards.json').ids) copy(`maps/remake/orig-${id}-postcard.webp`);
  }
  // 派對模式's bar icons and the characters' reaction stickers (party-chat.ts, tools/tycoon-art/party_icons.py).
  if (existsSync(join(src, 'maps/remake/party'))) for (const f of readdirSync(join(src, 'maps/remake/party'))) if (f.endsWith('.webp')) copy(`maps/remake/party/${f}`);
  // The speech cloud's redrawn expression faces (ui/faces.ts, tools/tycoon-art/face_art.py): faces/<character>-<expr>.webp.
  if (existsSync(join(src, 'maps/remake/faces'))) for (const f of readdirSync(join(src, 'maps/remake/faces'))) if (/^\d+-\d\.webp$/.test(f)) copy(`maps/remake/faces/${f}`);
  // 即時制's stopwatch (ui/rt-clock.ts, tools/tycoon-art/rt_clock.py).
  if (existsSync(join(src, 'maps/remake/rt'))) for (const f of readdirSync(join(src, 'maps/remake/rt'))) if (f.endsWith('.webp')) copy(`maps/remake/rt/${f}`);
  // 挑戰模式's picture cards and star sticker (ui/collection.ts, tools/tycoon-art/challenge_cards.py).
  if (existsSync(join(src, 'maps/remake/challenge'))) for (const f of readdirSync(join(src, 'maps/remake/challenge'))) if (f.endsWith('.webp')) copy(`maps/remake/challenge/${f}`);
  // 排行榜's button and its four boards' icons (ui/ranks.ts, tools/tycoon-art/rank_icon.py).
  if (existsSync(join(src, 'maps/remake/ranks'))) for (const f of readdirSync(join(src, 'maps/remake/ranks'))) if (f.endsWith('.webp')) copy(`maps/remake/ranks/${f}`);
  // 回到桌面's button on the PC / Mac title (ui/main.ts, tools/tycoon-art/quit_icon.py).
  if (existsSync(join(src, 'maps/remake/quit'))) for (const f of readdirSync(join(src, 'maps/remake/quit'))) if (f.endsWith('.webp')) copy(`maps/remake/quit/${f}`);
  // 獎勵卡 (core/rewards.ts): the ten cards' pictures and the three backs by grade (RWBN / RWBR / RWBSR, the user's
  // picks); the other takes (RW01a, RW01b, RWBN1 …) stay out.
  if (existsSync(join(src, 'maps/remake/rewards'))) for (const f of readdirSync(join(src, 'maps/remake/rewards'))) if (/^RW(\d\d|B(N|R|SR))\.webp$/.test(f)) copy(`maps/remake/rewards/${f}`);
  // The 旅館's redrawn levels 4 and 5 (ui/hotels.ts: map/0091, 0092 on the first stage's maps), and the APARTMENT
  // HOTEL 11 towers (ui/ah11.ts: map/2611..2615 on 日本 and the five cities).
  for (const res of ['2604', '2605', '2624', '2625', '2611', '2612', '2613', '2614', '2615']) {   // 2624, 2625: their night look (重慶)
    const fj = `maps/remake/sprites/${res}/frames.json`;
    if (!existsSync(join(src, fj))) continue;
    copy(fj);
    for (const f of json(fj)) shrink(`maps/remake/sprites/${res}/${f.file}`, f.width, f.height);
  }
  // The five cities' own lot buildings (ui/city-lots.ts: map/2701..2724 東京, 2801.. 大阪, 2901.. 札幌, 3001.. 九州, 3101.. 沖繩).
  for (const base of [2700, 2800, 2900, 3000, 3100]) for (let n = 1; n <= 24; n++) {
    const fj = `maps/remake/sprites/${base + n}/frames.json`;
    if (!existsSync(join(src, fj))) continue;
    copy(fj);
    for (const f of json(fj)) shrink(`maps/remake/sprites/${base + n}/${f.file}`, f.width, f.height);
  }
  // 歌舞伎町's street life (docs/rules/21 §8.3): vehicles, the train, the street characters (map/1901..1911, registered at run time).
  for (let res = 1901; res <= 1911; res++) {
    const fj = `maps/remake/sprites/${res}/frames.json`;
    if (!existsSync(join(src, fj))) continue;
    copy(fj);
    for (const f of json(fj)) shrink(`maps/remake/sprites/${res}/${f.file}`, f.width, f.height);
  }
  // The tycoon cards' art (Data#601..606), the lab tools' icons (Data#614..616) and the 在路上 animation layers.
  const cards = [601, 602, 603, 604, 605, 606, 609].map(n => `cards/0${n}.webp`), tools = [614, 615, 616].map(n => `tools/0${n}.webp`);
  const shots = [1, 2, 3, 4].map(n => `icbm/shot-${n}.webp`); // 洲際飛彈's flight (ui/icbm-flight.ts)
  shots.push('title/party.webp', 'title/party-hover.webp'); // 派對模式's title button (ui/main.ts)
  shots.push('title/maker.webp', 'title/maker-hover.webp'); // 自建地圖's title button (ui/main.ts)
  for (const f of [...cards, ...tools, ...shots, 'onway/layers.json', 'onway/plane.webp', 'onway/train.webp', 'onway/sky.webp', 'onway/land.webp']) {
    if (existsSync(join(src, `maps/remake/${f}`))) copy(`maps/remake/${f}`);
  }
  // 自建地圖 (ui/maker): the editor's grounds, road strips and trees (tools/tycoon-art/maker_terrain.py).
  if (existsSync(join(src, 'maps/remake/maker'))) for (const f of readdirSync(join(src, 'maps/remake/maker'))) if (/\.(webp|json)$/.test(f)) copy(`maps/remake/maker/${f}`);
  // The tools' and high-end cards' films (ui/tool-cinema.ts, tools/tycoon-art/cinema_art.py): cinema/<key>/shot-N.webp.
  // (Missing from v0.7.0's app bundles: the films played black with broken pictures on the phone.)
  if (existsSync(join(src, 'maps/remake/cinema'))) for (const d of readdirSync(join(src, 'maps/remake/cinema'))) {
    if (!statSync(join(src, `maps/remake/cinema/${d}`)).isDirectory()) continue;
    for (const f of readdirSync(join(src, `maps/remake/cinema/${d}`))) if (f.endsWith('.webp')) shrinkOwn(`maps/remake/cinema/${d}/${f}`);
  }
  // 大富翁城 (docs/rules/19): the five halls' sprites (map/1601..1645, read at run time) and the casino screens' art.
  for (let t = 0; t < 5; t++) for (let k = 1; k <= 5; k++) {
    const fj = `maps/remake/sprites/${1600 + t * 10 + k}/frames.json`;
    if (!existsSync(join(src, fj))) continue;
    copy(fj);
    for (const f of json(fj)) copy(`maps/remake/sprites/${1600 + t * 10 + k}/${f.file}`);
  }
  if (existsSync(join(src, 'maps/remake/casino'))) {
    for (const f of readdirSync(join(src, 'maps/remake/casino'))) if (f.endsWith('.webp')) copy(`maps/remake/casino/${f}`);
    // The tables' cartoon props (tools/tycoon-art/props.py): wheel layers, chips, cards, dice, felts.
    if (existsSync(join(src, 'maps/remake/casino/props'))) for (const f of readdirSync(join(src, 'maps/remake/casino/props'))) if (f.endsWith('.webp')) copy(`maps/remake/casino/props/${f}`);
    // 大富翁城 重做 (1.4): the card decks of each table (casino/deck/<deck>/, with their glyphs) and the new halls'
    // screens (casino/lux/) — the 1.4.0 test build of 2026-12-06 went out without them.
    for (const dir of ['maps/remake/casino/deck', 'maps/remake/casino/lux']) if (existsSync(join(src, dir))) walkTree(dir, p => { if (p.endsWith('.webp')) copy(p); });
  }
  // 歌舞伎町 (docs/rules/21): the shop picker's plates, the 柏青哥 / 拉霸 machines' art and the exclusive tools' icons
  // (Data#617, 618) and cards (Data#607, 608); its shops, houses, NPCs, walkers and pads come with its map file's sprites above.
  for (const dir of ['maps/remake/kabukicho', 'maps/remake/kabukicho/machines']) {
    if (existsSync(join(src, dir))) for (const f of readdirSync(join(src, dir))) if (f.endsWith('.webp')) copy(`${dir}/${f}`);
  }
  // 激情歲月 (docs/rules/24): the facility plates, the UI skin, the intro's backgrounds and the icons (maps/remake/jiqing/);
  // its houses, facilities, walkers, street life and pads come with its map file's sprites, its cards' pictures with events/.
  if (existsSync(join(src, 'maps/remake/jiqing'))) for (const f of readdirSync(join(src, 'maps/remake/jiqing'))) if (f.endsWith('.webp')) copy(`maps/remake/jiqing/${f}`);
  // …and its place screens' backgrounds and hostesses (tools/tycoon-art/jq_places.py): places.json + places/NNNN/frame-XXX.webp.
  if (existsSync(join(src, 'maps/remake/jiqing/places/places.json'))) {
    copy('maps/remake/jiqing/places/places.json');
    for (const d of readdirSync(join(src, 'maps/remake/jiqing/places'))) {
      if (!/^\d{4}$/.test(d)) continue;
      for (const f of readdirSync(join(src, `maps/remake/jiqing/places/${d}`))) if (f.endsWith('.webp')) copy(`maps/remake/jiqing/places/${d}/${f}`);
    }
  }
  // …and its own music (ui/jq-music.ts, docs/rules/24 §16): the five loudspeaker tracks and the fanfare.
  if (existsSync(join(src, 'maps/remake/jiqing/music'))) for (const f of readdirSync(join(src, 'maps/remake/jiqing/music'))) if (f.endsWith('.m4a')) copy(`maps/remake/jiqing/music/${f}`);
  // 重慶 (docs/rules/33): its plates (the ground, by level) and the 麻將館's tiles (maps/remake/chongqing/, mahjong/).
  if (!skipMaps.has(109)) for (const dir of ['maps/remake/chongqing', 'maps/remake/mahjong']) if (existsSync(join(src, dir))) for (const f of readdirSync(join(src, dir))) if (f.endsWith('.webp')) copy(`${dir}/${f}`);
  for (const n of [617, 618]) if (existsSync(join(src, `maps/remake/tools/0${n}.webp`))) copy(`maps/remake/tools/0${n}.webp`);
  for (const n of [607, 608]) if (existsSync(join(src, `maps/remake/cards/0${n}.webp`))) copy(`maps/remake/cards/0${n}.webp`);
  // The results screen's statistics icons (docs/rules/20 §4, tools/tycoon-art/stats_icons.py): maps/remake/stats/<name>.webp.
  if (existsSync(join(src, 'maps/remake/stats'))) {
    for (const f of readdirSync(join(src, 'maps/remake/stats'))) if (f.endsWith('.webp')) copy(`maps/remake/stats/${f}`);
  }
  // 大富豪模式 local news / fate pictures (docs/rules/18): maps/remake/events/<id>.webp.
  if (existsSync(join(src, 'maps/remake/events'))) {
    for (const f of readdirSync(join(src, 'maps/remake/events'))) if (f.endsWith('.webp')) shrinkOwn(`maps/remake/events/${f}`);
  }
  // 長安 (the official map in the editor's format, editor/maker_changan.py; 1.3, the user 2026-11-19 「作為1.3版本」): its
  // pads (maps/remake/maker/pads/<set>/) and its screens' art (maps/remake/changan/: 博戲坊's dice, the Tang place
  // screens); its sprites come with its map file (remake/changan.json, above).
  const walkAll = (dir, f) => { for (const e of readdirSync(join(src, dir), { withFileTypes: true })) e.isDirectory() ? walkAll(`${dir}/${e.name}`, f) : f(`${dir}/${e.name}`); };
  // 盛世起航 (map 112 with its sea chart 113, docs/rules/38; 1.4): the opening and the 朝天宮 (maps/remake/nanjing/), and
  // the sea's screens, ships, wandering ships, hosts, goods, finds and mini-games (maps/remake/maker/sea-*, goods,
  // discoveries) — the 1.4.0 test build of 2026-12-06 went out without them (「圖片怎麼都加載不出來」).
  if (index.maps.some(m => m.id === 112 || m.id === 113)) {
    for (const dir of ['maps/remake/nanjing', ...['sea-bg', 'sea-games', 'sea-hosts', 'sea-intro', 'sea-roam', 'sea-ships', 'sea-ui', 'goods', 'discoveries'].map(d => `maps/remake/maker/${d}`)])
      if (existsSync(join(src, dir))) walkAll(dir, p => { if (/\.(webp|json|m4a)$/.test(p) && !/-b\.m4a$/.test(p)) copy(p); }); // (the music's second takes are not played: ui/jq-music.ts)
  }
  if (existsSync(join(src, 'maps/remake/maker/pads'))) walkAll('maps/remake/maker/pads', p => { if (p.endsWith('.webp')) copy(p); });
  if (existsSync(join(src, 'maps/remake/changan'))) walkAll('maps/remake/changan', p => { if (/\.(webp|json|m4a)$/.test(p)) copy(p); });
  // 清明上河 (map 111, docs/rules/35): its screens' art (maps/remake/qingming/: the dock, the painted buttons and scrolls,
  // the 108 梁山令 cards in both scripts and their thumbnails, the Song 貢院 banks and examiner).
  if (!skipMaps.has(111) && existsSync(join(src, 'maps/remake/qingming'))) walkAll('maps/remake/qingming', p => { if (/\.(webp|json|m4a)$/.test(p)) copy(p); });
  // 自建地圖's pieces (ui/maker): the sprites this build carries, every facing — the editor offers only these, so it
  // adds nothing to the app (the dev tree lists them all: tools/tycoon-art/maker_terrain.py pieces).
  // The editor's whole piece library (the user 2026-11-12: 植物 stayed at 載入中 on the phone — only the maps' own
  // sprites were in the app): every facing, at half the art's size (twice what a piece is drawn at), those the maps
  // brought along as they are.
  // The world's new pieces (groups 43–54, tools/tycoon-art/world_pieces.py, 88 MB of art) stay out of the app until
  // the user ships them (the user 2026-11-17: 新素材不要打進 1.2.5，太大了) — RICH4_WORLD_PIECES=1 takes them in.
  const heldGroup = (id) => !process.env.RICH4_WORLD_PIECES && Math.floor(id / 100) >= 43 && Math.floor(id / 100) <= 54;
  if (existsSync(join(src, 'maps/remake/maker/pieces.json'))) {
    for (const id of json('maps/remake/maker/pieces.json')) {
      const fj = `maps/remake/sprites/${id}/frames.json`;
      if (heldGroup(id) || !existsSync(join(src, fj)) || existsSync(join(out, fj))) continue;
      copy(fj);
      const j = json(fj), frames = Array.isArray(j) ? j : j.frames;
      for (const f of frames) shrink(`maps/remake/sprites/${id}/${f.file}`, f.width * (0.5 / Math.min(1, SHRINK)), f.height * (0.5 / Math.min(1, SHRINK)));
    }
  }
  const sprDir = join(out, 'maps/remake/sprites');
  if (existsSync(sprDir)) {
    mkdirSync(join(out, 'maps/remake/maker'), { recursive: true });
    const ids = readdirSync(sprDir).filter(d => existsSync(join(sprDir, d, 'frames.json'))).map(Number).filter(n => n > 0 && n < 9000).sort((a, b) => a - b);
    writeFileSync(join(out, 'maps/remake/maker/pieces.json'), JSON.stringify(ids));
  }
}

// The old workshop maps (editor/export_custom.py, maps/custom/) are no longer offered (the 自製地圖 are the remake's
// six maps above), so the app does not carry them (2026-10-17).

// Clips the game no longer plays: Data#523, the level-5 fireworks, is drawn in code (src/ui/fireworks.ts).
const UNUSED_DATA = new Set([523]);

// Original sprites of the archives the game draws from. In the app (RICH4_WEBP=1) as lossless WebP (the same pixels,
// half the bytes): the manifest names the .webp files and says `ext: 'webp'` for the frames the game names itself
// (ui/assets.ts origExt).
copy('orig/outline-colors.json');
const origManifest = json('orig/manifest.json'), orig = origManifest.archives;
const origPic = rel => {
  if (!webp || !rel.endsWith('.png')) { copy(rel); return rel; }
  encode.push({ rel, to: rel.replace(/\.png$/, '.webp'), w: 0, h: 0, lossless: true });
  return rel.replace(/\.png$/, '.webp');
};
const webpName = f => (webp ? f.replace(/\.png$/, '.webp') : f);
for (const archive of ['Data.mkf', 'map.mkf', 'Panel.mkf']) {
  const dir = archive.replace('.mkf', '');
  for (const e of orig[archive] ?? []) {
    if (archive === 'Data.mkf' && UNUSED_DATA.has(e.id)) continue;
    for (const f of e.frames ?? []) if (f.file) { origPic(`orig/${dir}/${f.file}`); f.file = webpName(f.file); }
    if (e.file) { origPic(`orig/${dir}/${e.file}`); e.file = webpName(e.file); } // whole pictures (card art, holiday photos)
    if (e.frames_dir) for (let i = 0; i < e.frame_count; i++) origPic(`orig/${dir}/${e.frames_dir}/frame-${String(i).padStart(3, '0')}.png`);
  }
}
mkdirSync(join(out, 'orig'), { recursive: true });
writeFileSync(join(out, 'orig/manifest.json'), JSON.stringify(webp ? { ...origManifest, ext: 'webp' } : origManifest));

// Redrawn 4x frames. With RICH4_WEBP=1 they are converted to WebP (about 5x smaller; Safari 14+ and Chrome read
// it), smaller by SHRINK, and the copied manifest points at the .webp files (its sizes stay the 4x ones).
const hdManifest = json('hd/manifest-hd.json');
for (const [key, e] of Object.entries(hdManifest.resources)) {
  if (key.startsWith('Data/') && UNUSED_DATA.has(Number(key.slice(5)))) { delete hdManifest.resources[key]; continue; }
  for (const f of e.frames ?? []) {
    const rel = `hd/${key}-${e.type}/${f.file}`;
    // PNG sources become WebP; WebP sources are encoded again only to shrink them.
    if (webp && (f.file.endsWith('.png') || (SHRINK < 1 && f.file.endsWith('.webp')))) { encode.push({ rel, to: rel.replace(/\.png$/, '.webp'), w: Math.round(f.width * SHRINK), h: Math.round(f.height * SHRINK) }); f.file = f.file.replace(/\.png$/, '.webp'); } else copy(rel);
  }
  if (e.file) {
    const rel = `hd/${key.split('/')[0]}/${e.file}`;
    if (webp && e.file.endsWith('.png')) { encode.push({ rel, to: rel.replace(/\.png$/, '.webp'), w: 0, h: 0 }); e.file = e.file.replace(/\.png$/, '.webp'); } else copy(rel);
  }
}
mkdirSync(join(out, 'hd'), { recursive: true });
writeFileSync(join(out, 'hd/manifest-hd.json'), JSON.stringify(hdManifest));
// Sound (scripts/extract_audio.py): every effect, voice and music file the manifest lists.
if (existsSync(join(src, 'audio/manifest.json'))) {
  copy('audio/manifest.json');
  const a = json('audio/manifest.json');
  for (const kind of ['effect', 'voice']) for (const id of Object.keys(a[kind] ?? {})) copy(`audio/${kind}/${id.padStart(4, '0')}.m4a`);
  for (const name of Object.keys(a.music ?? {})) copy(`audio/music/${name}.m4a`);
}

// Redrawn map grounds (tools/ground-redraw/ground.py): the index, then each style's manifest, tiles and preview.
if (existsSync(join(src, 'ground/index.json'))) {
  copy('ground/index.json');
  const g = json('ground/index.json');
  for (const [map, styles] of Object.entries(g.maps ?? {})) {
    for (const style of styles) {
      const dir = `ground/${map}/${style}`;
      if (!existsSync(join(src, dir, 'manifest.json'))) continue;
      const m = json(`${dir}/manifest.json`);
      // The tiles smaller by SHRINK: their pixels per original pixel (scale) with them.
      mkdirSync(join(out, dir), { recursive: true });
      writeFileSync(join(out, dir, 'manifest.json'), JSON.stringify({ ...m, scale: m.scale * SHRINK }));
      copy(`${dir}/${m.preview}`);
      for (const row of m.tiles) for (const f of row) shrink(`${dir}/${f}`, m.tile * m.scale, m.tile * m.scale);
    }
  }
}

if (encode.length) {
  const cores = Math.max(1, availableParallelism() - 1);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: cores }, async () => {
    while (next < encode.length) {
      const j = encode[next++], from = join(src, j.rel), to = join(out, j.to);
      if (!existsSync(from)) continue;
      mkdirSync(dirname(to), { recursive: true });
      const size = j.w && j.h && SHRINK < 1 ? ['-resize', String(j.w), String(j.h)] : [];
      const how = j.lossless ? ['-lossless', '-z', '6', '-exact'] : ['-q', QUALITY, '-alpha_q', ALPHA_Q, '-m', '4', ...size];
      await new Promise((ok, fail) => execFile('cwebp', ['-quiet', ...how, from, '-o', to], err => (err ? fail(err) : ok())));
      count++; bytes += statSync(to).size;
      if (++done % 2000 === 0) console.log(`webp ${done}/${encode.length}`);
    }
  }));
}

console.log(`bundled ${count} files, ${(bytes / 1e6).toFixed(0)} MB → ${out}`);

// 在線更新: the build's file list (scripts/update-manifest.mjs), when the build is the app's own dist.
if (resolve(out) === join(root, 'dist/assets')) {
  // 更新日誌 first (it is one of the files the update lists)
  const { writeChangelog } = await import('./changelog.mjs');
  console.log(`changelog.json: ${writeChangelog(root, join(root, 'dist'))} versions`);
  const { writeBase } = await import('./update-manifest.mjs');
  const m = writeBase(join(root, 'dist'));
  console.log(`update-base.json: v${m.version}, ${Object.keys(m.files).length} files`);
}
