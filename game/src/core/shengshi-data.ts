/**
 * 盛世起航 · 航海圖's tables (docs/rules/39, the user 2026-11-30 / 12-02): the regions, the ports and gates by their codes
 * (editor/maker_sea.py P, the map's sea_keys), the 35 goods with their buying prices and classes, the passes.
 */

export const SS_REGIONS = ['南洋', '西洋', '西域', '東非', '回程'] as const;
export type SsRegion = typeof SS_REGIONS[number];

/** The stations: ports (with 南京 'NJ'), gates, the 補給島 'BJ'. */
export const SS_PORTS: Record<string, { name: string; region: SsRegion }> = {
  NJ: { name: '南京', region: '南洋' }, NB: { name: '寧波', region: '南洋' }, RQ: { name: '琉球', region: '南洋' }, QZ: { name: '泉州', region: '南洋' },
  GZ: { name: '廣州', region: '南洋' }, AN: { name: '安南', region: '南洋' }, ZC: { name: '占城', region: '南洋' }, ZL: { name: '真臘', region: '南洋' },
  XL: { name: '暹羅', region: '南洋' }, MJ: { name: '滿剌加', region: '南洋' },
  SM: { name: '蘇門答剌', region: '西洋' }, BG: { name: '榜葛剌', region: '西洋' }, XS: { name: '錫蘭山', region: '西洋' }, KZ: { name: '柯枝', region: '西洋' },
  LD: { name: '溜山', region: '西洋' }, GL: { name: '古里', region: '西洋' },
  HL: { name: '忽魯謨斯', region: '西域' }, SW: { name: '沙里灣泥', region: '西域' }, ZF: { name: '祖法兒', region: '西域' }, LA: { name: '剌撒', region: '西域' },
  AD: { name: '阿丹', region: '西域' }, TF: { name: '天方', region: '西域' },
  MG: { name: '木骨都束', region: '東非' }, BL: { name: '卜剌哇', region: '東非' }, ZB: { name: '竹步', region: '東非' }, ML: { name: '麻林', region: '東非' },
  BR: { name: '比剌', region: '東非' }, SN: { name: '孫剌', region: '東非' },
  ZW: { name: '爪哇', region: '回程' }, BN: { name: '渤泥', region: '回程' }, SL: { name: '蘇祿', region: '回程' }, LS: { name: '呂宋', region: '回程' },
  DY: { name: '大員', region: '回程' }, CQ: { name: '長崎', region: '回程' },
};
export const SS_ISLE = 'BJ';
export const SS_HOME = 'NJ';
/** 麻林: a ship must have been there to pass 長崎關 home (docs/rules/39 §4). */
export const SS_FAR_PORT = 'ML';

/**
 * The gates: the region each opens (both of a region's gates open together — the user 2026-12-02: one player's pass
 * opens it for everyone); 長崎關 'G5' is checked ship by ship (聲望, five kinds of goods aboard, been to 麻林).
 */
export const SS_GATES: Record<string, { name: string; opens: SsRegion | 'home' }> = {
  G1: { name: '西洋關', opens: '西洋' }, G2: { name: '西域關', opens: '西域' }, G2b: { name: '西域關', opens: '西域' },
  G3: { name: '東非關', opens: '東非' }, G4: { name: '東非關', opens: '東非' }, G5: { name: '長崎關', opens: 'home' },
};

/**
 * The passes (docs/rules/39 §4; the user 2026-12-02: bought on the gate itself, money paid, 聲望 only checked — 「不是用聲望值買，
 * 而是判斷聲望值達沒達到一定解鎖級別」). `before`: the region lit whole when it opens. The levels: the user 2026-12-07,
 * 「西洋 40聲望 加15萬 西域80聲望 加30。東非 240 50 回程 500 5特產」 (they were 30 / 80 / 150 / 300).
 */
export const SS_PASSES: Record<'西洋' | '西域' | '東非', { price: number; rep: number; before: SsRegion }> = {
  西洋: { price: 150000, rep: 40, before: '南洋' },
  西域: { price: 300000, rep: 80, before: '西洋' },
  東非: { price: 500000, rep: 240, before: '西域' },
};
/** 長崎關 home (docs/rules/39 §4): 聲望, kinds of goods aboard (a box each at least). */
export const SS_HOME_REP = 500;
export const SS_HOME_KINDS = 5;
/** 長崎關 asks for 總資產 too (Game.wealth) — the user 2026-12-07: 「最後的長崎關除了要聲望 還要有100萬總資產才行」. */
export const SS_HOME_WEALTH = 1000000;
/** The most 聲望 money buys at a check of `level`: SS_REP_CASH_MAX at 長崎關, nothing at a pass. */
export function ssRepCashCap(level: number): number { return level >= SS_HOME_REP ? SS_REP_CASH_MAX : 0; }
/** The first to open a region (the user 2026-12-02): 聲望 (+100 then; the user 2026-12-07: 「第一個打開海域的 聲望改為+50」), and there buys 10 % cheaper and sells 10 % dearer, the whole game. */
export const SS_FIRST_REP = 50;
export const SS_FIRST_BUY = 0.9;
export const SS_FIRST_SELL = 1.1;
/** 全速前進 (the sail's top level): 3 dice × a random 1–1.5, rounded up. */
export const SS_FULL_SPEED = [1, 1.5] as const;

