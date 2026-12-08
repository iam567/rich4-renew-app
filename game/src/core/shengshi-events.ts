/**
 * 盛世起航 · what the sea chart's squares bring (the user 2026-12-03: 「航海新聞 30 個、事件 40 個主要損失貨物、損失金錢等等，
 * 好壞五五開，但實際抽選按照神像等級來算；航海小事件 20 個，主要是前進後退和加減點券和移動到某個港口」; docs/rules/38):
 *
 * - SS_ENCOUNTERS — the 遭遇 squares (Board.specials 'encounter'), the game's own play (the user 2026-12-06: 「選擇式遭遇
 *   是我們的主打玩法」, the direct ones of 12-03 turned into choices): the ship meets something, the player picks how to
 *   take it, then good or bad is drawn by the ship's 媽祖像 (SS_LUCK) and one of that option's outcomes on that side.
 *   The bold option wins big or meets a disaster, the careful one wins or loses little; none is safe.
 * - SS_MOVES — the 事件 squares ('move'): on, back, 點券, off to a port, the 幸運值 up or down for some days.
 * - SS_NEWS — the 塘報 squares (the original's news squares): market news for everyone, a month long.
 *
 * The money here is fixed (no 物價指數 at sea). What each effect does: core/shengshi.ts (encounter / moveEvent / tangbao).
 */
import type { SsClass } from './shengshi-data';

/** The 幸運值 — good ends in a hundred — by the 媽祖像's level (none 40, then 50, 60, 70); shown as a plain number, no % (the user 2026-12-06). */
export const SS_LUCK = [40, 50, 60, 70];

/**
 * An encounter's effect. Good: cash (± 40 %), goods (free boxes of the sea's goods), buyout (boxes aboard bought at
 * 150–250 % of what they cost), supply, points (點券 lo–hi), guard (the next disaster warded off), morale (the next port
 * pays ± that much). Bad: the three disasters — wreck (a 補給 first, else 10 / 30 / 50 / 80 % of the boxes), robbed
 * (1–5 % of the cash), held (3–5 days at the last gate opened) — and forced (boxes bought off at 50–90 % of their cost),
 * supply down, jinx (the next disaster doubled), morale down. gift: a card or a tool of under SS_GIFT_UNDER 點券; stolen: a card or tool of
 * the player's gone (none: a 補給) fee: money gone (± 40 %). none: nothing more (what the option cost is all).
 */
export type SsEffect =
  | { t: 'cash'; v: number } | { t: 'goods'; n: number } | { t: 'buyout'; n: number } | { t: 'supply'; v: number }
  | { t: 'points'; lo: number; hi: number } | { t: 'guard' } | { t: 'morale'; v: number }
  | { t: 'wreck' } | { t: 'robbed' } | { t: 'held' } | { t: 'forced'; n: number } | { t: 'jinx' } | { t: 'gift' } | { t: 'stolen' }
  | { t: 'fee'; v: number } | { t: 'none' };
/**
 * What a `gift` hands out (docs/rules/38: 「送你100點券以下的一張卡片或道具，只出海上能用的」; the user 2026-12-08: 「隨機送卡或是
 * 道具吧，但100點券以上的卡片和道具不能送」): any card or tool that works at sea and costs less than this many 點券 in the
 * sea's 道具店 (core/shengshi.ts giftPool: every sea card but the 天使卡; 機器娃娃, 路障, 地雷, 定時炸彈, 遙控骰子 — no 飛彈).
 */
export const SS_GIFT_UNDER = 100;
/**
 * The encounters that hand out a card or a tool BESIDES what they do (the user 2026-12-08: 「不管好事件 還是壞事件 都挑幾種，
 * 除了事件本身外 額外可以獲得一個卡片或道具」): the encounter, and the side — its good end or its bad one — the gift comes with.
 */
export const SS_BONUS_GIFT: Readonly<Record<string, 'good' | 'bad'>> = {
  'ss-e-rescue': 'good', 'ss-e-islanders': 'good', 'ss-e-driftbox': 'good', 'ss-e-wreckgold': 'good', 'ss-e-mazu': 'good',
  'ss-e-pirates': 'bad', 'ss-e-collision': 'bad', 'ss-e-fakechart': 'bad', 'ss-e-gamble': 'bad', 'ss-e-omen': 'bad',
};
/** What each of them is for at sea, said with the gift. */
export const SS_CARD_USE: Record<number, string> = {
  6: '讓一艘船調頭，往它來的那個港口開回去',
  7: '把船停著的這個村莊建好的東西，改成另外一種，等級不變',
  9: '把自己當村長的一個村莊直接建到 3 級',
  12: '把別人村莊建好的東西拆掉一級；也能拆掉路障、地雷、定時炸彈',
  13: '搶走附近一艘船的一張卡片或一個道具',
  14: '讓一艘船在原地多停一回合',
  17: '讓附近一艘船被押到關口，扣留 5 天',
  19: '海難臨頭時可以轉給別人；高額的住宿費、購物費、船費也能嫁禍',
  20: '被搶超過 5,000 元時可以免掉；高額的住宿費、購物費、船費也能免',
  21: '船被扣留時可以免掉',
  24: '自己船上有的那幾種貨，每艘船進下一個港口時都多賣 10%',
  25: '對手船上有的那幾種貨，每艘船進下一個港口時都少賣 10%',
  28: '查封別人村莊建好的東西，5 天不能營業、收不到錢',
  30: '讓一艘船接下來三回合每次只走一格',
};
/** What a tool does at sea, for the 道具店's shelf (the tools of SS_SEA_TOOLS). */
export const SS_TOOL_USE: Record<number, string> = {
  1: '往前清掉航線上的地雷、定時炸彈和路障',
  2: '放在海路上，經過的船會被攔下來，停在那一格',
  3: '放在海路上，停到這一格的船被炸：隨機丟 1～5 箱貨，或者 1～5 份補給',
  4: '放在海路上，停到的船會帶著它走，走一陣子就炸：隨機丟 1～5 箱貨，或者 1～5 份補給；途中碰到別的船會傳過去',
  7: '炸一片海面：範圍裡的船各丟 5～10 箱貨，還有一成機會讓一個升過級的部件降一級',
  8: '這一回合想走幾格就走幾格（1～6）',
  11: '把一艘船，或海上的路障、地雷、定時炸彈，搬到看得見的另一格海面；船不能搬進還沒解鎖的海域',
};
/** 免費卡 stops a robbery above this much. */
export const SS_FREE_OVER = 5000;

/** One thing an option may end in: what happened, and what it does. */
export interface SsOutcome { text: string; effect: SsEffect }
/**
 * One way to take an encounter. `pay` (money), `supply` (補給) and `box` (boxes of goods, drawn at random) are given up
 * on choosing it, whatever comes after — without them aboard the option cannot be taken. `good` / `bad`: what it may end
 * in on either side; every option has both (the user 2026-11-30: 「讓玩家不管怎麼選擇都有好有壞」).
 */
