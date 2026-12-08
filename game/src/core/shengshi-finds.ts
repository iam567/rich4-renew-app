/**
 * 盛世起航 · the 41 發現物, one fixed per coastal village (editor/sea_discoveries.py, docs/rules/40; the user 2026-11-30:
 * what really is in that place, each with its 科普 — learning is the point). `id` is the village's number (Board.seaKeys
 * 'V<id>'), also its picture's (maker/discoveries/<id>.webp, tools/tycoon-art/sea_discoveries_art.py).
 */
export type SsGrade = 'D' | 'C' | 'B' | 'A' | 'S';
export type SsFindKind = '珍禽異獸' | '自然奇觀' | '名勝古跡' | '奇花異寶';
export interface SsDiscovery { id: number; grade: SsGrade; name: string; kind: SsFindKind; region: string; about: string }
export const SS_DISCOVERIES: SsDiscovery[] = [
  { id: 0, grade: 'C', name: '湄洲島媽祖廟', kind: '名勝古跡', region: '南洋', about: '媽祖本名林默，北宋時福建莆田湄洲島人，後來被沿海漁民、船員奉為海上保護神；鄭和每次下西洋前後都祭拜媽祖。' },
  { id: 1, grade: 'B', name: '黑潮', kind: '自然奇觀', region: '南洋', about: '北太平洋最強的暖流，從菲律賓以東北上，經臺灣東邊流向日本；海水深藍發黑，所以叫黑潮，是世界第二大洋流。' },
  { id: 2, grade: 'D', name: '中華鱟', kind: '珍禽異獸', region: '南洋', about: '四億多年前就有的「活化石」，血是藍色的（含銅），能用來檢測藥品、疫苗有沒有被細菌汙染。' },
  { id: 3, grade: 'C', name: '儒艮', kind: '珍禽異獸', region: '南洋', about: '只吃海草的海洋哺乳動物，「美人魚」傳說的原型之一；中國海南、廣西沿海以前有，現在已經很難見到了。' },
  { id: 4, grade: 'B', name: '下龍灣', kind: '自然奇觀', region: '南洋', about: '安南（越南）北部海灣，一兩千座石灰岩小島和石柱立在海裡，是石灰岩山地被海水淹沒後形成的，世界自然遺產。' },
  { id: 5, grade: 'B', name: '吳哥窟', kind: '名勝古跡', region: '南洋', about: '12 世紀真臘（柬埔寨）國王建的廟宇，世界上最大的宗教建築；元朝周達觀到過真臘，寫下《真臘風土記》，是研究吳哥最重要的記錄。' },
  { id: 6, grade: 'C', name: '暹羅白象', kind: '珍禽異獸', region: '南洋', about: '白象其實是淺灰、淡粉色的亞洲象，在暹羅（泰國）被看作國王的吉祥之物，得到白象是國王的榮耀。' },
  { id: 7, grade: 'D', name: '榴蓮', kind: '奇花異寶', region: '南洋', about: '「水果之王」，外殼長滿尖刺，氣味很衝，有人愛有人怕；鄭和的隨員馬歡在《瀛涯勝覽》裡記過它，叫「賭爾焉」，說它臭得像爛牛肉。' },
  { id: 8, grade: 'C', name: '大王花', kind: '奇花異寶', region: '西洋', about: '世界上最大的花，直徑能到 1 米左右；沒有葉、莖和根，寄生在藤上，開花時發出腐肉味，引蒼蠅來傳粉。' },
  { id: 9, grade: 'B', name: '孟加拉虎', kind: '珍禽異獸', region: '西洋', about: '住在恆河口孫德爾本斯紅樹林裡的老虎，很會游泳，常在水裡穿行捕獵。' },
  { id: 10, grade: 'A', name: '恆河三角洲', kind: '自然奇觀', region: '西洋', about: '恆河和布拉馬普特拉河衝出來的世界最大三角洲，土地肥沃、人口稠密，還有世界最大的紅樹林。' },
  { id: 11, grade: 'A', name: '獅子巖', kind: '名勝古跡', region: '西洋', about: '錫蘭山（斯里蘭卡）中部一塊高約 200 米的巨石，公元 5 世紀國王在巖頂建了王宮，入口是一對巨大的獅爪。' },
  { id: 12, grade: 'C', name: '蘇門答臘犀牛', kind: '珍禽異獸', region: '西洋', about: '現存最小的犀牛，身上長毛，是犀牛裡最古老的一支；野外只剩不到一百頭。' },
  { id: 13, grade: 'B', name: '柯枝中國漁網', kind: '名勝古跡', region: '西洋', about: '柯枝（印度科欽）海邊一排排巨大的懸臂漁網，當地人叫它「中國漁網」，相傳是中國人帶過去的。' },
  { id: 14, grade: 'D', name: '貨貝', kind: '奇花異寶', region: '西洋', about: '溜山（馬爾代夫）出產的小貝殼，古代亞洲、非洲很多地方拿它當錢用；漢字裡跟錢有關的字多帶「貝」：財、貨、貴、買、賣。' },
  { id: 15, grade: 'D', name: '單峰駝', kind: '珍禽異獸', region: '西域', about: '駝峰裡存的是脂肪，不是水；能好多天不喝水，一口氣能喝下一百多升。' },
  { id: 16, grade: 'D', name: '飛魚', kind: '珍禽異獸', region: '西洋', about: '胸鰭像翅膀，為了躲開大魚能躍出水面滑翔，最遠能滑出四百米左右。' },
  { id: 17, grade: 'B', name: '霍爾木茲彩虹島', kind: '自然奇觀', region: '西域', about: '忽魯謨斯（霍爾木茲）島上的土石含鐵、鹽等礦物，有紅、黃、紫好幾種顏色，紅土還能當調料。' },
  { id: 18, grade: 'D', name: '綠海龜', kind: '珍禽異獸', region: '西域', about: '阿曼海邊是綠海龜重要的產卵地；母龜長大後會游回自己出生的海灘產卵。' },
  { id: 19, grade: 'C', name: '乳香樹', kind: '奇花異寶', region: '西域', about: '祖法兒（阿曼佐法爾）是乳香的主要產地，割開樹皮流出的樹脂凝固後就是乳香；「乳香之路」是世界遺產。' },
  { id: 20, grade: 'B', name: '希巴姆泥樓', kind: '名勝古跡', region: '西域', about: '也門哈德拉毛河谷的古城，幾百座用泥磚蓋的高樓，有的七八層高，被叫作「沙漠裡的曼哈頓」。' },
  { id: 21, grade: 'A', name: '龍血樹', kind: '奇花異寶', region: '西域', about: '阿丹外海索科特拉島上的樹，長得像一把撐開的傘，流出暗紅色的樹脂叫「血竭」，古時用作藥材和染料。' },
  { id: 22, grade: 'C', name: '紅海珊瑚礁', kind: '自然奇觀', region: '西域', about: '紅海的珊瑚特別耐熱，是研究珊瑚礁的重點；「紅海」這名字一說來自海裡季節性大量繁殖的紅色藻類。' },
  { id: 23, grade: 'S', name: '金字塔', kind: '名勝古跡', region: '西域', about: '吉薩大金字塔建於公元前 2560 年左右，高約 146 米，之後近 3800 年都是世界最高的建築；古代世界七大奇蹟裡唯一留到今天的。' },
  { id: 24, grade: 'D', name: '河馬', kind: '珍禽異獸', region: '東非', about: '名字帶「馬」，其實跟鯨、海豚是近親；皮膚會分泌紅色液體防曬，人稱「血汗」。' },
  { id: 25, grade: 'B', name: '格迪古城', kind: '名勝古跡', region: '東非', about: '麻林（肯尼亞馬林迪）附近的斯瓦希里古城遺址，出土過中國明朝的瓷器，說明那時東非就跟中國有貿易往來。' },
  { id: 26, grade: 'S', name: '乞力馬扎羅山', kind: '自然奇觀', region: '東非', about: '非洲最高峰，約 5895 米；雖然就在赤道附近，山頂卻有冰川和積雪。' },
  { id: 27, grade: 'C', name: '座頭鯨', kind: '珍禽異獸', region: '東非', about: '雄鯨會唱又長又複雜的「歌」，一首能唱十幾分鍾；鰭肢有身體的三分之一那麼長。' },
  { id: 28, grade: 'A', name: '大津巴布韋', kind: '名勝古跡', region: '東非', about: '11～15 世紀的石頭城，用花崗岩石塊不用灰漿砌成，是撒哈拉以南非洲最大的古代石建築群，也出土過中國瓷器。' },
  { id: 29, grade: 'C', name: '斑馬', kind: '珍禽異獸', region: '東非', about: '每匹斑馬的條紋都不一樣，像人的指紋；條紋可能有防蚊蠅叮咬的作用。' },
  { id: 30, grade: 'B', name: '海椰子', kind: '奇花異寶', region: '回程', about: '塞舌爾特有，種子是世界上最大最重的種子，能有二十多公斤；以前漂到別的海邊被人撿到，還以為是長在海底的。' },
  { id: 31, grade: 'B', name: '象龜', kind: '珍禽異獸', region: '回程', about: '印度洋阿爾達布拉環礁上的巨型陸龜，能有 250 公斤重，活一百五十年以上。' },
  { id: 32, grade: 'D', name: '信天翁', kind: '珍禽異獸', region: '回程', about: '翼展可達三米多，是翅膀最長的鳥，能好幾個小時不扇翅膀，乘著海風滑翔。' },
  { id: 33, grade: 'B', name: '聖誕島紅蟹', kind: '自然奇觀', region: '回程', about: '爪哇南邊的聖誕島上，每年雨季幾千萬只紅蟹從森林爬到海邊產卵，整片路面都被染紅。' },
  { id: 34, grade: 'S', name: '婆羅浮屠', kind: '名勝古跡', region: '回程', about: '爪哇中部 9 世紀建的佛教建築，像一座多層臺階的金字塔，有兩千六百多塊浮雕、五百多尊佛像，世界上最大的佛教古蹟。' },
  { id: 35, grade: 'C', name: '龍腦香樹', kind: '奇花異寶', region: '回程', about: '渤泥（婆羅洲）的參天大樹，樹幹裡結出的白色晶體叫龍腦（冰片），古時是名貴的香料和藥材。' },
  { id: 36, grade: 'A', name: '京那巴魯山', kind: '自然奇觀', region: '回程', about: '婆羅洲最高峰，約 4095 米；山上的大豬籠草，一個「籠子」能裝好幾升水。' },
  { id: 37, grade: 'C', name: '眼鏡猴', kind: '珍禽異獸', region: '回程', about: '每隻眼睛都跟它的腦子差不多大；脖子能把頭轉到身後去看。' },
  { id: 38, grade: 'D', name: '硨磲', kind: '奇花異寶', region: '回程', about: '世界上最大的貝，能長到一米多、兩百多公斤；是佛教「七寶」之一。' },
  { id: 39, grade: 'A', name: '巴納韋梯田', kind: '名勝古跡', region: '回程', about: '呂宋北部伊富高人在山坡上一級級開出的水稻梯田，據說有兩千年曆史，被稱為「世界第八大奇蹟」。' },
  { id: 40, grade: 'C', name: '繩文杉', kind: '奇花異寶', region: '回程', about: '九州南邊屋久島上的古老柳杉，樹齡估計有兩千到七千年。' },
];

