/** Loads every screen so it registers itself (see registry.ts). One import per screen file. */
export {};
import './lottery';
import './black-market';
import './shop';
import './bank';
import './card-fx';
import './news';
import './bail';
import './magic';
import './auction';
import './mini-games';
import './slot-machine';
import './wheel';
import './dividends';
import './remote-dice';
import './month-report';
import './casino';        // 大富翁城's casino (docs/rules/19)
import './casino-hall';   // its hall picker
import './plot-kind';     // 自建地圖's building picker (core/plots.ts)
import './casino-square'; // its square games: 輪盤 骰寶 比大小 拉霸機 (19 §15)
import './finale-start';  // 最終決戰
import './kb-shop';       // 歌舞伎町's shop picker (docs/rules/21)
import './jq-fx';        // 激情歲月's facility picker, park cards, 宣傳站 verdicts (docs/rules/24)
import './kb-machine';    // its 柏青哥店 / 拉霸店 frame and result notice
import './kb-pachinko';
import './kb-pachislot';
import './kb-exchange';   // 景品兌換所
import './kb-fx';         // incident card, hospital wheel, toasts
import './kb-dice';       // 確變骰子: tap the dice to keep
import './cq-link';      // 重慶's 扶梯 / 直梯 scene (docs/rules/33 §2)
import './cq-mahjong';
import './stock-pick';    // 紅卡 / 黑卡's stock, with the market's figures
import './cn-exile';      // 長安's 發配所 (core/changan.ts exile)
import './cn-cock';       // 長安's 鬥雞場 (core/changan.ts cock)
import './cn-exam';       // 長安's 貢院 (core/changan.ts exam)
import './cn-post';       // 長安's 驛站快馬 (core/changan.ts post)
import './cn-dice';       // 長安's 博戲坊 (core/changan.ts)    // 重慶's 麻將館 聽牌 puzzle (docs/rules/33 §6.1)
import './cn-move';       // 開元盛世's 小事件 (core/changan.ts MOVES)
import './qm-dock';       // 清明上河's 汴河漕運 dock and crossing (core/qingming.ts)
import './qm-ling';       // its 梁山令 card (core/qingming-ling.ts)
import './qm-juyi';       // its 聚義廳
import './qm-slot';       // its 黃泥岡 five-reel 生辰綱
import './qm-games';      // 清明上河's 景陽岡打虎 / 野豬林射野豬 / 相撲擂台 and their result board (core/qingming.ts)
import './ss-desk';
import './ss-dock';
import './ss-course';
import './ss-choice';
import './ss-card';        // 盛世起航: a 紅卡 / 黑卡 used at sea (core/shengshi.ts priceCard)
import './ss-roam';        // 盛世起航: a roaming ship met at sea (core/shengshi.ts meet)
import './ss-games';       // 盛世起航: the four mini-games at sea (core/shengshi.ts miniGame)