export interface SsOption { label: string; pay?: number; supply?: number; box?: number; good: SsOutcome[]; bad: SsOutcome[] }
/** An encounter: what the ship meets, and the ways to take it (one at least free to take). `cargo`: only met with goods aboard (someone wants them). */
export interface SsEncounter { id: string; title: string; text: string; cargo?: boolean; options: SsOption[] }

const o = (text: string, effect: SsEffect): SsOutcome => ({ text, effect });
const WRECK: SsEffect = { t: 'wreck' }, ROBBED: SsEffect = { t: 'robbed' }, HELD: SsEffect = { t: 'held' }, GUARD: SsEffect = { t: 'guard' }, JINX: SsEffect = { t: 'jinx' };
const GIFT: SsEffect = { t: 'gift' }, STOLEN: SsEffect = { t: 'stolen' }, NONE: SsEffect = { t: 'none' };
const cash = (v: number): SsEffect => ({ t: 'cash', v }), fee = (v: number): SsEffect => ({ t: 'fee', v }), goods = (n: number): SsEffect => ({ t: 'goods', n });
const buyout = (n: number): SsEffect => ({ t: 'buyout', n }), forced = (n: number): SsEffect => ({ t: 'forced', n }), supply = (v: number): SsEffect => ({ t: 'supply', v });
const morale = (v: number): SsEffect => ({ t: 'morale', v }), points = (lo: number, hi: number): SsEffect => ({ t: 'points', lo, hi });

