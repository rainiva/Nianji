/**
 * 内置常用经典名单：只读常量，供新建经典时填表；不入库、不进备份，填入后存下的是用户自己的普通经典。
 * 品名每部只写一处，按卷版本由卷的分界从品名拼出。来源与取舍见技术设计。
 */

/** 一项内置经典；chapterTitles 依次为第1～N段的名称。 */
export interface BuiltinScripture {
  id: string;
  title: string;
  segmentUnit: string;
  chapterTitles: string[];
}

const DIZANG_PIN: string[] = [
  '忉利天宫神通品', '分身集会品', '观众生业缘品', '阎浮众生业感品', '地狱名号品', '如来赞叹品', '利益存亡品',
  '阎罗王众赞叹品', '称佛名号品', '校量布施功德缘品', '地神护法品', '见闻利益品', '嘱累人天品'
];

const FAHUA_PIN: string[] = [
  '序品', '方便品', '譬喻品', '信解品', '药草喻品', '授记品', '化城喻品', '五百弟子受记品', '授学无学人记品',
  '法师品', '见宝塔品', '提婆达多品', '劝持品', '安乐行品', '从地涌出品', '如来寿量品', '分别功德品',
  '随喜功德品', '法师功德品', '常不轻菩萨品', '如来神力品', '嘱累品', '药王菩萨本事品', '妙音菩萨品',
  '观世音菩萨普门品', '陀罗尼品', '妙庄严王本事品', '普贤菩萨劝发品'
];

const JINGANG_FEN: string[] = [
  '法会因由分', '善现启请分', '大乘正宗分', '妙行无住分', '如理实见分', '正信希有分', '无得无说分', '依法出生分',
  '一相无相分', '庄严净土分', '无为福胜分', '尊重正教分', '如法受持分', '离相寂灭分', '持经功德分', '能净业障分',
  '究竟无我分', '一体同观分', '法界通化分', '离色离相分', '非说所说分', '无法可得分', '净心行善分', '福智无比分',
  '化无所化分', '法身非相分', '无断无灭分', '不受不贪分', '威仪寂静分', '一合理相分', '知见不生分', '应化非真分'
];

/** 按卷段名：juanEnds 为各卷最后一品的序号（从1起），每卷段名为所含品名以“、”连接。 */
function juanTitles(pin: string[], juanEnds: number[]): string[] {
  const titles: string[] = [];
  let start = 0;
  for (const end of juanEnds) {
    titles.push(pin.slice(start, end).join('、'));
    start = end;
  }
  return titles;
}

export const BUILTIN_SCRIPTURES: BuiltinScripture[] = [
  { id: 'dizang-pin', title: '地藏菩萨本愿经', segmentUnit: '品', chapterTitles: DIZANG_PIN },
  // 流通本3卷；大正藏为2卷
  { id: 'dizang-juan', title: '地藏菩萨本愿经', segmentUnit: '卷', chapterTitles: juanTitles(DIZANG_PIN, [4, 9, 13]) },
  { id: 'fahua-pin', title: '妙法莲华经', segmentUnit: '品', chapterTitles: FAHUA_PIN },
  { id: 'fahua-juan', title: '妙法莲华经', segmentUnit: '卷', chapterTitles: juanTitles(FAHUA_PIN, [2, 4, 7, 13, 17, 23, 28]) },
  { id: 'jingang-fen', title: '金刚般若波罗蜜经', segmentUnit: '分', chapterTitles: JINGANG_FEN },
  { id: 'wuliangshou-juan', title: '佛说无量寿经', segmentUnit: '卷', chapterTitles: ['卷上', '卷下'] }
];
