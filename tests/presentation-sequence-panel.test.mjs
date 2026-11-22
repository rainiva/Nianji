import test from 'node:test';
import assert from 'node:assert/strict';
import * as sequencePanel from '../entry/src/main/ets/presentation/SequencePanel.ts';
import { readFileSync } from 'node:fs';
import { projectSequential } from '../entry/src/main/ets/domain/Sequential.ts';

test('sequence subtitle segments preserve date, day wording and unit', () => {
  assert.equal(typeof sequencePanel.sequenceTitleSegments, 'function');
  for (const [date, word, unit] of [['2026-11-10', '今天', '品'], ['2026-11-09', '当天', '卷']]) {
    const segments = sequencePanel.sequenceTitleSegments(date, '2026-11-10', unit);
    const day = date === '2026-11-10' ? '11月10日' : '11月9日';
    assert.deepEqual(segments, [`${day} ·`, `${word}读到第几${unit}`]);
    assert.equal(segments.join(' '), `${day} · ${word}读到第几${unit}`);
  }
});
import {
  baselineImpactView, chapterCountText, conflictLines, impactView, parseChapters, previewFits, readingLines, sequencePrefill, sequenceSaveAction,
  showsBookChange, stepChapters
} from '../entry/src/main/ets/presentation/SequencePanel.ts';

const D = '2026-11-07';
const titles = ['序品', '方便品', '譬喻品', '信解品', '药草喻品', '授记品', '化城喻品', '五百弟子受记品'];
const day = (changes = {}) => ({
  date: D, quantity: 2, startChapter: 3, chapterPreview: [3, 4],
  booksCompletedOnDay: 0, booksAfterDay: 5, progressAfterDay: 4, nextChapterAfterDay: 5, ...changes,
});
const projection = (days, changes = {}) => ({ totalBooks: 5, newBooksDuringApp: 5, progressChapters: 4, nextChapter: 5, days, ...changes });
const task = (changes = {}) => ({ actual: null, target: 2, unit: '品', ...changes });

test('reach picker disables already read chapters, selects across books and marks only the end', () => {
  assert.equal(typeof sequencePanel.sequencePicker, 'function');
  const picker = sequencePanel.sequencePicker({ book: 6, chapter: 7 }, 4, titles, '品');
  assert.equal(picker.books.length, 2);
  assert.equal(picker.books[1].heading, '下一部');
  assert.deepEqual(picker.books[0].chapters.slice(0, 6).map(c => c.state), Array(6).fill('READ'));
  assert.deepEqual(picker.books.flatMap(b => b.chapters).filter(c => c.selected).map(c => c.id),
    ['sequence-chapter-0-7', 'sequence-chapter-0-8', 'sequence-chapter-1-1', 'sequence-chapter-1-2']);
  assert.equal(picker.books[1].chapters[1].end, true);
  assert.equal(picker.books[1].chapters[1].accessibility, '第2品 方便品，已选');
  assert.equal(picker.books[0].chapters[0].accessibility, '第1品 序品，已读');
  assert.equal(picker.books[0].chapters[6].start, true);
  assert.equal(picker.books[1].chapters[1].quantity, 4);
  assert.equal(picker.range, '第7品～下一部第2品');
  assert.equal(picker.titles, '化城喻品 → 方便品');
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 3 }, 5, titles, '品').range, '第3～7品');
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 2 }, 1, titles, '品').range, '第2品');
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 1 }, 2, titles, '品').range, '第1～2品');
  const large = sequencePanel.sequencePicker({ book: 6, chapter: 3 }, 1000000, titles, '品');
  assert.equal(large.books.flatMap(b => b.chapters).some(c => c.end), false);
  assert.equal(large.range, '第3品～第125006部第2品');
});