export const SS_ENCOUNTERS: SsEncounter[] = [
  // ---- the sea itself: the bold way risks the cargo
  { id: 'ss-e-storm', title: '前方烏雲壓頂', text: '前面的天黑得像鍋底，風也越颳越大。硬闖過去能省不少路，繞開就得多走幾天。', options: [
    { label: '硬闖過去', good: [o('船在浪裡顛了一夜，天亮時衝出了風暴。水手們都說船長有膽量。', morale(20)), o('風暴過後，海面上漂著別的船掉的貨箱，撈了上來。', goods(1))],
      bad: [o('大浪一個接一個打上甲板，船差點翻了。', WRECK)] },
    { label: '繞開它', good: [o('繞路的時候下了一網，拉上來一條大魚。', supply(1))],
      bad: [o('繞了好大一圈，多吃了不少糧食。', supply(-1)), o('水手們私下嘀咕，說船長膽子太小，怕是要走霉運。', JINX)] },
  ] },
  { id: 'ss-e-reef', title: '海圖上的捷徑', text: '海圖上標著一條穿過暗礁的近路，走得好能比別的船早到好幾天。', options: [
    { label: '走捷徑', good: [o('順利穿了過去，搶在所有船前面。等貨的商人迎上來，出了高價。', buyout(2))],
      bad: [o('船底一聲悶響——撞上暗礁了，海水直往船艙裡灌。', WRECK)] },
    { label: '走大路', good: [o('老舵工誇您穩重，把他壓箱底的一樣東西送給了您。', GIFT)],
      bad: [o('別的船抄近路先到了，好價錢都被他們佔了。', morale(-10))] },
  ] },
  { id: 'ss-e-whirlpool', title: '海面上的漩渦', text: '前面的海水打著轉，中間陷下去一個大坑。漩渦邊上還漂著幾個木箱。', options: [
    { label: '全速衝過去', good: [o('船擦著漩渦的邊衝了過去，順手把漂著的木箱撈上了船。', goods(2))],
      bad: [o('船被捲了進去，打了好幾個轉才掙脫出來。', WRECK)] },
    { label: '減速繞行', good: [o('繞行的時候下網，捕到不少魚。', supply(1))],
      bad: [o('繞了一個大圈，白白多吃了幾天糧食。', supply(-2))] },
  ] },
  { id: 'ss-e-leak', title: '船底漏水', text: '船板的接縫裂開了一道口子，底艙已經積了水。停下來修要耽誤工夫，不修又怕越漏越大。', options: [
    { label: '停船修補', good: [o('木匠補得又密又結實，還把別處的接縫都查了一遍。', GUARD)],
      bad: [o('修了好幾天才修好，糧食吃掉不少。', supply(-2))] },
    { label: '硬撐著開', good: [o('一邊舀水一邊趕路，總算搶先到了，趕上了好行情。', morale(10))],
      bad: [o('口子越裂越大，底艙的貨都泡了水。', WRECK)] },
  ] },
  { id: 'ss-e-whales', title: '遇到鯨群', text: '一群鯨魚在不遠的地方噴起水柱。老船工說，跟著鯨群走，有時能撿到好東西。', options: [
    { label: '跟著鯨群', good: [o('水手們擠在船邊看了一路，都說這是好兆頭，幹活格外賣力。', morale(20))],
      bad: [o('靠得太近，一頭鯨魚的尾巴掃到了船，貨滑進了海裡。', WRECK)] },
    { label: '離遠一點', good: [o('鯨群趕來的魚都往這邊跑，水手們撈了個夠。', supply(2))],
      bad: [o('為了躲開鯨群繞了遠路，多吃了一份糧食。', supply(-1))] },
  ] },
  { id: 'ss-e-bigfish', title: '水下的大黑影', text: '船邊的水下有個比小艇還長的黑影，跟了船好一陣子。水手們問要不要下網。', options: [
    { label: '下網', good: [o('拉上來一條比人還長的大魚，夠全船吃上好幾天。', supply(2))],
      bad: [o('那東西力氣大得嚇人，把小艇都掀翻了，甲板上的貨跟著滑進了海裡。', WRECK)] },
    { label: '不去惹牠', good: [o('黑影自己游走了。水手們鬆了一口氣，說船長看得準。', morale(10))],
      bad: [o('水手們饞了好幾天，一路埋怨到了沒口福。', morale(-10))] },
  ] },
  { id: 'ss-e-rats', title: '船艙鬧老鼠', text: '底艙不知什麼時候來了一窩老鼠。把貨全搬出來清一遍很費工夫，放著不管又怕牠們亂咬。', options: [
    { label: '搬出來清一遍', good: [o('老鼠趕乾淨了，還翻出一袋早就忘了的糧食。', supply(1))],
      bad: [o('折騰了兩天才清完，糧食倒多吃了一份。', supply(-1))] },
    { label: '先趕路再說', good: [o('省下的工夫全用來趕路，搶在別人前面到了。', morale(10))],
      bad: [o('老鼠越來越多，咬壞了不少東西。', WRECK)] },
  ] },
  { id: 'ss-e-mould', title: '連日陰雨', text: '連著下了好幾天雨，船艙裡又悶又潮，糧食眼看要發霉。', options: [
    { label: '搬到甲板上晾', good: [o('剛搬出來天就放晴了，糧食曬得乾乾的，還多挑出一份好的。', supply(1))],
      bad: [o('一陣急雨說來就來，沒來得及收，淋壞了不少。', supply(-2))] },
    { label: '在艙裡生火烘', good: [o('船艙烘得又乾又暖，水手們睡了幾天好覺，精神都好了。', morale(10))],
      bad: [o('火星濺到了貨堆上，等撲滅的時候已經燒掉了一些。', WRECK)] },
  ] },
  // ---- people met at sea: help them or not
  { id: 'ss-e-rescue', title: '海上有人呼救', text: '海面上漂著一個抱著木板的人，朝這邊拼命揮手。附近看不到別的船。', options: [
    { label: '救他上船', good: [o('他是個遇難的商人。到了安全的地方，他拿出一包銀子答謝您。', cash(5000)), o('他是個老水手，為了報恩，把隨身帶的一樣東西送給了您。', GIFT)],
      bad: [o('他一上船就吹響了哨子——是海盜的探子，幾條快船從島後面衝了出來。', WRECK)] },
    { label: '不停船', good: [o('往前走了一段，在漂來的碎木頭裡撈到一箱沒濕的貨。', goods(1))],
      bad: [o('那人原來是海盜的誘餌。見您不上當，海盜乾脆划著小船追上來搶。', WRECK)] },
  ] },
  { id: 'ss-e-repair', title: '番商的船壞了舵', text: '一艘番商的船壞了舵，在海上打轉。船主隔著水喊話，想借您的木匠用一用。', options: [
    { label: '派木匠過去', good: [o('舵修好了。番商很感激，從箱子裡拿出一樣東西送給您。', GIFT), o('舵修好了。番商看中您船上的貨，出了高價買走一些，算是答謝。', buyout(1))],
      bad: [o('木匠忙了兩天才修好，回來一查，船上少了東西——有人趁亂順手牽羊。', STOLEN)] },
    { label: '趕路要緊', good: [o('沒耽誤工夫，搶在別的船前面到了。', morale(10))],
      bad: [o('水手們說見死不救要遭報應，一路上都提心吊膽。', JINX)] },
  ] },
  { id: 'ss-e-passenger', title: '番商想搭船', text: '靠近一座小島取水的時候，一位番商帶著幾個大箱子，想搭您的船走一段。', options: [
    { label: '載他一程', good: [o('一路平安。下船的時候，他留下一包銀子當船錢。', cash(6000)), o('下船的時候，他從箱子裡拿出一樣東西當船錢。', GIFT)],
      bad: [o('官船攔下來一查，他的箱子裡全是違禁的東西，連您的船也一起被扣下了。', HELD)] },
    { label: '不載', good: [o('番商也不生氣，塞給您一把點券，說是交個朋友。', points(20, 60))],
      bad: [o('番商臨走時瞪了您一眼，嘴裡念念有詞。水手們說這是下了咒。', JINX)] },
  ] },
  { id: 'ss-e-islanders', title: '島民划船靠過來', text: '路過一座小島，十幾條小船划了過來，島民舉著果子和水罐，比劃著要上船。', options: [
    { label: '讓他們上船', good: [o('島民送了好多淡水和果子，還拉著水手跳了一陣舞。', supply(2)), o('島民拿土產換了幾樣小東西，高高興興地走了。', goods(1))],
      bad: [o('島民走了以後一清點，船上少了東西。', STOLEN)] },
    { label: '不讓靠近', good: [o('島民把果子拋上船就划走了，什麼也沒要。', supply(1))],
      bad: [o('島民朝船上撒了一把灰。水手們臉色都變了，說這趟怕是要出事。', JINX)] },
  ] },
  { id: 'ss-e-fishboat', title: '漁船來換東西', text: '一條漁船靠過來，漁夫指著滿艙的魚，想換您一點糧食。', options: [
    { label: '跟他換', supply: 1, good: [o('魚又大又新鮮，換來的比給出去的多得多。', supply(3)), o('漁夫還從艙底摸出幾顆珍珠塞給您，說是下網時撈到的。', cash(4000))],
      bad: [o('魚看著新鮮，其實已經放了好幾天，吃不得，白白搭上一份糧食。', NONE)] },
    { label: '不換', good: [o('水手們自己下鉤，釣上來的比漁船上的還大。', supply(1))],
      bad: [o('水手們眼睜睜看著一艙鮮魚划走了，嘴上不說，幹活都沒了勁。', morale(-10))] },
  ] },
  { id: 'ss-e-pilot', title: '引水人想搭船', text: '一個自稱熟悉這一帶水路的人想上船引路，開價 1,000 元。', options: [
    { label: '請他上船', pay: 1000, good: [o('他對這一帶的暗礁和風向瞭如指掌，陪您走了很長一段。', GUARD)],
      bad: [o('他是海盜的眼線。半夜船被引到一處海灣裡，海盜早就等在那兒了。', ROBBED)] },
    { label: '不請', good: [o('老舵工見您信得過他，掌舵格外用心，一路又快又穩。', morale(10))],
      bad: [o('這一帶水路確實複雜，摸索著繞了不少冤枉路。', supply(-1))] },
  ] },
  // ---- things found
  { id: 'ss-e-driftbox', title: '漂來的木箱', text: '海面上漂著幾個封得好好的木箱，不知是哪條船掉的。', options: [
    { label: '撈上來', good: [o('裡面的貨一點沒濕。', goods(2))],
      bad: [o('箱子一撬開就竄出幾條蛇，船上亂成一團，打翻了好幾袋糧食。', supply(-2))] },
    { label: '不撈', good: [o('水手打掃甲板，倒在纜繩堆裡找到一個沒人認領的錢袋。', points(20, 60))],
      bad: [o('後面的船把箱子撈走了，聽說裡面全是好貨。水手們懊惱了好幾天。', morale(-10))] },
  ] },
  { id: 'ss-e-island', title: '無名小島', text: '海圖上沒有標的一座小島，岸邊好像堆著什麼東西。', options: [
    { label: '登島看看', good: [o('岸邊堆著的是幾箱貨，等了半天也沒人來認領。', goods(2)), o('島上有一眼清泉，還長滿了果樹，裝了滿滿幾船。', supply(2)), o('在山洞裡找到前人藏的一箱銀子。', cash(6000))],
      bad: [o('水手們在林子裡迷了路，找了兩天才把人湊齊。', supply(-2))] },
    { label: '不登島', good: [o('島上的人划著小船過來，隔著船跟您換了一樣東西。', GIFT)],
      bad: [o('水手們在海上悶久了，想上岸沒上成，都說船長這樣不吉利。', JINX)] },
  ] },
  { id: 'ss-e-wreckgold', title: '淺灘上的沉船', text: '退潮的時候，淺灘上露出一艘舊沉船的桅杆。派人下去摸一摸，要用掉一份補給。', options: [
    { label: '派水手下去', supply: 1, good: [o('水手們摸了半天，撈上來一箱銀錠。', cash(8000)), o('船艙裡還有幾箱封著蠟的貨，居然沒壞。', goods(2))],
      bad: [o('裡面早就被人撈空了，還有個水手被海蛇咬傷，又搭上一份補給。', supply(-1))] },
    { label: '不下去', good: [o('把沉船的位置告訴了路過的船，對方給了一筆酬金。', cash(2000))],
      bad: [o('後面的船撈到了寶貝，水手們懊惱了好幾天。', morale(-10))] },
  ] },
  { id: 'ss-e-ambergris', title: '海面上的怪東西', text: '海面上漂著一塊灰白色的東西，足有臉盆那麼大，遠遠就能聞到一股怪味。', options: [
    { label: '撈上來', good: [o('老船工一聞，說是上好的龍涎香。路過的商船當場出錢買走了。', cash(8000))],
      bad: [o('只是一塊爛掉的鯨油，臭得薰壞了旁邊的一袋糧食。', supply(-1))] },
    { label: '不理它', good: [o('順手下了一網，捕到不少魚。', supply(1))],
      bad: [o('後面的船把它撈走了，聽說是龍涎香，賣了大價錢。水手們懊惱了好幾天。', morale(-10))] },
  ] },
  { id: 'ss-e-purse', title: '甲板上的錢袋', text: '打掃甲板的時候，在纜繩堆裡找到一個錢袋，裡面有一疊點券。', options: [
    { label: '收下', good: [o('問了一圈沒人認領，就收下了。', points(30, 100))],
      bad: [o('這是一個水手攢了好幾年的錢。事情傳開以後，船上人人都不服氣。', morale(-10))] },
    { label: '找失主', good: [o('失主是老舵工。他很感激，往後掌舵格外留神。', GUARD)],
      bad: [o('好幾個人都說是自己的，吵得不可開交，最後只好每人補一點才了事。', fee(1000))] },
  ] },
  { id: 'ss-e-fakechart', title: '兜售祕密航線圖', text: '一條小船靠過來，船上的人壓低聲音說，他有一張「祕密航線圖」，只賣 2,000 元。', options: [
    { label: '買下來', pay: 2000, good: [o('圖是真的！照著走，避開了好幾處暗礁。', GUARD), o('圖是真的！抄了近路，搶在別的船前面到了。', morale(20))],
      bad: [o('照著走了半天才發現是假的，繞了一個大圈，賣圖的人早就不見了。', supply(-2))] },
    { label: '不買', good: [o('那人見騙不到您，丟下一疊點券就溜了，求您別去報官。', points(20, 60))],
      bad: [o('別的船買了圖，抄近路先到了，好價錢都被他們佔了。', morale(-10))] },
  ] },
  // ---- trade
  { id: 'ss-e-buyer', cargo: true, title: '急著湊貨的商船', text: '迎面來的商船急著湊齊一批貨，船主看上了您船上的東西，想當場買走一些。', options: [
    { label: '賣給他', good: [o('船主急得很，出的價錢比港口高得多。', buyout(2))],
      bad: [o('貨搬上了他的船，他才說銀子不夠，只肯給一半。', forced(1))] },
    { label: '不賣', good: [o('聽說這批貨正缺，水手們都說到了港口能賣個好價。', morale(10))],
      bad: [o('到了港口才知道，那條船已經在別處湊齊了貨，行情跌了。', morale(-10))] },
  ] },
  { id: 'ss-e-envoy', cargo: true, title: '貢使看中您的貨', text: '一位進京朝貢的使者正愁貢品不夠體面，看中了您船上的一箱貨。', options: [
    { label: '賣給使者', good: [o('使者出手很大方，還連聲道謝。', buyout(1))],
      bad: [o('使者的隨從說這是「為國出力」，只給了一點點錢。', forced(1))] },
    { label: '婉言謝絕', good: [o('使者欣賞您不卑不亢，留下一張帖子，說遇到麻煩可以拿出來用。', GUARD)],
      bad: [o('使者拂袖而去。水手們擔心得罪了官府，幹活都沒了精神。', morale(-10))] },
  ] },
  { id: 'ss-e-bully', cargo: true, title: '番商想換貨', text: '一條番商的大船靠過來，船主想拿他的貨換您的貨。', options: [
    { label: '跟他換', good: [o('他的貨比您想的好得多，這趟換賺了。', goods(1))],
      bad: [o('換來的東西不值錢，他還仗著人多，硬敲了您一筆。', ROBBED)] },
    { label: '不換', good: [o('番商不肯空手走，改成出高價買了您一些貨。', buyout(1))],
      bad: [o('番商賴著不走，仗著船大人多，硬是低價買走了一些。', forced(1))] },
  ] },
  { id: 'ss-e-fairwind', title: '季風正盛', text: '連著幾天都是順風。把帆全升起來，能比平常快出一倍，只是桅杆吱吱直響。', options: [
    { label: '升滿帆', good: [o('船跑得飛快，搶在所有船前面。等貨的商人出了高價。', buyout(2))],
      bad: [o('一聲巨響，主桅斷了。官船把您拖回關口修理。', HELD)] },
    { label: '收一半帆', good: [o('船走得又穩又省力，水手們閒下來釣魚，釣到一個掛滿點券的舊錢袋。', points(30, 100))],
      bad: [o('別的船都升滿了帆，一條一條超了過去。', morale(-10))] },
  ] },
  // ---- pirates
  { id: 'ss-e-pirates', title: '海盜船掛起黑旗', text: '一條掛著黑旗的大船橫在前面。海盜頭子喊話：留下 2,000 元買路錢，不然別想過去。', options: [
    { label: '交買路錢', pay: 2000, good: [o('海盜頭子說您爽快，丟過來一樣東西：「拿著，下回還走這條路。」', GIFT)],
      bad: [o('收了錢還不算，海盜又跳上船，把貨硬「買」走了一些。', forced(2))] },
    { label: '迎戰', good: [o('水手們敲鑼放銃，把海盜打跑了，還繳到他們丟下的貨。', goods(2)), o('海盜吃了虧掉頭就跑。水手們士氣高漲。', morale(20))],
      bad: [o('寡不敵眾，船被圍住了，只好交出銀子贖人。', ROBBED)] },
    { label: '掉頭逃跑', good: [o('海盜追錯了船，慌忙中還掉下一箱貨，被您撿到了。', goods(1))],
      bad: [o('還是被追上了，只好交出銀子了事。', ROBBED)] },
  ] },
  { id: 'ss-e-smallpirates', title: '幾條小船跟在後面', text: '幾條來路不明的小船跟了大半天，越靠越近，船上的人都拿布蒙著臉。', options: [
    { label: '敲鑼放銃', good: [o('一陣鑼響銃響，小船嚇得四散逃走。水手們士氣高漲。', morale(20)), o('小船逃得太急，丟下一箱搶來的貨。', goods(1))],
      bad: [o('他們根本不怕，趁亂跳上船，搶了銀子就跑。', ROBBED)] },
    { label: '加速甩開', good: [o('趁著順風把他們甩得沒影了。', morale(10))],
      bad: [o('拼命趕了一夜的路才甩掉，多吃了一份糧食。', supply(-1))] },
  ] },
  { id: 'ss-e-ransom', title: '水寨攔路', text: '海峽口上橫著一道木柵，水寨的人說，交 2,000 元過路錢就開柵放行。', options: [
    { label: '交錢', pay: 2000, good: [o('寨主給了一面小旗，說掛著它，這一帶沒人敢動您。', GUARD)],
      bad: [o('收了錢又說不夠，硬是再要了一筆才開柵。', ROBBED)] },
    { label: '硬衝過去', good: [o('趁著潮水一口氣衝開了木柵，水寨的人追都追不上。', morale(20))],
      bad: [o('木柵沒撞開，寨裡的石頭像雨一樣砸下來。', WRECK)] },
  ] },
  // ---- officials
  { id: 'ss-e-patrol', title: '巡海官船盤查', text: '巡海的官船靠過來，要上船盤查。帶隊的官差一邊翻一邊拿眼睛看您。', options: [
    { label: '照規矩查', good: [o('官差查了一圈，說您是守法的商人，還提醒了前面哪裡不太平。', GUARD)],
      bad: [o('查了一整天，最後硬說文書不全，要罰銀子。', ROBBED)] },
    { label: '塞點銀子', pay: 1000, good: [o('官差笑著收下了，臨走還照市價的好價錢買了您一些貨。', buyout(1))],
      bad: [o('官差翻了臉，說您行賄，罰得更重了。', ROBBED)] },
  ] },
  { id: 'ss-e-collision', title: '撞了別人的船', text: '霧裡沒看清，跟一條外國商船擦撞了一下。對方船主拉著您不放。', options: [
    { label: '賠禮賠錢', pay: 3000, good: [o('對方見您有誠意，反倒做起了生意，高價買走了一些貨。', buyout(2))],
      bad: [o('對方見您好說話，得寸進尺，又多要了一筆。', ROBBED)] },
    { label: '不理他', good: [o('船一掉頭就走了。水手們都說船長有魄力。', morale(10))],
      bad: [o('對方告到了官府，官船追上來，罰得更多。', ROBBED)] },
  ] },
  { id: 'ss-e-taxman', title: '關卡稅吏查船', text: '路過一處關卡，稅吏翻來覆去地查，最後開了一張 2,000 元的稅單。', options: [
    { label: '照單納稅', pay: 2000, good: [o('稅票蓋了大印，往後的關卡見了票都不再為難。', GUARD)],
      bad: [o('剛交完，稅吏又翻出一條名目，再加了一筆。', ROBBED)] },
    { label: '據理力爭', good: [o('上面的官員查明是稅吏多收，不但免了稅，還賠了您一筆。', cash(3000))],
      bad: [o('稅吏說您抗稅，把船扣了下來。', HELD)] },
  ] },
  { id: 'ss-e-informer', title: '有人舉報您', text: '有人向官府舉報，說您船上夾帶了違禁的東西。官差說，認罰 3,000 元就不追究。', options: [
    { label: '認罰', pay: 3000, good: [o('官府後來查明是誣告，不但把錢退了，還賞了一筆壓驚。', cash(5000))],
      bad: [o('認了罰還不算完，官差又追加了一筆。', ROBBED)] },
    { label: '申辯', good: [o('官府查明是誣告，舉報的人反倒賠了您一筆。', cash(4000))],
      bad: [o('官差說要細查，把船帶回了關口。', HELD)] },
  ] },
  { id: 'ss-e-forbidden', title: '大霧瀰漫', text: '海上起了大霧，連船頭都看不清。原地等霧散最穩當，可誰也不知道要等幾天。', options: [
    { label: '等霧散', good: [o('霧裡漂來一條沒人的小船，船上還有不少糧食。', supply(2))],
      bad: [o('一等就是好幾天，糧食吃掉不少。', supply(-2))] },
    { label: '摸黑前進', good: [o('憑著老舵工的經驗穿出了大霧，搶在別人前面。水手們士氣高漲。', morale(20))],
      bad: [o('走錯了水道，闖進官府不許進的海域，被巡邏的官軍當場攔下。', HELD)] },
  ] },
  { id: 'ss-e-plague', title: '船上有人發病', text: '船上有幾個水手發起了高燒。靠岸歇幾天最穩當，硬著頭皮趕路也不是不行。', options: [
    { label: '靠岸歇幾天', good: [o('歇了兩天人就好了。水手們都很感激船長。', morale(10))],
      bad: [o('一歇就是十來天，糧食吃掉不少。', supply(-2))] },
    { label: '繼續趕路', good: [o('幾個人硬是挺了過來，全船上下都很佩服。', morale(20))],
      bad: [o('官府怕是疫病，把船帶到關口隔離。', HELD)] },
  ] },
  { id: 'ss-e-fleet', title: '遇到朝廷的寶船隊', text: '迎面是朝廷的寶船隊，大大小小幾十條船。照規矩，商船可以獻上一箱貨問安。', options: [
    { label: '獻上一箱貨', box: 1, good: [o('領隊的公公很高興，賞了您一筆銀子。', cash(8000)), o('領隊的公公很高興，派了一條船護送您一段。', GUARD)],
      bad: [o('公公看了一眼，嫌禮太薄，收下貨就把您打發走了。', NONE)] },
    { label: '行禮讓路', good: [o('跟在船隊後面走了一段，學到不少航海的本事。', GUARD)],
      bad: [o('公公說您不懂規矩，叫人把船押去關口反省幾天。', HELD)] },
  ] },
  // ---- the crew
  { id: 'ss-e-thief', title: '水手要加工錢', text: '水手們聚在甲板上，說這趟太辛苦，每人要多加工錢，一共 2,000 元。', options: [
    { label: '加', pay: 2000, good: [o('水手們幹勁十足，船跑得比平常快多了。', morale(20))],
      bad: [o('拿了錢還不知足，夜裡有兩個水手放下小船，帶著東西偷偷跑了。', STOLEN)] },
    { label: '不加', good: [o('您把話說得又硬又在理，水手們服了氣。', morale(10))],
      bad: [o('夜裡有幾個水手放下小船，搬了貨偷偷跑了。', WRECK)] },
  ] },
  { id: 'ss-e-quarrel', title: '水手們吵架', text: '為了分伙食的事，水手們分成兩派吵了起來，誰也不服誰。', options: [
    { label: '加菜安撫', supply: 1, good: [o('一頓好飯下肚，兩邊握手言和，幹活比以前還賣力。', morale(20))],
      bad: [o('飯是吃了，架照樣吵，白白搭上一份糧食。', morale(-10))] },
    { label: '各罰一頓', good: [o('兩邊都挨了罰，反倒都服氣了。', morale(10))],
      bad: [o('有人懷恨在心，夜裡順走東西跑了。', STOLEN)] },
  ] },
  { id: 'ss-e-gamble', title: '管賬的想去試手氣', text: '路過一處小碼頭，岸上開著賭檔。管賬的先生說他手氣正旺，想拿 1,000 元去試試。', options: [
    { label: '讓他去', pay: 1000, good: [o('他真的贏了，回來把一大包銀子倒在桌上。', cash(6000))],
      bad: [o('他輸紅了眼，把船上的公賬也押了上去。', ROBBED)] },
    { label: '不准去', good: [o('他老老實實把賬重新算了一遍，還找出一筆多付的錢。', cash(2000))],
      bad: [o('他賭氣不幹了，下船的時候還順走了東西。', STOLEN)] },
  ] },
  { id: 'ss-e-bet', title: '老水手要打賭', text: '老水手說他看得出明天下不下雨，要跟您賭 1,000 元。', options: [
    { label: '跟他賭', pay: 1000, good: [o('第二天晴空萬里。他認輸，連本帶利掏出了一疊點券。', points(60, 120))],
      bad: [o('第二天真的下了雨。他贏了還不算，全船都跟著起鬨要您請客。', fee(1000))] },
    { label: '不賭', good: [o('他說船長不貪小便宜，是做大事的人，幹活更賣力了。', morale(10))],
      bad: [o('他覺得掃興，一連幾天沒好臉色，別的水手也跟著懶散。', morale(-10))] },
  ] },
  // ---- omens
  { id: 'ss-e-mazu', title: '桅頂的神火', text: '夜裡桅杆頂上亮起一團光，久久不散。水手們說這是媽祖顯靈，該擺香案拜一拜。', options: [
    { label: '擺香案', pay: 500, good: [o('拜完以後風平浪靜。水手們都說往後一段路會平平安安。', GUARD)],
      bad: [o('香燭被風吹倒，燒壞了一角船帆，修帆又花了一筆。', fee(1000))] },
    { label: '照常趕路', good: [o('那團光亮了一夜。天亮時水手在帆索上撿到一個不知誰掛的錢袋。', points(20, 60))],
      bad: [o('水手們覺得怠慢了神明，一個個心神不定。', JINX)] },
  ] },
  { id: 'ss-e-omen', title: '不吉利的兆頭', text: '一隻黑色的海鳥撞死在桅杆上。水手們臉色都變了，說得請人祭一祭海。', options: [
    { label: '祭海', pay: 500, good: [o('祭完以後，水手們的心都定了下來。', GUARD)],
      bad: [o('請來的道士唸完經，又說還得再加一場法事，多要了一筆。', fee(1000))] },
    { label: '不當回事', good: [o('您把海鳥丟進海裡，說了句「晚上加菜」。水手們都笑了。', morale(10))],
      bad: [o('水手們一路上都在嘀咕，說這趟怕是要出事。', JINX)] },
  ] },
];