export type SsClass = '珠寶' | '衣物' | '食品' | '工業';
export interface SsGood { name: string; price: number; cls: SsClass; region: SsRegion; rare?: boolean }

/** The 35 goods (docs/rules/39 §2, v5): buying price a box, class, the region they come from. 南京's two are fixed there. */
export const SS_GOODS: SsGood[] = [
  // 南洋 (雲錦 and 青花瓷 always 南京's)
  { name: '茶葉', price: 1200, cls: '食品', region: '南洋' }, { name: '白糖', price: 1500, cls: '食品', region: '南洋' },
  { name: '鐵器', price: 1900, cls: '工業', region: '南洋' }, { name: '葛布', price: 2600, cls: '衣物', region: '南洋' },
  { name: '錫', price: 3400, cls: '工業', region: '南洋' }, { name: '瑪瑙', price: 4600, cls: '珠寶', region: '南洋' },
  { name: '湖絲', price: 6200, cls: '衣物', region: '南洋' }, { name: '翡翠', price: 8800, cls: '珠寶', region: '南洋' },
  { name: '燕窩', price: 14000, cls: '食品', region: '南洋' },
  { name: '青花瓷', price: 19000, cls: '工業', region: '南洋' }, { name: '雲錦', price: 24000, cls: '衣物', region: '南洋' },
  // 西洋
  { name: '椰索', price: 800, cls: '工業', region: '西洋' }, { name: '棉布', price: 2200, cls: '衣物', region: '西洋' },
  { name: '胡椒', price: 3800, cls: '食品', region: '西洋' }, { name: '細布', price: 7400, cls: '衣物', region: '西洋' },
  { name: '龍涎香', price: 27000, cls: '珠寶', region: '西洋' }, { name: '寶石', price: 30000, cls: '珠寶', region: '西洋' },
  // 西域
  { name: '椰棗', price: 1400, cls: '食品', region: '西域' }, { name: '鑌鐵', price: 2800, cls: '工業', region: '西域' },
  { name: '毛毯', price: 5800, cls: '衣物', region: '西域' }, { name: '珊瑚', price: 9600, cls: '珠寶', region: '西域' },
  { name: '葡萄酒', price: 16000, cls: '食品', region: '西域' }, { name: '珍珠', price: 25000, cls: '珠寶', region: '西域' },
  // 東非
  { name: '豹皮', price: 1700, cls: '衣物', region: '東非' }, { name: '蜂蜜', price: 4400, cls: '食品', region: '東非' },
  { name: '紅銅', price: 8200, cls: '工業', region: '東非' }, { name: '象牙', price: 18000, cls: '珠寶', region: '東非' },
  { name: '烏木', price: 22000, cls: '工業', region: '東非' }, { name: '麒麟', price: 50000, cls: '珠寶', region: '東非', rare: true },
  // 回程
  { name: '鹿皮', price: 1000, cls: '衣物', region: '回程' }, { name: '海參', price: 2900, cls: '食品', region: '回程' },
  { name: '倭刀', price: 5200, cls: '工業', region: '回程' }, { name: '蕉布', price: 6800, cls: '衣物', region: '回程' },
  { name: '魚翅', price: 12000, cls: '食品', region: '回程' }, { name: '白銀', price: 21000, cls: '珠寶', region: '回程' },
];
export const SS_HOME_GOODS = ['青花瓷', '雲錦'];
/** Each port's own goods, for good (editor/maker_sea.py GOODS; the user 2026-12-02: 「定好以後就固定住了」). */
export const SS_PORT_OWN: Record<string, string[]> = {
  NJ: ['雲錦', '青花瓷'], NB: ['湖絲'], RQ: ['白糖'], QZ: ['茶葉'], GZ: ['鐵器'], AN: ['葛布'], ZC: ['燕窩'], ZL: ['瑪瑙'], XL: ['翡翠'], MJ: ['錫'],
  SM: ['胡椒'], BG: ['細布'], XS: ['龍涎香'], KZ: ['寶石'], LD: ['椰索'], GL: ['棉布'],
  HL: ['珍珠'], SW: ['椰棗'], ZF: ['鑌鐵'], LA: ['葡萄酒'], AD: ['珊瑚'], TF: ['毛毯'],
  MG: ['象牙'], BL: ['紅銅'], ZB: ['豹皮'], ML: ['麒麟'], BR: ['蜂蜜'], SN: ['烏木'],
  ZW: ['海參'], BN: ['魚翅'], SL: ['蕉布'], LS: ['白銀'], DY: ['鹿皮'], CQ: ['倭刀'],
};

