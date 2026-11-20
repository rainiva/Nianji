import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_SCRIPTURES } from '../entry/src/main/ets/domain/BuiltinScriptures.ts';
import { validateScriptureSpec } from '../entry/src/main/ets/domain/Scripture.ts';

// 来源原文逐字照录，守护的是“繁→简转写没出错”，而不只是“名单没被改”。
const SOURCE = {
  // CBETA 目录，大正藏 T0412
  dizang: '忉利天宮神通品、分身集會品、觀眾生業緣品、閻浮眾生業感品、地獄名號品、如來讚歎品、利益存亡品、閻羅王眾讚歎品、稱佛名號品、校量布施功德緣品、地神護法品、見聞利益品、囑累人天品',
  // CBETA 目录，大正藏 T0262
  fahua: '序品、方便品、譬喻品、信解品、藥草喻品、授記品、化城喻品、五百弟子受記品、授學無學人記品、法師品、見寶塔品、提婆達多品、勸持品、安樂行品、從地踊出品、如來壽量品、分別功德品、隨喜功德品、法師功德品、常不輕菩薩品、如來神力品、囑累品、藥王菩薩本事品、妙音菩薩品、觀世音菩薩普門品、陀羅尼品、妙莊嚴王本事品、普賢菩薩勸發品',
  // 维基文库所收江味农校定本，昭明太子所分；第21分原文即混有简体“说”
  jingang: '法會因由分、善現啟請分、大乘正宗分、妙行無住分、如理實見分、正信希有分、無得無說分、依法出生分、一相無相分、莊嚴淨土分、無為福勝分、尊重正教分、如法受持分、離相寂滅分、持經功德分、能淨業障分、究竟無我分、一體同觀分、法界通化分、離色離相分、非說所说分、無法可得分、淨心行善分、福智無比分、化無所化分、法身非相分、無斷無滅分、不受不貪分、威儀寂靜分、一合理相分、知見不生分、應化非真分'
};

// 只含涉及字的繁→简对照。
const TO_SIMPLIFIED = {
  宮: '宫', 會: '会', 觀: '观', 眾: '众', 業: '业', 緣: '缘', 閻: '阎', 獄: '狱', 號: '号', 來: '来',
  讚: '赞', 歎: '叹', 羅: '罗', 稱: '称', 護: '护', 見: '见', 聞: '闻', 囑: '嘱', 藥: '药', 記: '记',
  學: '学', 無: '无', 師: '师', 寶: '宝', 勸: '劝', 樂: '乐', 從: '从', 壽: '寿', 別: '别', 隨: '随',
  輕: '轻', 薩: '萨', 莊: '庄', 嚴: '严', 賢: '贤', 發: '发', 現: '现', 啟: '启', 請: '请', 實: '实',
  說: '说', 淨: '净', 為: '为', 勝: '胜', 離: '离', 滅: '灭', 經: '经', 體: '体', 斷: '断', 貪: '贪',
  儀: '仪', 靜: '静', 應: '应', 達: '达', 門: '门'
};
// 有意取舍，不是转写：大正藏作“踊”，维基文库“湧”，简体流通本多作“涌”（2026-11-20 用户选定）。
const CHOSEN = { 踊: '涌' };
const MAP = { ...TO_SIMPLIFIED, ...CHOSEN };
const simplify = text => [...text].map(ch => MAP[ch] ?? ch).join('');
const fromSource = key => simplify(SOURCE[key]).split('、');

const byId = id => BUILTIN_SCRIPTURES.find(item => item.id === id);

test('six built-in scriptures in a fixed order, each a valid scripture', () => {
  assert.deepEqual(
    BUILTIN_SCRIPTURES.map(item => [item.id, item.title, item.segmentUnit, item.chapterTitles.length]),
    [
      ['dizang-pin', '地藏菩萨本愿经', '品', 13],
      ['dizang-juan', '地藏菩萨本愿经', '卷', 3],
      ['fahua-pin', '妙法莲华经', '品', 28],
      ['fahua-juan', '妙法莲华经', '卷', 7],
      ['jingang-fen', '金刚般若波罗蜜经', '分', 32],
      ['wuliangshou-juan', '佛说无量寿经', '卷', 2]
    ]);
  for (const item of BUILTIN_SCRIPTURES) {
    const spec = { title: item.title, segmentUnit: item.segmentUnit, chapterTitles: item.chapterTitles };
    assert.deepEqual(validateScriptureSpec(spec), spec);
  }
});

test('chapter names match the traditional sources after transliteration', () => {
  assert.deepEqual(byId('dizang-pin').chapterTitles, fromSource('dizang'));
  assert.deepEqual(byId('fahua-pin').chapterTitles, fromSource('fahua'));
  assert.deepEqual(byId('jingang-fen').chapterTitles, fromSource('jingang'));
  for (const key of Object.keys(SOURCE)) {
    const left = [...simplify(SOURCE[key])].filter(ch => ch in MAP && MAP[ch] !== ch);
    assert.deepEqual(left, [], `${key} still has unconverted characters`);
  }
});

test('juan versions are joined from the chapter names, covering each exactly once', () => {
  for (const [juan, pin] of [['dizang-juan', 'dizang-pin'], ['fahua-juan', 'fahua-pin']]) {
    const titles = byId(juan).chapterTitles;
    assert.deepEqual(titles.flatMap(title => title.split('、')), byId(pin).chapterTitles);
    assert.ok(titles.every(title => !title.includes('卷')));
  }
  assert.deepEqual(byId('dizang-juan').chapterTitles.map(title => title.split('、').length), [4, 5, 4]);
  assert.deepEqual(byId('fahua-juan').chapterTitles.map(title => title.split('、').length), [2, 2, 3, 6, 4, 6, 5]);
  assert.equal(byId('fahua-juan').chapterTitles[0], '序品、方便品');
  assert.equal(byId('fahua-juan').chapterTitles[3], '五百弟子受记品、授学无学人记品、法师品、见宝塔品、提婆达多品、劝持品');
  assert.deepEqual(byId('wuliangshou-juan').chapterTitles, ['卷上', '卷下']);
});

test('names are simplified and carry no ordinals', () => {
  const traditional = /[經觀會說華來聞願薩嚴蓮剛羅為無滅淨現啟體應達門]/;
  for (const item of BUILTIN_SCRIPTURES) {
    for (const name of [item.title, ...item.chapterTitles]) {
      assert.doesNotMatch(name, traditional, name);
      assert.doesNotMatch(name, /^第[一二三四五六七八九十百\d]+/, name);
      assert.doesNotMatch(name, /第[一二三四五六七八九十]+$/, name);
    }
  }
});
