/**
 * 盛世起航 · 南京城 (map 112): the city's own news (新聞) and fate (命運) decks — 20 each, hand-written (the user
 * 2026-12-03: 「城内事件20個 好4壞6 城内新聞20個」), in 永樂年間 南京 words. Run by 長安's deck runner (changan.ts
 * drawCnDeck) with the effects it already knows (modules/regional-data.ts); amounts × the price index as usual.
 *
 * Never an effect that evens money out between players (no 均富 / 均貧 here: someone saving for the ship must not be
 * robbed by an equaliser), so no `orig` entries either. Pictures: maps/remake/events/<id>.webp, not drawn yet (the
 * board shows its plain frame without one). Rules table: docs/rules/41.
 */
import type { CnEvent } from './changan-events';

const SUM = { min: 2000, max: 10000, step: 500 };   // a fate's money, as 清明上河's
const POINTS = { min: 10, max: 100, step: 10 };     // a fate's 點券

/** 城内新聞: 8 good, 12 bad. */
export const SS_CITY_NEWS: CnEvent[] = [
  // ---- good
  { id: 'nj-n-shipyard', tone: 'good', head: '朝廷增造寶船',
    text: '朝廷下令再造一批寶船，龍江船廠日夜趕工\n{s4}、{s5}股價連漲2天', effect: { t: 'stocks', slots: [4, 5], up: true, days: 2 } },
  { id: 'nj-n-lantern', tone: 'good', head: '秦淮燈會',
    text: '上元節朝廷放燈十天，秦淮河兩岸掛滿了花燈\n每人得到賞錢{amount}元', effect: { t: 'everyone', amount: 1500 }, when: { months: [1, 2] } },
  { id: 'nj-n-qilin', tone: 'good', head: '榜葛剌進貢麒麟',
    text: '榜葛剌國進貢了一頭長脖子的麒麟，滿城的人都跑去看\n每人抽一張卡片', effect: { t: 'cards-all' } },
  { id: 'nj-n-dadian', tone: 'good', head: '《永樂大典》修成',
    text: '編了五年的《永樂大典》終於修成，皇上大喜，人人有賞\n每人得到賞錢{amount}元', effect: { t: 'everyone', amount: 2000 } },
  { id: 'nj-n-baoen', tone: 'good', head: '大報恩寺動工',
    text: '皇上下令興建大報恩寺和九層琉璃塔，十萬工匠進城找房子住\n{street}地價上漲20％', effect: { t: 'street', factor: 1.2 } },
  { id: 'nj-n-brocade', tone: 'good', head: '雲錦進貢得賞',
    text: '南京織造新織的雲錦送進宮裡，皇上看了很喜歡\n{s2}、{s8}股價連漲2天', effect: { t: 'stocks', slots: [2, 8], up: true, days: 2 } },
  { id: 'nj-n-streets', tone: 'good', head: '應天府整修街坊',
    text: '應天府出錢整修沿街的舊房子，挑了一處先動工\n{lot}的房屋免費加蓋一層', effect: { t: 'renovate' } },
  { id: 'nj-n-envoys', tone: 'good', head: '各國使臣來朝',
    text: '寶船隊帶回十幾國的使臣，進城時沿路分送土產\n每人得到一個道具', effect: { t: 'tools-all' } },
  // ---- bad
  { id: 'nj-n-plumrain', tone: 'bad', head: '梅雨不停',
    text: '梅雨下了半個月，秦淮河的水漫到街上\n所有人停留一回合', effect: { t: 'stay', who: 'all' }, when: { months: [6, 7] } },
  { id: 'nj-n-flood', tone: 'bad', head: '長江大水',
    text: '長江發大水，江水倒灌進城\n{lot}的房屋受損', effect: { t: 'damage', lots: 1, levels: 1 } },
  { id: 'nj-n-quake', tone: 'bad', head: '南京地震',
    text: '半夜南京地震，屋瓦掉了一地\n{lot}一帶的房屋各降一級', effect: { t: 'area', radius: 120 } },
  { id: 'nj-n-timber', tone: 'bad', head: '攤派木料錢',
    text: '皇上要在北京蓋宮殿，向南京的地主攤派木料錢\n地主繳交地產價值的3％', effect: { t: 'value-tax', percent: 3, cap: 15000 } },
  { id: 'nj-n-bricks', tone: 'bad', head: '攤派城磚錢',
    text: '城牆有幾段要重修，應天府按房屋攤派城磚錢\n每棟房屋繳{amount}元', effect: { t: 'per-lot', amount: -600, cap: 6000 } },
  { id: 'nj-n-baochao', tone: 'bad', head: '寶鈔貶值',
    text: '寶鈔越印越多，一貫鈔換不到幾個銅錢\n{s0}股價連跌3天', effect: { t: 'stocks', slots: [0], up: false, days: 3 } },
  { id: 'nj-n-grain', tone: 'bad', head: '漕船翻覆',
    text: '運糧的漕船在江上翻了十幾艘，糧食全泡了水\n{s1}、{s11}股價連跌2天', effect: { t: 'stocks', slots: [1, 11], up: false, days: 2 } },
  { id: 'nj-n-audit', tone: 'bad', head: '戶部查帳',
    text: '戶部派人到南京查帳，查出一大筆虧空\n被查到的商號盈餘大減，股價下跌', effect: { t: 'company', delta: -20000, up: false } },
  { id: 'nj-n-search', tone: 'bad', head: '錦衣衛搜城',
    text: '錦衣衛滿城搜查違禁的東西，挨家挨戶翻箱倒櫃\n每人被沒收一個道具', effect: { t: 'take-tools' } },
  { id: 'nj-n-capital', tone: 'bad', head: '朝廷議遷都',
    text: '朝中傳出要遷都北京，城裡的大戶急著賣房子\n{street}地價下跌20％', effect: { t: 'street', factor: 0.8 } },
  { id: 'nj-n-xiaoling', tone: 'bad', head: '皇上祭孝陵',
    text: '皇上出城祭孝陵，沿路戒嚴，行人一律迴避\n路上走路的人停留一回合', effect: { t: 'stay', who: 'walk' } },
  { id: 'nj-n-provisions', tone: 'bad', head: '寶船籌糧餉',
    text: '寶船隊出海前要備足糧餉，應天府挨家挨戶收錢\n每人付出{amount}元', effect: { t: 'everyone', amount: -1500 } },
];