test('baseline impact has a baseline heading and shares day rows without an edited date', () => {
  const before = { completedBooks: 3, progressChapters: 6 };
  const after = { completedBooks: 4, progressChapters: 1 };
  const preview = { edit: { taskId: 't', date: null, quantity: 0, baseline: after }, impact: {
    before: projection([day()]), after: projection([day()]), requiresReaffirmation: true,
    changedDays: [{ date: D, oldStart: 3, newStart: 6, startChanged: true, oldDailyBooks: 0, newDailyBooks: 0, oldBooksAfter: 5, newBooksAfter: 5 }],
  } };
  const result = baselineImpactView(preview, '法华经', titles, '品', before, after);
  assert.equal(result.heading, '使用前进度 · 法华经 · 已完成 3 部、这一轮已读 6 品 → 已完成 4 部、这一轮已读 1 品');
  assert.equal(result.count, '之后 1 天推定读到的品目会变');
  assert.deepEqual(result.rows, [{ date: '11月7日', quantity: '2', start: '第3品 譬喻品 → 第6品 授记品', books: '—', edited: false }]);
  preview.impact.changedDays = []; preview.impact.before = projection([]); preview.impact.after = projection([]);
  assert.deepEqual(baselineImpactView(preview, '法华经', titles, '品', before, after).rows, []);
  assert.equal(baselineImpactView(preview, '法华经', titles, '品', before, after).count, null);
});

test('reading, impact and conflict lines use default chapter names only once', () => {
  const defaults = ['第1卷', '第2卷'];
  const lines = readingLines(day({ chapterPreview: [1, 2], nextChapterAfterDay: 1 }), defaults, 2, '卷');
  assert.deepEqual(lines.chapters, defaults);
  assert.equal(lines.next, '下次第1卷');
  assert.deepEqual(conflictLines([{ date: D, confirmedStart: 1, projectedStart: 2 }], defaults, '卷'),
    ['11月7日：保存时从第1卷起，现在推出第2卷']);
  const preview = { edit: { taskId: 't', date: D, quantity: 1 }, impact: {
    before: projection([day()], { nextChapter: 1 }), after: projection([day()], { nextChapter: 2 }),
    requiresReaffirmation: true, changedDays: [{ date: D, oldStart: 1, newStart: 2, startChanged: true,
      oldDailyBooks: 0, newDailyBooks: 0, oldBooksAfter: 5, newBooksAfter: 5 }],
  } };
  const impact = impactView(preview, '经典', defaults, '卷');
  assert.equal(impact.rows[0].start, '第1卷 → 第2卷');
  assert.ok(impact.progress.endsWith('下次第2卷'));
});

test('the panel starts from what the day holds, else the goal, else one', () => {
  assert.equal(sequencePrefill(task({ actual: 3 })), '3');
  assert.equal(sequencePrefill(task()), '2');
  assert.equal(sequencePrefill(task({ target: null })), '1');
});

test('chapter counts are whole numbers; zero only clears an existing record', () => {
  assert.deepEqual(parseChapters('2', false), { value: 2, error: null });
  assert.deepEqual(parseChapters('', true), { value: 0, error: null });
  assert.deepEqual(parseChapters('0', false), { value: null, error: '0 不算记录' });
  assert.deepEqual(parseChapters('1.5', true), { value: null, error: '请填写整数' });
  assert.deepEqual(parseChapters('1000001', true), { value: null, error: '单日最多 1,000,000' });
});

test('the minus button stops at zero and plus counts up', () => {
  assert.deepEqual([stepChapters(2, -1), stepChapters(0, -1), stepChapters(2, 1)], [1, 0, 3]);
});

test('the save button sets the day, or deletes it when cleared', () => {
  assert.deepEqual(sequenceSaveAction(D, D, 2, '品', false), { label: '将今日设为 2 品', enabled: true, danger: false });
  assert.deepEqual(sequenceSaveAction(D, D, 0, '品', true), { label: '删除今日记录', enabled: true, danger: true });
  assert.deepEqual(sequenceSaveAction(D, D, 0, '品', false), { label: '填写品数后保存', enabled: false, danger: false });
  assert.deepEqual(sequenceSaveAction(D, D, null, '品', true), { label: '填写品数后保存', enabled: false, danger: false });
  assert.equal(sequenceSaveAction('2026-11-06', D, 2, '品', false).label, '将11月6日设为 2 品');
});