/** The ship (docs/rules/39 §3). */
export const SS_HOLD = 10;
export const SS_SUPPLY_PRICE = 1000;
/** A ship short of money for a payment sells its cargo on the spot at this share of the list price, before bankruptcy (the user 2026-12-06). */
export const SS_DUMP = 0.5;
/** The sea yards' upgrades (docs/rules/39 §3), one level at a time: the hold's boxes, the sail's factor on the die, 媽祖像's odds. */
export const SS_YARD = {
  hold: { name: '貨倉', levels: [{ v: 15, price: 50000 }, { v: 20, price: 120000 }, { v: 30, price: 250000 }] },
  // (the user 2026-12-02: more dice, not × the points — 1★ up to 2 dice, 2★ up to 3, 3★ + 全速前進: 3 dice × 1–1.5)
  sail: { name: '帆', levels: [{ v: 2, price: 60000 }, { v: 3, price: 150000 }, { v: 3, price: 300000 }] },
  mazu: { name: '媽祖像', levels: [{ v: 5, price: 50000 }, { v: 6, price: 120000 }, { v: 7, price: 250000 }] },
} as const;
export type SsUpgrade = keyof typeof SS_YARD;
/** What each upgrade does (the yard's rows). */
export const SS_YARD_ABOUT: Record<SsUpgrade, string> = {
  hold: '加大貨倉，多裝幾箱貨和補給。',
  sail: '換更大的帆，可以多擲骰子；最高級多一個「全速前進」開關，3 顆骰子再乘 1～1.5 倍。',
  mazu: '在船頭供奉媽祖像，海上遭遇選擇時，好結果的機會更大。',
};
/**
 * A port's stock (the user 2026-12-02): every good at most 20 boxes there, the same for everyone, filled again day by day
 * over 15 days; 麒麟 one, over 30.
 */
/**
 * The neighbours' goods each port also sells, and their markup there — drawn once from the nearest ports and kept for
 * good (the user 2026-12-02: 「每個港口放 4 種可販賣的商品，本港口的特產最便宜，周邊隨機地區的商品選三個…定好以後就固定住了」
 * 「加價 10%～30%」; 南京 two of its own and two more).
 */
export const SS_PORT_EXTRAS: Record<string, [string, number][]> = {
  NJ: [['鐵器', 1.25], ['茶葉', 1.30]],
  NB: [['茶葉', 1.30], ['青花瓷', 1.25], ['倭刀', 1.15]],
  RQ: [['雲錦', 1.25], ['湖絲', 1.15], ['燕窩', 1.25]],
  QZ: [['鐵器', 1.25], ['燕窩', 1.25], ['葛布', 1.20]],
  GZ: [['燕窩', 1.10], ['葛布', 1.25], ['湖絲', 1.15]],
  AN: [['燕窩', 1.30], ['瑪瑙', 1.20], ['茶葉', 1.20]],
  ZC: [['葛布', 1.10], ['鐵器', 1.15], ['翡翠', 1.30]],
  ZL: [['翡翠', 1.20], ['燕窩', 1.15], ['錫', 1.15]],
  XL: [['瑪瑙', 1.20], ['燕窩', 1.30], ['葛布', 1.20]],
  MJ: [['瑪瑙', 1.25], ['燕窩', 1.25], ['胡椒', 1.20]],
  SM: [['椰索', 1.25], ['龍涎香', 1.20], ['細布', 1.10]],
  BG: [['椰索', 1.15], ['錫', 1.15], ['胡椒', 1.15]],
  XS: [['胡椒', 1.20], ['寶石', 1.15], ['細布', 1.25]],
  KZ: [['龍涎香', 1.30], ['胡椒', 1.25], ['椰索', 1.30]],
  LD: [['細布', 1.25], ['龍涎香', 1.10], ['寶石', 1.15]],
  GL: [['珍珠', 1.20], ['寶石', 1.25], ['鑌鐵', 1.10]],
  HL: [['葡萄酒', 1.10], ['棉布', 1.25], ['寶石', 1.20]],
  SW: [['鑌鐵', 1.20], ['珊瑚', 1.20], ['珍珠', 1.10]],
  ZF: [['椰棗', 1.25], ['珍珠', 1.20], ['棉布', 1.15]],
  LA: [['象牙', 1.30], ['珊瑚', 1.20], ['椰棗', 1.15]],
  AD: [['象牙', 1.20], ['鑌鐵', 1.20], ['葡萄酒', 1.25]],
  TF: [['葡萄酒', 1.25], ['豹皮', 1.30], ['鑌鐵', 1.15]],
  MG: [['毛毯', 1.15], ['豹皮', 1.25], ['紅銅', 1.30]],
  BL: [['蜂蜜', 1.20], ['珊瑚', 1.25], ['豹皮', 1.25]],
  ZB: [['象牙', 1.20], ['紅銅', 1.15], ['蜂蜜', 1.15]],
  ML: [['烏木', 1.10], ['紅銅', 1.15], ['豹皮', 1.15]],
  BR: [['紅銅', 1.15], ['象牙', 1.25], ['豹皮', 1.25]],
  SN: [['蜂蜜', 1.25], ['豹皮', 1.20], ['紅銅', 1.15]],
  ZW: [['白銀', 1.15], ['蕉布', 1.15], ['鹿皮', 1.20]],
  BN: [['鹿皮', 1.20], ['倭刀', 1.15], ['白銀', 1.20]],
  SL: [['鹿皮', 1.25], ['海參', 1.20], ['魚翅', 1.20]],
  LS: [['蕉布', 1.15], ['鹿皮', 1.25], ['魚翅', 1.20]],
  DY: [['倭刀', 1.15], ['海參', 1.30], ['白銀', 1.30]],
  CQ: [['魚翅', 1.30], ['鹿皮', 1.10], ['青花瓷', 1.25]],
};
/** What a port pays for a good it sells itself (its own, or a neighbour's it sells): half the base price (the user 2026-12-02:
 * 「本港自己產的也可以收，價格低一半不就行了嗎？…想騰出船艙，你不讓他賣怎麼可以呢？」) — always a loss, never a way to trade. */