/**
 * A 事件 square: `fwd` / `back` that many squares along the lane (back never past the station left), `wind` to another
 * square of the same lane, `stay` nothing, `points` ± 點券, `port` off to a port — the one ahead, the one left, or one
 * of this sea whose name is known, `luck` the ship's 幸運值 up or down for some days (four of them, the user 2026-12-06:
 * 「挑選三四個改成加減幸運值，三天到十五天之間隨機取天數，隨機增加或減少 5～20」).
 */
export type SsMoveEffect = { t: 'fwd' | 'back'; n: number } | { t: 'wind' } | { t: 'stay' } | { t: 'points'; v: number } | { t: 'port'; which: 'ahead' | 'behind' | 'any' | 'sea' | 'ahead2' | 'world' } | { t: 'village' } | { t: 'luck'; up: boolean };
/** A `luck` event: the 幸運值 up or down by 5–20 (in fives) for 3–15 days, both drawn (the user 2026-12-06). */
export const SS_LUCK_STEP = [5, 20], SS_LUCK_DAYS = [3, 15];
/**
 * `port`: 'ahead' the port the lane runs to, 'behind' the one it came from, 'any' a port of this sea already known,
 * 'sea' any port of this sea, known or not, 'ahead2' the port after the one ahead (the user 2026-12-08: 「小事件 多加幾個吧
 * 送到下一個港口，或是隨機被傳送到這個海域的某個港口 或是隨機送到下兩個港口等等」 — a port is entered only by stopping on
 * it, so the sea carries ships into them more often). 'world': any port of ANY sea already open, the whole chart over
 * (the user 2026-12-08: 「有那種傳送港口的小事件 是可以全圖隨機傳送已解鎖海域的港口的，別總在所在海域內互相傳。也就是說在第三個海域
 * 也有可能被傳送到第一個海域 從頭開始走的 這樣渡口才會變得更有意義」). The same day: 「小事件 多一些港口傳送的事件吧 少一些 前進或是
 * 後退的事件」 — two of the four 後退 became carries into a port of this sea, four carries over the whole chart were added
 * (34 in all: 18 into a port, 4 to a village, 1 on, 2 back). `pic`: the event whose picture the card shows (none of its own yet).
 */