test('the reading lines name each chapter and where the reading will stand', () => {
  assert.deepEqual(readingLines(day(), titles, 8, '品'), {
    chapters: ['第3品 譬喻品', '第4品 信解品'],
    after: '读完后 第 6 部 · 4 / 8 品', next: '下次第5品 药草喻品', finished: null,
  });
  const projected = projectSequential(8, { completedBooks: 5, progressChapters: 4 }, [{ date: D, quantity: 20 }]);
  const long = readingLines(projected.days[0], titles, 8, '品');
  assert.deepEqual(long.chapters, [5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8]
    .map(ordinal => `第${ordinal}品 ${titles[ordinal - 1]}`));
  assert.equal('more' in long, false);
  assert.equal(long.finished, '这天读完 3 部');
  assert.equal(readingLines(day({ booksCompletedOnDay: 1 }), titles, 8, '品').finished, '这天读完一部');
  assert.equal(long.after, '读完后 第 9 部 · 0 / 8 品');
});

test('sequence picker replaces the chapter list with a fixed scroll grid and range', () => {
  const sheet = readFileSync(new URL('../entry/src/main/ets/pages/today/SequenceSheet.ets', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../entry/src/main/ets/presentation/SequencePanel.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(sheet + panel, /只列前|PREVIEW_LIMIT|\.more\b/);
  assert.doesNotMatch(sheet, /reading\(\)\?\.chapters|按顺序推定的品目/);
  assert.match(sheet, /\.height\(CHIP_GRID_HEIGHT\)/);
  assert.match(sheet, /this.renderedPicker\?\.range/);
  // 普通 TS 模型不是可观察对象；复用旧 key 会留下上次的选中/终点/起点闭包。
  assert.ok(sheet.includes('`${book.heading}:${this.renderedValue}:${book.chapters[0].quantity}`'));
});

test('the impact view lists later days whose start moves and the progress change', () => {
  const before = projection([day({ date: '2026-11-04', quantity: 4, startChapter: 1 }), day({ date: '2026-11-05', quantity: 3, startChapter: 5 })],
    { progressChapters: 7, nextChapter: 8 });
  const after = projection([day({ date: '2026-11-04', quantity: 3, startChapter: 1 }), day({ date: '2026-11-05', quantity: 3, startChapter: 4 })],
    { progressChapters: 6, nextChapter: 7 });
  const preview = { edit: { taskId: 't', date: '2026-11-04', quantity: 3, baseline: null }, recordRevision: 1, impact: {
    before, after, requiresReaffirmation: true, changedDays: [
      { date: '2026-11-04', oldStart: 1, newStart: 1, startChanged: false, oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0 },
      { date: '2026-11-05', oldStart: 5, newStart: 4, startChanged: true, oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0 },
    ] } };
  assert.deepEqual(impactView(preview, '法华经', titles, '品'), {
    heading: '11月4日 · 法华经 · 从 4 品 改为 3 品',
    title: '这次修改会改变之后的品目',
    count: '之后 1 天推定读到的品目会变',
    countParts: [
      { text: '之后 ', strong: false },
      { text: '1 天', strong: true },
      { text: '推定读到的品目会变', strong: false },
    ],
    rows: [
      { date: '11月4日', quantity: '3', start: '第1品 序品（不变）', books: '—', edited: true },
      { date: '11月5日', quantity: '3', start: '第5品 药草喻品 → 第4品 信解品', books: '—', edited: false },
    ],
    books: '完整部数不变，共 5 部',
    booksParts: [
      { text: '完整部数不变，共 ', strong: false },
      { text: '5 部', strong: true },
    ],
    completions: [],
    progress: '当前进度 7 / 8 品 → 6 / 8 品，下次第7品 化城喻品',
    progressParts: [
      { text: '当前进度 7 / 8 品 → ', strong: false },
      { text: '6 / 8 品', strong: true },
      { text: '，下次第7品 化城喻品', strong: false },
    ],
    needsReaffirmation: true,
  });
});

test('impactActions makes back primary when reaffirming and confirm primary when only saving', () => {
  assert.equal(typeof sequencePanel.impactActions, 'function');
  assert.deepEqual(sequencePanel.impactActions(true, false), {
    confirm: { label: '确认调整记录', accessibility: '确认调整记录', tone: 'OUTLINE' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOLID' },
  });
  assert.deepEqual(sequencePanel.impactActions(true, true), {
    confirm: { label: '确认调整', accessibility: '确认调整记录', tone: 'OUTLINE' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOLID' },
  });
  assert.deepEqual(sequencePanel.impactActions(false, false), {
    confirm: { label: '保存', accessibility: '保存', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'TEXT' },
  });
  assert.deepEqual(sequencePanel.impactActions(false, true), {
    confirm: { label: '保存', accessibility: '保存', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'TEXT' },
  });
});

test('impact parts join to the spoken lines for both reaffirmation and book-only changes', () => {
  const join = parts => parts.map(part => part.text).join('');
  const before = projection([day({ date: '2026-11-03', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 6, progressAfterDay: 0 })],
    { totalBooks: 6, progressChapters: 0, nextChapter: 1 });
  const after = projection([
    day({ date: '2026-11-02', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 6, progressAfterDay: 0 }),
    day({ date: '2026-11-03', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 7, progressAfterDay: 0 }),
  ], { totalBooks: 7, progressChapters: 0, nextChapter: 1 });
  const bookOnly = impactView({
    edit: { taskId: 't', date: '2026-11-02', quantity: 8, baseline: null },
    recordRevision: 1,
    impact: {
      before, after, requiresReaffirmation: false,
      changedDays: [
        { date: '2026-11-02', oldStart: null, newStart: 1, startChanged: false, oldBooksAfter: null, newBooksAfter: 6, oldDailyBooks: null, newDailyBooks: 1 },
        { date: '2026-11-03', oldStart: 1, newStart: 1, startChanged: false, oldBooksAfter: 6, newBooksAfter: 7, oldDailyBooks: 1, newDailyBooks: 1 },
      ],
    },
  }, '法华经', titles, '品');
  assert.equal(bookOnly.title, '这次修改会改变之后的部数');
  assert.equal(bookOnly.countParts, null);
  assert.equal(join(bookOnly.booksParts), bookOnly.books);
  assert.deepEqual(bookOnly.booksParts.filter(part => part.strong).map(part => part.text), ['7 部']);
  assert.equal(join(bookOnly.progressParts), bookOnly.progress);
  assert.deepEqual(bookOnly.progressParts.filter(part => part.strong).map(part => part.text), ['0 / 8 品']);

  const manyDays = Array.from({ length: 12 }, (_, i) => ({
    date: `2026-11-${String(i + 10).padStart(2, '0')}`, oldStart: 1, newStart: 2, startChanged: true,
    oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0,
  }));
  const many = baselineImpactView({
    edit: { taskId: 't', date: null, quantity: 0, baseline: { completedBooks: 1, progressChapters: 2 } },
    impact: { before: projection([]), after: projection([]), requiresReaffirmation: true, changedDays: manyDays },
  }, '法华经', titles, '卷', { completedBooks: 0, progressChapters: 0 }, { completedBooks: 1, progressChapters: 2 });
  assert.equal(many.title, '这次修改会改变之后的卷');
  assert.equal(join(many.countParts), many.count);
  assert.deepEqual(many.countParts.filter(part => part.strong).map(part => part.text), ['12 天']);
});

test('adding a whole round to an old day moves book dates without asking to reaffirm', () => {
  // 补记整轮后起始品不变，但完成部次与日期会变，仍须展示影响。
  const before = projection([
    day({ date: '2026-11-03', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 6, progressAfterDay: 0 }),
  ], { totalBooks: 6, progressChapters: 0, nextChapter: 1 });
  const after = projection([
    day({ date: '2026-11-02', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 6, progressAfterDay: 0 }),
    day({ date: '2026-11-03', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 7, progressAfterDay: 0 }),
  ], { totalBooks: 7, progressChapters: 0, nextChapter: 1 });
  const preview = { edit: { taskId: 't', date: '2026-11-02', quantity: 8, baseline: null }, recordRevision: 1, impact: {
    before, after, requiresReaffirmation: false, changedDays: [
      { date: '2026-11-02', oldStart: null, newStart: 1, startChanged: false, oldBooksAfter: null, newBooksAfter: 6, oldDailyBooks: null, newDailyBooks: 1 },
      { date: '2026-11-03', oldStart: 1, newStart: 1, startChanged: false, oldBooksAfter: 6, newBooksAfter: 7, oldDailyBooks: 1, newDailyBooks: 1 },
    ] } };
  const view = impactView(preview, '法华经', titles, '品');
  assert.deepEqual(view.completions, ['第 6 部完成日期 11月3日 → 11月2日', '第 7 部于 11月3日 完成（新增）']);
  assert.deepEqual(view.rows.map(row => row.books), ['— → 完成第 6 部', '完成第 6 部 → 完成第 7 部']);
  assert.equal(view.books, '完整部数 6 部 → 7 部');
  assert.equal(view.needsReaffirmation, false);
  assert.equal(view.count, null);
  assert.equal(showsBookChange(preview), true);
});

test('completing a book only on the edited date saves normally', () => {
  for (const oldDailyBooks of [0, null]) {
    const before = projection(oldDailyBooks === null ? [] : [day({ quantity: 2, startChapter: 6,
      progressAfterDay: 7, nextChapterAfterDay: 8 })], { progressChapters: 7, nextChapter: 8 });
    const after = projection([day({ quantity: 3, startChapter: 6, booksCompletedOnDay: 1,
      booksAfterDay: 6, progressAfterDay: 0, nextChapterAfterDay: 1 })],
    { totalBooks: 6, progressChapters: 0, nextChapter: 1 });
    const preview = { edit: { taskId: 't', date: D, quantity: 3 }, impact: {
      before, after, requiresReaffirmation: false, changedDays: [
        { date: D, oldStart: oldDailyBooks === null ? null : 6, newStart: 6, startChanged: false,
          oldBooksAfter: oldDailyBooks === null ? null : 5, newBooksAfter: 6, oldDailyBooks, newDailyBooks: 1 },
      ],
    } };
    assert.equal(showsBookChange(preview), false);
    assert.equal(impactView(preview, '法华经', titles, '品').count, null);
  }
});

test('book changes on other dates depend on either cumulative or daily books', () => {
  for (const change of [{ newBooksAfter: 6 }, { newDailyBooks: 1 }]) {
    const preview = { edit: { taskId: 't', date: '2026-11-06', quantity: 3 }, impact: {
      before: projection([]), after: projection([]), requiresReaffirmation: false,
      changedDays: [{ date: D, oldBooksAfter: 5, newBooksAfter: 5,
        oldDailyBooks: 0, newDailyBooks: 0, ...change }],
    } };
    assert.equal(showsBookChange(preview), true);
  }
});

test('a preview is only good for the input it was computed for', () => {
  const preview = { edit: { taskId: 't', date: D, quantity: 2, baseline: null }, recordRevision: 1, impact: null };
  assert.deepEqual([previewFits(preview, 't', D, 2), previewFits(preview, 't', D, 3), previewFits(null, 't', D, 2)], [true, false, false]);
});

test('conflicts list the days whose saved start no longer matches', () => {
  assert.deepEqual(conflictLines([{ date: '2026-11-06', confirmedStart: 2, projectedStart: 5 }], titles, '品'),
    ['11月6日：保存时从第2品 方便品起，现在推出第5品 药草喻品']);
});

test('the count field reads the number with its unit', () => {
  assert.equal(chapterCountText(3, '品'), '3 品');
});

test('a one-chapter reach names the chapter once, without an arrow', () => {
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 3 }, 1, titles, '品').titles, '譬喻品');
});

test('waiting label and moved-days note follow the scripture unit', () => {
  assert.equal(sequencePanel.sequenceSaveAction(D, D, null, '卷', false).label, '填写卷数后保存');
});