export const SS_OWN_BUYBACK = 0.5;
export const SS_STOCK = 20;
export const SS_RESTOCK_DAYS = 15;
export const SS_RARE_DAYS = 30;


/** 買賣衝擊 (docs/rules/39 §2): a box moves that port's price of that good 3 %, the region's other goods of its class 1 %, at most ±60 %, back in 7 days. */
export const SS_IMPACT_PORT = 0.03;
export const SS_IMPACT_CLASS = 0.01;
export const SS_IMPACT_CAP = 0.6;
export const SS_IMPACT_DAYS = 7;
/** A port's buying multiplier per good (0.8–2.5 a game), the monthly market (0.8–1.2), the final clamp on the base price. */
export const SS_MULT = [0.8, 2.5] as const;
export const SS_MONTHLY = [0.8, 1.2] as const;
export const SS_CLAMP = [0.3, 5] as const;
/**
 * 聲望 bought (docs/rules/39 §10): 10,000 a point — only at 長崎關, 100 points at most (the user 2026-12-07: 「花錢買聲望 最多只能買100。
 * 而且只有最後一個長崎關可以花錢買聲望 其他的都不行」, and 「真花錢買啊」: the money is paid, not only counted as it was).
 */
export const SS_REP_CASH = 10000;
export const SS_REP_CASH_MAX = 100;

/**
 * Each good's story in its time (the user 2026-12-02: 「每一個特產都要有自己的圖片和在那個時代的詳細說明，提供科普性」),
 * shown on the trade screen. Never a port's name as the seller: the goods are dealt to a region's ports anew each game.
 */