export interface SsMove { id: string; text: string; effect: SsMoveEffect; pic?: string }
/**
 * What a 事件 square does, in a hundred: the kind is drawn first, then one event of that kind (the user 2026-12-08:
 * 「60%港口傳送 20%傳送到未被發現的村莊（如果解鎖海域村莊全被發現，那麼這個就不再出現） 20%其他事件」; a little earlier:
 * 「港口傳送可能佔80% 前進後退還有其他 佔個20%得了」 — so with no such village left the ports take its share: 80 / 20).
 * `village` (effect 'village'): the ship is carried to a 沿岸村莊 of a sea already open whose 發現物 nobody has found
 * yet (it has no 村長), and stops there.
 */
export const SS_MOVE_SHARE = { port: 60, village: 20, other: 20 } as const;

export const SS_MOVES: SsMove[] = [
  { id: 'ss-m-current1', text: '遇上一股順向的海流，船自己漂到了前面的港口。', effect: { t: 'port', which: 'ahead' } },
  { id: 'ss-m-wind2', text: '颳起了順風，帆吃得滿滿的。', effect: { t: 'fwd', n: 2 } },
  { id: 'ss-m-wind3', text: '順風又順流，船跑得飛快，一口氣到了前面的港口。', effect: { t: 'port', which: 'ahead' } },
  { id: 'ss-m-dolphin', text: '一群海豚在船頭帶路，跟了好長一段。水手們都說這是好兆頭。', effect: { t: 'luck', up: true } },
  { id: 'ss-m-against1', text: '遇上一股逆流，船被往回推了一點。', effect: { t: 'back', n: 1 } },
  { id: 'ss-m-against2', text: '風向突然變了，頂著風走不動，還被吹退了一段。', effect: { t: 'back', n: 2 } },
  { id: 'ss-m-against3', text: '大霧裡轉了半天才找到方向。水手們說這是撞了邪，往後幾天怕是不順。', effect: { t: 'luck', up: false } },
  { id: 'ss-m-weed', text: '船舵被海草纏住了，船順著海流漂了一夜，天亮時已經漂到了{port}港外。', effect: { t: 'port', which: 'sea' } },
  { id: 'ss-m-giveway', text: '前面來了一支大船隊，只好跟在後面慢慢走，就這麼一路跟進了{port}港。', effect: { t: 'port', which: 'sea' } },
  { id: 'ss-m-gust', text: '突然颳來一陣怪風，把船吹離了原來的位置。', effect: { t: 'wind' } },
  { id: 'ss-m-calm', text: '一點風都沒有，海面像鏡子一樣平，船停在原地動不了。', effect: { t: 'stay' } },
  { id: 'ss-m-p10', text: '幫路過的漁船拉了一把纜繩，漁夫塞給您幾張點券。', effect: { t: 'points', v: 10 } },
  { id: 'ss-m-p20', text: '在海上撈到一個漂流瓶，裡面捲著幾張點券。', effect: { t: 'points', v: 20 } },
  { id: 'ss-m-p30', text: '跟旁邊的船比誰先到前面的港口，您贏了，船已經靠上了碼頭。', effect: { t: 'port', which: 'ahead' } },
  { id: 'ss-m-p50', text: '救起一隻被漁網纏住的大海龜。老船工說海龜會報恩，往後一段日子都會走運。', effect: { t: 'luck', up: true } },
  { id: 'ss-m-m10', text: '一陣風把掛在船頭的平安符吹進了海裡。水手們都說不吉利。', effect: { t: 'luck', up: false } },
  { id: 'ss-m-m20', text: '跟旁邊的船打賭誰先看到陸地，您輸了。', effect: { t: 'points', v: -20 } },
  { id: 'ss-m-ahead', text: '一條熟悉水路的引水船帶著您抄了近道，直接到了前面的港口。', effect: { t: 'port', which: 'ahead' } },
  { id: 'ss-m-behind', text: '一場暴風把船一路吹了回去，等風停了，已經回到出發的地方。', effect: { t: 'port', which: 'behind' } },
  { id: 'ss-m-convoy', text: '遇上一支去{port}的船隊，領隊熱情地邀您同行，就這麼一路跟到了{port}港。', effect: { t: 'port', which: 'world' } },
  // (2026-12-08: six more carries into a port)
  { id: 'ss-m-tow', pic: 'ss-m-ahead', text: '一條順路的官船拋過纜繩，把您的船一路拖進了前面的港口。', effect: { t: 'port', which: 'ahead' } },
  { id: 'ss-m-tide', pic: 'ss-m-current1', text: '趕上了大潮，船被潮水一路送進了前面的港口。', effect: { t: 'port', which: 'ahead' } },
  { id: 'ss-m-fog', pic: 'ss-m-against3', text: '大霧裡跟著遠處的燈火走了一夜，天亮才發現到了{port}港。', effect: { t: 'port', which: 'world' } },
  { id: 'ss-m-storm', pic: 'ss-m-gust', text: '一場風暴把船颳得暈頭轉向，等風停了，眼前竟是{port}港。', effect: { t: 'port', which: 'world' } },
  { id: 'ss-m-skip', pic: 'ss-m-wind3', text: '順風順水停不下來，前面的港口一晃而過，一直到{port}港才靠了岸。', effect: { t: 'port', which: 'ahead2' } },
  { id: 'ss-m-race', pic: 'ss-m-convoy', text: '跟著一隊快船一路猛趕，越過前面的港口，直接到了{port}港。', effect: { t: 'port', which: 'ahead2' } },
  // (2026-12-08: carried to a village nobody has found yet)
  { id: 'ss-m-smoke', pic: 'ss-m-ahead', text: '遠處的岸邊升起幾縷炊煙。循著煙靠過去，原來是一座還沒有人到過的村子。', effect: { t: 'village' } },
  { id: 'ss-m-fisher', pic: 'ss-m-p10', text: '一位老漁夫說，附近有個外人沒去過的村子，划著小船給您帶了路。', effect: { t: 'village' } },
  { id: 'ss-m-birds', pic: 'ss-m-dolphin', text: '跟著一群歸巢的海鳥走了大半天，天黑前靠上了一座陌生的村子。', effect: { t: 'village' } },
  { id: 'ss-m-shelter', pic: 'ss-m-gust', text: '為了躲一場急雨，船駛進一處小海灣，灣裡竟然藏著一座村子。', effect: { t: 'village' } },
  // (2026-12-08: four more, over the whole chart)
  { id: 'ss-m-lost', pic: 'ss-m-gust', text: '羅盤失靈了，船在海上亂轉了好幾天，靠岸一打聽，竟然到了{port}港。', effect: { t: 'port', which: 'world' } },
  { id: 'ss-m-drift', pic: 'ss-m-calm', text: '夜裡錨纜鬆了，船順著海流漂出老遠，醒來一看，已經在{port}港外。', effect: { t: 'port', which: 'world' } },
  { id: 'ss-m-envoy', pic: 'ss-m-convoy', text: '遇上朝廷的使船，請您護送一程，就這麼一路送到了{port}港。', effect: { t: 'port', which: 'world' } },
  { id: 'ss-m-chase', pic: 'ss-m-against2', text: '被幾條來歷不明的船追了一路，慌不擇路，一頭躲進了{port}港。', effect: { t: 'port', which: 'world' } },
];