/**
 * Handing one in (docs/rules/39 §9; the user 2026-11-30: 「報告給學院加的聲望分高，報告給行會加的錢多、聲望少，讓玩家自己取捨」),
 * once, to one or the other: [聲望, money] by grade.
 */
export const SS_REPORT: Record<'academy' | 'guild', Record<SsGrade, [number, number]>> = {
  academy: { D: [10, 2000], C: [15, 5000], B: [25, 15000], A: [35, 40000], S: [50, 100000] },
  guild: { D: [2, 8000], C: [3, 20000], B: [5, 60000], A: [7, 150000], S: [10, 400000] },
};

/**
 * 發現物 a ship can hold unreported (the user 2026-12-03: 「存放 12 件發現物吧，滿了…不管宴請多少次，發現新發現物的成功率都是
 * 0%，除非交了一個給學院或是行會才會恢復正常概率」).
 */
export const SS_FINDS_MAX = 12;

/**
 * 宴請 (docs/rules/39 §9, the user 2026-11-30): a stop on a village is one feast, paid in the ship's own 補給 by the
 * village's grade; the odds by how many feasts the village has had from ANYONE (shared: 「誰宴請的都算累計，誰最終拿到算誰的」),
 * the last figure from then on. Never a certainty.
 */
export const SS_FEAST_ODDS: Record<SsGrade, number[]> = { D: [80], C: [10, 40, 80], B: [10, 20, 40, 50, 60, 70, 75], A: [1, 10, 20, 30, 50, 60, 60, 70], S: [1, 5, 10, 20, 30, 50, 60] };
export const SS_FEAST_COST: Record<SsGrade, number> = { D: 1, C: 1, B: 2, A: 2, S: 3 };
/** The villagers' mood by the NEXT feast's odds (%): [from, its name] (what they say: shengshi-talk). */
export const SS_MOODS: [number, string][] = [[60, '熱情'], [30, '滿意'], [10, '客氣'], [0, '冷淡']];
export const SS_GRADES: SsGrade[] = ['D', 'C', 'B', 'A', 'S'];