export const SS_ABOUT: Record<string, string> = {
  茶葉: '明太祖洪武二十四年（1391）下詔罷造龍團餅茶，改進散茶，從此泡飲散茶成了主流。福建、浙江的茶葉隨商船遠銷琉球與南洋。',
  白糖: '明代福建、廣東以甘蔗熬糖，《天工開物》記載用黃泥水淋去糖蜜，得到潔白的「白糖」。白糖是銷往南洋與日本的熱門貨。',
  鐵器: '廣東佛山的鑄鐵鍋聞名四方，又薄又耐用。南洋各國不會鑄這樣的鍋，一口中國鐵鍋往往能換到不少香料。',
  葛布: '用葛藤的纖維織成的布，輕薄透氣，是嶺南人夏天的好衣料。廣東雷州出產的葛布在明代最負盛名。',
  錫: '馬來半島一帶盛產錫。據隨鄭和出使的馬歡在《瀛涯勝覽》中記載，滿剌加用「花錫」鑄成小塊當錢使用。',
  瑪瑙: '瑪瑙是帶有一圈圈色紋的玉髓，經打磨後光潤美麗。明代多用來做珠串、帶扣和小器皿。',
  湖絲: '浙江湖州一帶出產的生絲，色白、絲長、韌性好，明代號稱「湖絲甲天下」。運到日本和南洋，往往能賣出好幾倍的價錢。',
  翡翠: '翡翠是緬甸北部出產的硬玉，明代經雲南騰衝的邊境貿易少量流入中國。到了清代，翡翠才在中國大為流行。',
  燕窩: '燕窩是南洋金絲燕用唾液在岩洞裡築成的巢。明代已把燕窩當作名貴補品，相傳是鄭和下西洋時帶回來的。',
  青花瓷: '景德鎮的青花瓷以白底藍花聞名，明代宣德年間的青花最受推崇。燒製時用的「蘇麻離青」鈷料就來自西亞，正是海上貿易的成果。',
  雲錦: '南京雲錦是元、明、清三代皇家專用的織錦，紋樣像天上的雲霞，有「寸錦寸金」的說法。明代在南京設有官營的織染局。',
  椰索: '用椰子殼的纖維搓成的繩子，耐海水浸泡。印度洋的船常用椰索縫合船板、做纜繩。《瀛涯勝覽》記載溜山國出產椰索。',
  棉布: '印度是棉布的故鄉，古里、榜葛剌一帶織出各色棉布，經海路賣到世界各地。',
  胡椒: '蘇門答剌和印度西南岸盛產胡椒。明初大量輸入胡椒，朝廷甚至曾用胡椒、蘇木折算官員的俸祿。',
  細布: '榜葛剌（今孟加拉）織的細布薄得像紗，一整匹能從戒指中穿過，就是後來所說的「平紋細布」。',
  龍涎香: '龍涎香是抹香鯨腸道的分泌物，排出後在海上漂浮多年才凝結成塊，溜山和阿拉伯海岸都能拾到。它是名貴的香料，價錢比黃金還高。',
  寶石: '錫蘭山（今斯里蘭卡）以紅寶石、藍寶石聞名，被稱作「寶石之島」。鄭和船隊曾在那裡交易寶石。',
  椰棗: '椰棗是西亞沙漠綠洲的果實，糖分很高、耐放，是阿拉伯人的主食之一，也很適合當航海的乾糧。',
  鑌鐵: '鑌鐵是西亞、波斯一帶的花紋鋼，刀身上有流水般的紋路，鋒利無比，就是後世說的「大馬士革鋼」。',
  毛毯: '波斯和忽魯謨斯一帶用羊毛手工織成的地毯，花紋繁複、顏色鮮豔，一張大毯要織上好幾個月。',
  珊瑚: '紅海出產紅珊瑚。明代的官帽頂子和首飾以紅珊瑚為貴，《瀛涯勝覽》記載阿丹國有珊瑚出售。',
  葡萄酒: '波斯和西域盛產葡萄，用葡萄釀酒已有幾千年的歷史。在明代人眼裡，葡萄酒是來自西域的珍品。',
  珍珠: '波斯灣的忽魯謨斯一帶是著名的採珠場，採珠人憋氣潛入海底撈取珠貝，十分危險。',
  豹皮: '東非草原有豹，豹皮是貴族喜愛的裝飾品。東非港口的商人常用獸皮換取中國瓷器和印度布匹。',
  蜂蜜: '東非人把挖空的樹幹或樹皮筒掛在樹上養蜂。蜂蜜和蜂蠟都是當地重要的貿易品。',
  紅銅: '非洲內陸出產銅，人們把它鑄成條狀或十字形的銅錠，順著商路運到東非海岸再轉賣出去。',
  象牙: '東非是象牙的主要出口地，象牙經印度洋運到印度和中國，雕成精美的器物和擺件。',
  烏木: '烏木是東非和印度出產的黑色硬木，又重又硬，放進水裡會沉下去，常用來做傢俱、筷子和樂器。',
  麒麟: '「麒麟」其實就是長頸鹿。永樂十二年（1414）榜葛剌的使臣把長頸鹿獻給明朝，朝廷把牠當作祥瑞的麒麟；第二年麻林國也來進貢。',
  鹿皮: '台灣盛產梅花鹿，原住民獵鹿取皮。鹿皮在日本很受歡迎，被用來做武士的甲冑和皮具。',
  海參: '南洋和蘇祿海一帶出產海參，曬乾後運到中國，是宴席上的珍貴食材。',
  倭刀: '日本刀以鋒利精良著稱。明代與日本的勘合貿易中，刀劍是日本輸往中國的大宗商品，一次多達好幾萬把。',
  蕉布: '琉球人用芭蕉莖的纖維織布，輕薄涼爽。蕉布是琉球進貢明朝的特產之一。',
  魚翅: '魚翅就是曬乾的鯊魚鰭。明代開始把魚翅當作宴席上的珍饈，南洋和渤泥一帶都有出產。',
  白銀: '明代中後期白銀成了主要貨幣。日本石見銀山的白銀，以及經呂宋轉運的美洲白銀，大量流入中國。',
};