/**
 * A 塘報: whom it touches (a good everywhere, a good at one port, a good where it is sold, a sea, a class of goods,
 * everything, one port, the supplies, a sea's luck), which price (what ports pay `sell`, what they charge `buy`, `both`),
 * by how much (lo–hi %, signed); how long is drawn (SS_NEWS_DAYS). {good} {port} {region} {cls} in the words are drawn with it.
 */
export interface SsNewsTpl {
  id: string; head: string; text: string;
  scope: 'good' | 'port-good' | 'origin' | 'region' | 'cls' | 'all' | 'port' | 'supply' | 'luck';
  side: 'sell' | 'buy' | 'both'; lo: number; hi: number; cls?: SsClass;
}
/** How long a 塘報 stays in force: 3–12 days, drawn with it (the user 2026-12-08: 「塘報裡每個商品漲跌價格持續時間太長了
 * 3～12天隨機就行。不要影響太長時間」; 30 days each before that). */
export const SS_NEWS_DAYS: [number, number] = [3, 12];

export const SS_NEWS: SsNewsTpl[] = [
  // a good everywhere, up
  { id: 'ss-n-short1', head: '{good}各地缺貨', text: '京城的達官貴人爭著買{good}，各地的存貨都被搶空了。\n所有港口收{good}的價錢上漲 {pct}%', scope: 'good', side: 'sell', lo: 30, hi: 80 },
  { id: 'ss-n-short2', head: '{good}供不應求', text: '好幾條運{good}的船在路上遇了風暴，市面上的貨一下子少了。\n所有港口收{good}的價錢上漲 {pct}%', scope: 'good', side: 'sell', lo: 30, hi: 80 },
  { id: 'ss-n-short3', head: '各國使節爭購{good}', text: '來朝貢的各國使節都想帶{good}回去，有多少要多少。\n所有港口收{good}的價錢上漲 {pct}%', scope: 'good', side: 'sell', lo: 30, hi: 80 },
  { id: 'ss-n-short4', head: '{good}成了搶手貨', text: '不知從哪裡傳開的，說{good}能帶來好運，一時間人人都想要。\n所有港口收{good}的價錢上漲 {pct}%', scope: 'good', side: 'sell', lo: 30, hi: 80 },
  // a good everywhere, down
  { id: 'ss-n-glut1', head: '{good}大量到貨', text: '好幾支大船隊同時運來{good}，各個港口的倉庫都堆滿了。\n所有港口收{good}的價錢下跌 {pct}%', scope: 'good', side: 'sell', lo: -60, hi: -30 },
  { id: 'ss-n-glut2', head: '{good}賣不動了', text: '市面上的{good}越來越多，買的人卻越來越少。\n所有港口收{good}的價錢下跌 {pct}%', scope: 'good', side: 'sell', lo: -60, hi: -30 },
  { id: 'ss-n-glut3', head: '{good}出了假貨', text: '市面上查出一批假的{good}，買家都不敢隨便下手了。\n所有港口收{good}的價錢下跌 {pct}%', scope: 'good', side: 'sell', lo: -60, hi: -30 },
  // a good at one port
  { id: 'ss-n-port-up1', head: '{port}急缺{good}', text: '{port}的{good}賣光了，商人們出雙倍的價錢到處找貨。\n{port}收{good}的價錢上漲 {pct}%', scope: 'port-good', side: 'sell', lo: 100, hi: 200 },
  { id: 'ss-n-port-up2', head: '{port}的大戶要辦喜事', text: '{port}的一位大戶人家要辦喜事，指名要買{good}，出手很大方。\n{port}收{good}的價錢上漲 {pct}%', scope: 'port-good', side: 'sell', lo: 100, hi: 200 },
  { id: 'ss-n-port-up3', head: '{port}的倉庫失火', text: '{port}的一座倉庫失了火，燒掉的大多是{good}。\n{port}收{good}的價錢上漲 {pct}%', scope: 'port-good', side: 'sell', lo: 100, hi: 200 },
  { id: 'ss-n-port-down1', head: '{port}的{good}堆積如山', text: '好幾條船同時在{port}卸下{good}，碼頭上都快放不下了。\n{port}收{good}的價錢下跌 {pct}%', scope: 'port-good', side: 'sell', lo: -70, hi: -50 },
  { id: 'ss-n-port-down2', head: '{port}沒人要{good}了', text: '{port}最近不時興用{good}了，商人們都不肯收。\n{port}收{good}的價錢下跌 {pct}%', scope: 'port-good', side: 'sell', lo: -70, hi: -50 },
  // a good where it is sold
  { id: 'ss-n-origin-up1', head: '{good}產地歉收', text: '今年天氣不好，{good}的產量比往年少了一大截。\n買{good}的價錢上漲 {pct}%', scope: 'origin', side: 'buy', lo: 30, hi: 60 },
  { id: 'ss-n-origin-up2', head: '{good}產地加稅', text: '出產{good}的地方加了稅，賣貨的商人只好跟著漲價。\n買{good}的價錢上漲 {pct}%', scope: 'origin', side: 'buy', lo: 30, hi: 60 },
  { id: 'ss-n-origin-down1', head: '{good}產地大豐收', text: '今年風調雨順，{good}的產量比往年多了不少。\n買{good}的價錢下跌 {pct}%', scope: 'origin', side: 'buy', lo: -50, hi: -30 },
  { id: 'ss-n-origin-down2', head: '{good}產地急著出貨', text: '出產{good}的地方倉庫放滿了，商人們降價也要賣出去。\n買{good}的價錢下跌 {pct}%', scope: 'origin', side: 'buy', lo: -50, hi: -30 },
  // a sea
  { id: 'ss-n-war1', head: '{region}一帶打仗了', text: '{region}的幾個國家打了起來，商路走不通，貨物進不來也出不去。\n{region}各港口買貨、收貨的價錢都上漲 {pct}%', scope: 'region', side: 'both', lo: 20, hi: 40 },
  { id: 'ss-n-war2', head: '{region}海盜封鎖航道', text: '一大股海盜堵住了{region}的要道，敢走這條路的商船少了很多。\n{region}各港口買貨、收貨的價錢都上漲 {pct}%', scope: 'region', side: 'both', lo: 20, hi: 40 },
  { id: 'ss-n-crowd1', head: '{region}商船雲集', text: '今年去{region}做生意的船特別多，各個港口都擠滿了賣貨的人。\n{region}各港口收貨的價錢下跌 {pct}%', scope: 'region', side: 'sell', lo: -30, hi: -20 },
  { id: 'ss-n-crowd2', head: '{region}各港口壓價', text: '{region}的商人們商量好了一起壓價，外來的船只能吃虧。\n{region}各港口收貨的價錢下跌 {pct}%', scope: 'region', side: 'sell', lo: -30, hi: -20 },
  // a class of goods
  { id: 'ss-n-cls-jewel', head: '京城時興戴珠寶', text: '宮裡傳出新樣式，京城的夫人小姐都搶著買珠寶首飾。\n所有港口收珠寶類貨物的價錢上漲 {pct}%', scope: 'cls', cls: '珠寶', side: 'sell', lo: 15, hi: 30 },
  { id: 'ss-n-cls-cloth', head: '天冷了，衣料走俏', text: '今年冬天來得早，各地都在趕製冬衣，衣料很好賣。\n所有港口收衣物類貨物的價錢上漲 {pct}%', scope: 'cls', cls: '衣物', side: 'sell', lo: 15, hi: 30 },
  { id: 'ss-n-cls-food', head: '各地糧食吃緊', text: '好幾個地方鬧了災，吃的東西價錢都漲了。\n所有港口收食品類貨物的價錢上漲 {pct}%', scope: 'cls', cls: '食品', side: 'sell', lo: 15, hi: 30 },
  { id: 'ss-n-cls-work', head: '朝廷大興土木', text: '朝廷要造新船、修宮殿，到處收購材料。\n所有港口收工業類貨物的價錢上漲 {pct}%', scope: 'cls', cls: '工業', side: 'sell', lo: 15, hi: 30 },
  // everything
  { id: 'ss-n-ban', head: '朝廷整頓海上貿易', text: '朝廷派人到各個港口清查，商人們不敢多收貨，價錢都往下壓。\n所有港口收貨的價錢下跌 {pct}%', scope: 'all', side: 'sell', lo: -20, hi: -10 },
  // one port
  { id: 'ss-n-fair1', head: '{port}開市大集', text: '{port}辦起了一年一度的大集市，四面八方的買家都來了。\n{port}收貨的價錢上漲 {pct}%', scope: 'port', side: 'sell', lo: 20, hi: 40 },
  { id: 'ss-n-fair2', head: '{port}國王過壽', text: '{port}的國王要過大壽，全城採辦賀禮，什麼貨都好賣。\n{port}收貨的價錢上漲 {pct}%', scope: 'port', side: 'sell', lo: 20, hi: 40 },
  // the supplies
  { id: 'ss-n-supply', head: '今年魚米豐足', text: '沿海各地魚多糧足，港口的補給比平時便宜了一半。\n所有港口和補給島的補給價錢下跌 {pct}%', scope: 'supply', side: 'buy', lo: -50, hi: -50 },
  // a sea's luck: the encounters there one step worse / better
  { id: 'ss-n-pirates', head: '{region}海盜猖獗', text: '{region}最近海盜特別多，過往的船隻接連出事。\n在{region}遇到壞事的機會變大了', scope: 'luck', side: 'both', lo: -10, hi: -10 },
  { id: 'ss-n-navy', head: '官軍在{region}巡海', text: '朝廷的水師開到了{region}，海盜都躲了起來，海面太平了不少。\n在{region}遇到好事的機會變大了', scope: 'luck', side: 'both', lo: 10, hi: 10 },
];