/** 城内事件 (命運): 8 good, 12 bad — the draw is even over the list, so 4 : 6. */
export const SS_CITY_FATE: CnEvent[] = [
  // ---- good
  { id: 'nj-f-exam', tone: 'good', head: '鄉試中舉',
    text: '在江南貢院考了九天，放榜那天榜上有名\n親友送來賀禮{amount}元', effect: { t: 'gain', amount: SUM } },
  { id: 'nj-f-pepper', tone: 'good', head: '胡椒賣了好價錢',
    text: '朋友跟寶船回來，分給你一包胡椒，轉手賣了個好價錢\n得到{amount}元', effect: { t: 'gain', amount: SUM } },
  { id: 'nj-f-riddle', tone: 'good', head: '猜中燈謎',
    text: '在夫子廟前猜燈謎，一連猜中好幾個\n得到{amount}點券', effect: { t: 'points', amount: POINTS } },
  { id: 'nj-f-jiming', tone: 'good', head: '雞鳴寺上上籤',
    text: '一早到雞鳴寺上香，抽到一支上上籤\n抽一張卡片', effect: { t: 'card', id: 0 } },
  { id: 'nj-f-sailor', tone: 'good', head: '水手的謝禮',
    text: '幫下西洋回來的水手找到住處，他送你一件海外帶回來的東西\n得到一個道具', effect: { t: 'tool', id: 0 } },
  { id: 'nj-f-baoen', tone: 'good', head: '捐修大報恩寺',
    text: '你捐錢助修大報恩寺，工部派工匠來替你加蓋房屋答謝\n一棟房屋免費加蓋一層', effect: { t: 'upgrade' } },
  { id: 'nj-f-chess', tone: 'good', head: '莫愁湖贏棋',
    text: '在莫愁湖邊跟人下棋賭彩頭，連贏三盤\n贏得{amount}元', effect: { t: 'gain', amount: SUM } },
  { id: 'nj-f-yuhua', tone: 'good', head: '撿到雨花石',
    text: '到聚寶山撿雨花石，撿到一顆花紋特別好看的\n得到{amount}點券', effect: { t: 'points', amount: POINTS } },
  // ---- bad
  { id: 'nj-f-curfew', tone: 'bad', head: '犯了夜禁',
    text: '喝完酒回家，過了夜禁還在街上走，被巡夜的兵丁抓到\n入獄2天', effect: { t: 'prison', days: 2 } },
  { id: 'nj-f-gossip', tone: 'bad', head: '茶館裡說錯話',
    text: '在茶館裡議論朝政，被錦衣衛聽見了\n入獄3天', effect: { t: 'prison', days: 3 } },
  { id: 'nj-f-horse', tone: 'bad', head: '被驛馬撞倒',
    text: '驛站的快馬從街上衝過來，你來不及閃開\n住院2天', effect: { t: 'hospital', days: 2 } },
  { id: 'nj-f-timber', tone: 'bad', head: '被木料砸傷',
    text: '到龍江船廠看造寶船，被滑下來的木料砸到腳\n住院3天', effect: { t: 'hospital', days: 3 } },
  { id: 'nj-f-thief', tone: 'bad', head: '錢袋被摸走',
    text: '在夫子廟看熱鬧，錢袋被人摸走了\n損失{amount}元', effect: { t: 'fine', amount: SUM } },
  { id: 'nj-f-boat', tone: 'bad', head: '畫舫請客',
    text: '朋友拉你上秦淮河的畫舫喝酒聽曲，最後帳算在你頭上\n付了{amount}元', effect: { t: 'fine', amount: SUM } },
  { id: 'nj-f-fake', tone: 'bad', head: '買到假雲錦',
    text: '花大錢買了一匹雲錦，回家才發現是假的\n損失{amount}元', effect: { t: 'fine', amount: SUM } },
  { id: 'nj-f-leak', tone: 'bad', head: '梅雨屋漏',
    text: '梅雨下個不停，屋頂到處漏水\n修繕費每級{amount}元', effect: { t: 'repair', perLevel: 300, cap: 4000 } },
  { id: 'nj-f-farewell', tone: 'bad', head: '送別出海的朋友',
    text: '朋友要跟寶船出海，你送他一張卡片帶在路上\n失去一張卡片', effect: { t: 'lose-card' } },
  { id: 'nj-f-lost', tone: 'bad', head: '巷子裡迷路',
    text: '城南的巷子彎來彎去，走著走著就走反了\n掉頭往回走', effect: { t: 'turn' } },
  { id: 'nj-f-books', tone: 'bad', head: '看書忘了時間',
    text: '在三山街的書坊翻書，翻到忘了時間\n停留一回合', effect: { t: 'stay' } },
  { id: 'nj-f-incense', tone: 'bad', head: '天妃宮添香油',
    text: '到天妃宮替出海的人祈福，添了一筆香油錢\n捐出{amount}點券', effect: { t: 'points', amount: { min: -60, max: -20, step: 10 } } },
];