/**
 * 行會's route quests (docs/rules/38 §9; the user 2026-11-30): one at a time, handed in at any 行會. By star: the days given,
 * the 聲望 earned (and lost on giving up or running out of time), the reward (random, in 1,000s), how often it is drawn.
 */
/** 行會 quests a ship may hold at once (the user 2026-12-07: 「可以同時接三個任務」). */
export const SS_QUESTS_MAX = 3;
export const SS_QUEST_STARS = [
  { days: 30, rep: 5, reward: [1000, 5000], odds: 50 },
  { days: 60, rep: 10, reward: [5000, 20000], odds: 35 },
  { days: 90, rep: 20, reward: [20000, 50000], odds: 15 },
] as const;
/**
 * 採購 (kind 'cargo': boxes bought and handed in at a 行會, their cost paid back; the user 2026-12-08: 「行會按照原價回收貨物
 * 但給高賞金和高聲望」): its reward and 聲望 as multiples of the star's.
 */
export const SS_BUY_QUEST = { reward: 2, rep: 1.5 } as const;
/**
 * 運貨 (kind 'haul'; the user 2026-12-08: the 行會 puts its boxes aboard, to be carried to a port): a box of the 行會's
 * missing when the quest is given up or runs out of time is paid at this many times its list price.
 */
export const SS_HAUL_FINE = 2;
/**
 * The cards and tools that do something at sea NOW (天使卡, 嫁禍卡, 免費卡, 免罪卡 — shengshi.ts strike / ward): what goes
 * aboard at the dock (the rest is paid back in 點券) and all a 道具店 at sea sells, at the original prices (the user
 * 2026-12-06: 「海上道具店不用加倍賣，就是按原價賣」). The lists grow as the sea's own cards and tools are made
 * (docs/rules/38 §6).
 */
export const SS_SEA_CARDS: readonly number[] = [6, 7, 9, 12, 13, 14, 17, 19, 20, 21, 24, 25, 28, 30];
/**
 * 改建卡 / 拆除卡 / 查封卡 at sea work on what a 村長 built on his village (the user 2026-12-08: 「改建卡我們保留吧。可以改建
 * 這個商業用地的建的東西。拆除卡我們也可以保留，可以拆那個等級。購地卡就不要有了，購地卡太變態了」, 「查封卡也可以保留…度假村什麼的，
 * 這些已經建好的都可以查封」). 查封: the building does no business for this many days.
 */
export const SS_SEAL_DAYS = 5;
/** 紅卡 / 黑卡 at sea: the goods named sell this many % dearer / cheaper at the next port each ship enters (docs/rules/38 §六). */
export const SS_CARD_PCT = 10;
export const SS_SEA_TOOLS: readonly number[] = [1, 2, 3, 4, 7, 8, 11];   // (11 傳送機: not on the sea's shelves — brought out of the city; no 核子飛彈: the user 2026-12-06)
/** A tool's own price in the sea's 道具店 (the user 2026-12-06: 「飛彈價格改成兩百，在海上只在海上」); the others as in the original. Sold back at 90 % of the original price. */
export const SS_TOOL_PRICE: Readonly<Record<number, number>> = { 7: 200 };
/**
 * Blown up at sea (the user 2026-12-08: 「地雷 定時炸彈 會隨機炸丟20%～50%總貨倉格子的貨或是補給。飛彈會隨機炸丟40%～70%總貨倉格子的
 * 貨或補給 並有50%概率某一項升級降一級」; before that 1–5 / 5–10 boxes and one time in ten): `small` and `missile` are
 * percentages of the ship's whole hold — that many squares' load goes, boxes of cargo and 補給 alike, drawn at random
 * among what is aboard; a 飛彈 also takes, `partPct` times in a hundred, one level of ONE upgraded part of the ship
 * (drawn among the hold, the sail and the 媽祖像 that were upgraded; nothing upgraded: only the load).
 */
export const SS_BLAST = { small: [20, 50], missile: [40, 70], partPct: 50 } as const;
/**
 * 地獄's computers like their 飛彈 (the user 2026-12-08: 「地獄難度的電腦 比較喜歡用飛彈」): at a 道具店 they buy them first,
 * up to `keep` aboard; they fire one whenever a rival ship carrying `load` squares or more (boxes and 補給) lies out of
 * the clouds, further than `clear` px from their own ship — the fullest ship first.
 */
export const SS_AI_MISSILE = { keep: 2, load: 6, clear: 120 } as const;
/** The ports the 錢莊 and the 道具店 at sea belong to (docs/rules/39: each two squares before its port; where a lane's two ends are as near, this says which). */
export const SS_BANK_PORTS: readonly string[] = ['QZ', 'GL', 'AD', 'LS'];
export const SS_SHOP_PORTS: readonly string[] = ['NB', 'ZC', 'XL', 'SM', 'XS', 'ZF', 'SW', 'MG', 'BN', 'DY'];


// ---------------------------------------------------------------- the ships that roam the sea (docs/rules/38 §七)

/** The roaming ships' kinds; 'west' is the 西洋帆船 of the easter egg (on the board it looks like one of the others). */
export type SsRoamKind = 'zhenghe' | 'trader' | 'supply' | 'tribute' | 'pilot' | 'chen' | 'pirate' | 'cheat' | 'plague' | 'west';
export const SS_ROAM: Record<SsRoamKind, { name: string; tone: 'good' | 'bad' | 'odd'; about: string }> = {
  zhenghe: { name: '鄭和寶船', tone: 'good', about: '跟著你 10 回合，這期間遭遇全部是好結果' },
  trader: { name: '番商船', tone: 'odd', about: '告訴你船上的貨在哪個港口最好賣——消息有真有假' },
  supply: { name: '補給船', tone: 'good', about: '免費把貨倉的空位補滿補給' },
  tribute: { name: '朝貢船', tone: 'good', about: '送 1～2 箱特產' },
  pilot: { name: '引水船', tone: 'good', about: '送一張卡片或一個道具' },
  chen: { name: '海盜王陳祖義', tone: 'bad', about: '跟著你 10 回合，這期間遭遇全部是壞結果' },
  pirate: { name: '海盜小船', tone: 'bad', about: '搶走現金的 1%～5%，或者一張卡片、一個道具' },
  cheat: { name: '奸商船', tone: 'bad', about: '用不值錢的貨換走 1～2 箱特產' },
  plague: { name: '瘟船', tone: 'bad', about: '跟著你 10 回合，每回合多耗 1 份補給' },
  west: { name: '神秘的西洋帆船', tone: 'good', about: '送下一片海域的通關文書' },
};
/** Eight a game (the user 2026-11-30): these six always, one of each pair drawn; the 西洋帆船 besides. */
export const SS_ROAM_ALWAYS: readonly SsRoamKind[] = ['zhenghe', 'trader', 'supply', 'chen', 'pirate', 'pirate'];
export const SS_ROAM_EITHER: readonly (readonly [SsRoamKind, SsRoamKind])[] = [['tribute', 'pilot'], ['cheat', 'plague']];
/** Those that follow a ship, and for how many of its turns; squares a day; a 番商's word is true this often (%). */
export const SS_ROAM_FOLLOW: readonly SsRoamKind[] = ['zhenghe', 'chen', 'plague'];
export const SS_ROAM_TURNS = 10;
export const SS_ROAM_STEPS = [1, 6] as const;
export const SS_ROAM_TRUE = 60;
/** The 西洋帆船 with every sea already open: 聲望 instead of a pass. */
export const SS_ROAM_WEST_REP = 30;
/** The tools an 引水船 may hand over. */
export const SS_ROAM_TOOLS: readonly number[] = [1, 2, 3, 4, 8];

// ---------------------------------------------------------------- the four mini-games at sea (docs/rules/38 §八, 39 §七)

/** 牽星定位, 掌舵過礁, 炮打海盜船, 記旗號: a 小遊戲 square draws one of them. */
export type SsGameKind = 'star' | 'helm' | 'cannon' | 'flags';
export const SS_GAMES: readonly SsGameKind[] = ['star', 'helm', 'cannon', 'flags'];
export const SS_GAME_NAME: Record<SsGameKind, string> = { star: '牽星定位', helm: '掌舵過礁', cannon: '炮打海盜船', flags: '記旗號' };
/** 牽星定位: three sightings, 10–100 點券 by how near the line they stop (in tens). */
export const SS_STAR = { tries: 3, min: 10, max: 100 } as const;
/** 掌舵過礁: 20 seconds; 1,000 (× the price index) for every 2 seconds held out. */
export const SS_HELM = { secs: 20, every: 2, per: 1000 } as const;
/** 炮打海盜船: three shots, 3,000 (× the price index) a hit; all three sink it: 聲望 +3. */
export const SS_CANNON = { shots: 3, per: 3000, rep: 3 } as const;
/**
 * 記旗號 (the user 2026-12-07: 「太簡單了 改成8面旗，第一次就閃5面旗 然後每次加兩面 一共五輪就行」): eight flags, five rounds —
 * 5, 7, 9, 11, 13 flags (the string grows by `step`); 20 點券 a round read back (100 for all five, as before).
 */
export const SS_FLAGS = { rounds: 5, per: 20, first: 5, step: 2, kinds: 8 } as const;
/**
 * A computer's chance (%) to clear a mini-game outright by its level (簡單, 中級, 困難, 地獄) — the user 2026-12-06:
 * 「初級AI所有小遊戲通關概率10% 中20% 高25% 地獄30%」. Cleared: 100 點券 at the stars, 20 seconds at the helm, three hits,
 * five rounds of flags. (A human's games are tuned so that an ordinary hand clears about 30 %: ss-games-logic.test.ts.)
 */
export const SS_GAME_CLEAR = [10, 20, 25, 30] as const;
/** The full score of each game. */
export const SS_GAME_FULL: Record<SsGameKind, number> = { star: SS_STAR.max, helm: SS_HELM.secs, cannon: SS_CANNON.shots, flags: SS_FLAGS.rounds };
/**
 * A computer's score when it does NOT clear the game, by its level: between two numbers, drawn fairly from the game's
 * dice (no screen is played) — 牽星 點券, seconds at the helm, hits, rounds of flags.
 */
export const SS_GAME_AI = {
  star: [[10, 50], [20, 60], [30, 80], [40, 90]],
  helm: [[4, 12], [6, 15], [8, 18], [10, 19]],
  cannon: [[0, 1], [0, 2], [1, 2], [1, 2]],
  flags: [[0, 2], [1, 2], [1, 3], [2, 4]],
} as const;

// ---------------------------------------------------------------- 村莊建設 (docs/rules/39 §9 之二; the user 2026-12-07)

/**
 * A village's 村長 (who found its 發現物) may build it up, as a large plot (the user 2026-12-07: 「各村莊，我們就可以變成大型用地
 * 一樣了…可以把村莊建設成度假村還購物中心還是客運中心」 — named 船商渡口 the same day): one of three, three levels.
 */
export type SsVillageKind = 'resort' | 'mall' | 'coach';
/** `icon`: its picture (maker/sea-ui/icon-<icon>.webp), on the 村長's buttons and the map's tag. */
export const SS_VILLAGE_KINDS: Record<SsVillageKind, { name: string; about: string; icon: string }> = {
  resort: { name: '度假村', icon: 'resort', about: '別人停上來就得住下：住宿費 × 天數，住幾天停幾天' },
  mall: { name: '購物中心', icon: 'mall', about: '別人停上來就得消費：消費額 × 倍數，送他一箱這片海的特產' },
  coach: { name: '船商渡口', icon: 'ferry', about: '別人停上來必須選一個港口付錢坐船過去，按格數收費，只收現金；村長自己免費，坐不坐隨意' },
};
/** 村長's 聲望 (the user 2026-12-07: 「占領一個村莊 成為村長 聲望加10 升級到頂一個村莊 聲望加10 每升級一次 不加聲望」): chosen 村長, and the village built to level 3. */
export const SS_VILLAGE_HEAD_REP = 10;
export const SS_VILLAGE_TOP_REP = 10;
/**
 * What a level costs the 村長, in 補給 (the user 2026-12-07, the evening: 「建設村莊應該用補給建設。一級耗費2個補給 二級 耗費3個補給
 * 3級用5個補給」; it was 30,000 / 60,000 / 100,000 in cash): to build (level 1), then to level 2 and 3.
 */
export const SS_VILLAGE_BUILD = [2, 3, 5] as const;
/**
 * …and what taking a village from its 村長 costs anyone who stops on it, in 補給, by its level 0–3 (the user: 「所有玩家都有資格搶奪村莊。
 * 0級的話5個補給 1級的話 8個補給 2級的話 12個補給 3級的話 18個補給可以把村長資格搶過來」). What is built stays.
 */
export const SS_VILLAGE_SEIZE = [5, 8, 12, 18] as const;
/**
 * 度假村: a day's 住宿費 by level (× the hotel wheel's 1–4 days; the guest sits those days out, the first being today).
 * The user 2026-12-08: 「度假村 價格有點高 一級 1000乘天數 二級3000乘天數 三級 5000乘天數」 (it was 3000 / 6000 / 10000).
 */
export const SS_RESORT_FEE = [1000, 3000, 5000] as const;
/**
 * 購物中心: the 消費 by level (× the shopping wheel's 1–6), a box of the sea's goods thrown in. The user 2026-12-08:
 * 「購物中心 一級 1000乘消費倍數 二級 3000乘消費倍數 三級 6000乘消費倍數」 (it was 2000 / 4000 / 6000).
 */
export const SS_MALL_FEE = [1000, 3000, 6000] as const;
/**
 * 船商渡口 (the user 2026-12-07 named it, first called 客運中心): the fare a square of the way to the port, by level (the user 2026-12-07: 「一級 200*格數 二級 250*格數 3級 300*格數」, then, seeing how far it sails, 「300 500 800吧」)
 * — level 1 sails to its own sea's ports, 2 to the seas beside it too, 3 to every sea; cash only.
 */
export const SS_COACH_FEE = [300, 500, 800] as const;
