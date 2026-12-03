import test from 'node:test';
import assert from 'node:assert/strict';
import * as sequencePanel from '../entry/src/main/ets/presentation/SequencePanel.ts';
import { readFileSync } from 'node:fs';
import { projectSequential } from '../entry/src/main/ets/domain/Sequential.ts';
import {
  baselineImpactView, chapterCountText, conflictLines, impactView, parseChapters, previewFits, readingLines,
  sequenceDeleteNote, sequenceDeleteTitle, sequencePrefill, sequenceSaveAction, showsBookChange, stepChapters
} from '../entry/src/main/ets/presentation/SequencePanel.ts';

test('sequence subtitle segments use concise date and unit prompt across today and history', () => {
  assert.equal(typeof sequencePanel.sequenceTitleSegments, 'function');
  for (const [date, unit] of [['2026-11-10', '品'], ['2026-11-09', '卷']]) {
    const segments = sequencePanel.sequenceTitleSegments(date, '2026-11-10', unit);
    const day = date === '2026-11-10' ? '11月10日' : '11月9日';
    assert.deepEqual(segments, [`${day} ·`, `读到第几${unit}`]);
    assert.equal(segments.join(' '), `${day} · 读到第几${unit}`);
  }
});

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
  assert.equal(picker.startBook, 6);
  assert.equal(picker.startChapter, 7);
  assert.equal(picker.nextBookNumber, 7);
  assert.equal(picker.spansNextBook, true);
  assert.equal(picker.books[1].heading, '第 7 部');
  assert.deepEqual(picker.books[0].chapters.slice(0, 6).map(c => c.state), Array(6).fill('READ'));
  assert.deepEqual(picker.books.flatMap(b => b.chapters).filter(c => c.selected).map(c => c.id),
    ['sequence-chapter-0-7', 'sequence-chapter-0-8', 'sequence-chapter-1-1', 'sequence-chapter-1-2']);
  assert.equal(picker.books[1].chapters[1].end, true);
  assert.equal(picker.books[1].chapters[1].accessibility, '第2品 方便品，已选');
  assert.equal(picker.books[0].chapters[0].accessibility, '第1品 序品，已读');
  assert.equal(picker.books[0].chapters[6].start, true);
  assert.equal(picker.books[1].chapters[1].quantity, 4);
  assert.equal(picker.range, '第 7 品～第 7 部第 2 品');
  assert.equal(picker.titles, '化城喻品 至 方便品');
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 3 }, 5, titles, '品').range, '第 3～7 品');
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 3 }, 5, titles, '品').spansNextBook, false);
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 2 }, 1, titles, '品').range, '第 2 品');
  assert.equal(sequencePanel.sequencePicker({ book: 6, chapter: 1 }, 2, titles, '品').range, '第 1～2 品');
  const large = sequencePanel.sequencePicker({ book: 6, chapter: 3 }, 1000000, titles, '品');
  assert.equal(large.books.flatMap(b => b.chapters).some(c => c.end), false);
  assert.equal(large.range, '第 3 品～第 125006 部第 2 品');
});

test('baseline impact shares rows, totals, subtitle and outer nextText without an edited date', () => {
  const after = { completedBooks: 4, progressChapters: 1 };
  const preview = { edit: { taskId: 't', date: null, quantity: 0, baseline: after }, impact: {
    before: projection([day()]), after: projection([day()]), requiresReaffirmation: true,
    changedDays: [{ date: D, oldStart: 3, newStart: 6, startChanged: true, oldDailyBooks: 0, newDailyBooks: 0, oldBooksAfter: 5, newBooksAfter: 5 }],
  } };
  const result = baselineImpactView(preview, titles, '品');
  assert.equal(result.title, '影响 1 天已有记录');
  assert.equal(result.subtitle, '每天品数不变');
  assert.deepEqual(result.rows, [{
    date: '11月7日', from: '第3品', to: '第6品', accessibility: '11月7日，起始品从第3品改为第6品',
  }]);
  assert.deepEqual(result.totals, []);
  assert.equal(result.nextText, '第 5 品 · 药草喻品');
  preview.impact.changedDays = [];
  preview.impact.before = projection([], { totalBooks: 3, nextChapter: 7 });
  preview.impact.after = projection([], { totalBooks: 4, nextChapter: 2 });
  preview.impact.requiresReaffirmation = false;
  const emptyDays = baselineImpactView(preview, titles, '品');
  assert.equal(emptyDays.title, '累计部数会变');
  assert.equal(emptyDays.subtitle, '已记品目不变');
  assert.deepEqual(emptyDays.rows, []);
  assert.deepEqual(emptyDays.totals, [
    { label: '完整部数', from: '3', to: '4 部', accessibility: '完整部数从 3 部改为 4 部' },
  ]);
  assert.equal(emptyDays.nextText, '第 2 品 · 方便品');
});

test('reading, impact and conflict lines use default chapter names only once', () => {
  const defaults = ['第1卷', '第2卷'];
  const lines = readingLines(day({ chapterPreview: [1, 2], nextChapterAfterDay: 1 }), defaults, 2, '卷');
  assert.deepEqual(lines.chapters, defaults);
  assert.equal(lines.next, '续读 第1卷');
  assert.deepEqual(conflictLines([{ date: D, confirmedStart: 1, projectedStart: 2 }], defaults, '卷'),
    ['11月7日：保存时从第1卷起，现在推出第2卷']);
  const preview = { edit: { taskId: 't', date: '2026-11-06', quantity: 1 }, impact: {
    before: projection([day()], { nextChapter: 1 }), after: projection([day()], { nextChapter: 2 }),
    requiresReaffirmation: true, changedDays: [{ date: D, oldStart: 1, newStart: 2, startChanged: true,
      oldDailyBooks: 0, newDailyBooks: 0, oldBooksAfter: 5, newBooksAfter: 5 }],
  } };
  const impact = impactView(preview, defaults, '卷');
  assert.equal(impact.title, '影响 1 天已有记录');
  assert.equal(impact.subtitle, '每天卷数不变');
  assert.deepEqual(impact.rows, [{
    date: '11月7日', from: '第1卷', to: '第2卷', accessibility: '11月7日，起始卷从第1卷改为第2卷',
  }]);
  const noRows = baselineImpactView({
    edit: { taskId: 't', date: null, quantity: 0 },
    impact: { before: projection([], { nextChapter: 1 }), after: projection([], { nextChapter: 2 }), requiresReaffirmation: false, changedDays: [] },
  }, defaults, '卷');
  assert.deepEqual(noRows.totals, []);
  assert.equal(noRows.nextText, '第 2 卷 · 第2卷');
});

test('the panel starts from what the day holds, else the goal, else one', () => {
  assert.equal(sequencePrefill(task({ actual: 3 })), '3');
  assert.equal(sequencePrefill(task()), '2');
  assert.equal(sequencePrefill(task({ target: null })), '1');
});

test('chapter counts are positive whole numbers and emptying never triggers delete', () => {
  assert.deepEqual(parseChapters('2', false), { value: 2, error: null });
  assert.deepEqual(parseChapters('', true), { value: null, error: null });
  assert.deepEqual(parseChapters('0', true), { value: null, error: '0 不算记录' });
  assert.deepEqual(parseChapters('0', false), { value: null, error: '0 不算记录' });
  assert.deepEqual(parseChapters('1.5', true), { value: null, error: '请填写整数' });
  assert.deepEqual(parseChapters('1000001', true), { value: null, error: '单日最多 1,000,000' });
});

test('the minus button stops at one and plus counts up', () => {
  assert.deepEqual([stepChapters(2, -1), stepChapters(1, -1), stepChapters(2, 1)], [1, 1, 3]);
});

test('the save button sets the day and stays disabled when empty instead of morphing into delete', () => {
  assert.deepEqual(sequenceSaveAction(D, D, 2, '品', false), { label: '今日记为 2 品', enabled: true, danger: false });
  assert.deepEqual(sequenceSaveAction(D, D, 0, '品', true), { label: '填写品数后保存', enabled: false, danger: false });
  assert.deepEqual(sequenceSaveAction(D, D, null, '品', true), { label: '填写品数后保存', enabled: false, danger: false });
  assert.equal(sequenceSaveAction('2026-11-06', D, 2, '品', false).label, '11月6日记为 2 品');
});

test('sequence delete confirmation names the day, count and rollback chapter', () => {
  assert.equal(sequenceDeleteTitle(D, D, 3, '品'), '删除今日 3 品记录？');
  assert.equal(sequenceDeleteTitle('2026-11-06', D, 3, '品'), '删除11月6日 3 品记录？');
  assert.equal(sequenceDeleteNote({ book: 1, chapter: 1 }, 3, 13, '品'), '进度将退回第 1 品');
  assert.equal(sequenceDeleteNote({ book: 1, chapter: 11 }, 3, 13, '品'), '累计减少 1 部，退回第 11 品');
});

test('the reading lines name each chapter and where the reading will stand', () => {
  assert.deepEqual(readingLines(day(), titles, 8, '品'), {
    chapters: ['第3品 譬喻品', '第4品 信解品'],
    after: '读完后 第 6 部 · 4 / 8 品', next: '续读 第5品 药草喻品', finished: null,
  });
  const projected = projectSequential(8, { completedBooks: 5, progressChapters: 4 }, [{ date: D, quantity: 20 }]);
  const long = readingLines(projected.days[0], titles, 8, '品');
  assert.deepEqual(long.chapters, [5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8]
    .map(ordinal => `第${ordinal}品 ${titles[ordinal - 1]}`));
  assert.equal('more' in long, false);
  assert.equal(long.finished, '读完 3 部');
  assert.equal(readingLines(day({ booksCompletedOnDay: 1 }), titles, 8, '品').finished, '读完一部');
  assert.equal(long.after, '读完后 第 9 部 · 0 / 8 品');
});

test('sequence sheet uses 5-column jade grid, bare summary+stepper row and no redundant footer progress line', () => {
  const sheet = readFileSync(new URL('../entry/src/main/ets/pages/today/SequenceSheet.ets', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../entry/src/main/ets/presentation/SequencePanel.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(sheet + panel, /只列前|PREVIEW_LIMIT|\.more\b/);
  assert.doesNotMatch(sheet, /reading\(\)\?\.chapters|按顺序推定的品目|renderedPicker\?\.after|renderedPicker\?\.next/);
  assert.match(sheet, /this\.gridHeight\(\)/);
  assert.match(sheet, /this\.renderedPicker\?\.range/);
  assert.match(sheet, /id\('sequence-minus'\)/);
  assert.match(sheet, /id\('sequence-plus'\)/);
  assert.match(sheet, /id\('record-delete-trigger'\)/);
  assert.ok(sheet.includes('`${book.heading}:${this.renderedValue}:${book.chapters[0].quantity}`'));
});

test('the impact view lists only later days whose start moves and changed totals', () => {
  const before = projection([day({ date: '2026-11-04', quantity: 4, startChapter: 1 }), day({ date: '2026-11-05', quantity: 3, startChapter: 5 })],
    { progressChapters: 7, nextChapter: 8 });
  const after = projection([day({ date: '2026-11-04', quantity: 3, startChapter: 1 }), day({ date: '2026-11-05', quantity: 3, startChapter: 4 })],
    { progressChapters: 6, nextChapter: 7 });
  const preview = { edit: { taskId: 't', date: '2026-11-04', quantity: 3, baseline: null }, recordRevision: 1, impact: {
    before, after, requiresReaffirmation: true, changedDays: [
      { date: '2026-11-04', oldStart: 1, newStart: 1, startChanged: false, oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0 },
      { date: '2026-11-05', oldStart: 5, newStart: 4, startChanged: true, oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0 },
    ] } };
  assert.deepEqual(impactView(preview, titles, '品'), {
    title: '影响 1 天已有记录',
    subtitle: '每天品数不变',
    rows: [
      { date: '11月5日', from: '第5品', to: '第4品', accessibility: '11月5日，起始品从第5品改为第4品' },
    ],
    totals: [],
    nextText: '第 7 品 · 化城喻品',
    needsReaffirmation: true,
  });
});

test('impactActions uses 确认保存 / 仍然保存 with borderless soft-pill 返回修改', () => {
  assert.equal(typeof sequencePanel.impactActions, 'function');
  assert.deepEqual(sequencePanel.impactActions(true), {
    confirm: { label: '仍然保存', accessibility: '仍然保存', tone: 'OUTLINE' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOFT' },
  });
  assert.deepEqual(sequencePanel.impactActions(false), {
    confirm: { label: '确认保存', accessibility: '确认保存', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOFT' },
  });
});

test('impact title and totals follow reaffirmation count and book-only changes', () => {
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
  }, titles, '品');
  assert.equal(bookOnly.title, '累计部数会变');
  assert.equal(bookOnly.subtitle, '已记品目不变');
  assert.deepEqual(bookOnly.rows, []);
  assert.deepEqual(bookOnly.totals, [
    { label: '完整部数', from: '6', to: '7 部', accessibility: '完整部数从 6 部改为 7 部' },
    { label: '第 6 部完成', from: '11月3日', to: '11月2日', accessibility: '第 6 部完成日期从 11月3日 改为 11月2日' },
    { label: '第 7 部完成', from: null, to: '11月3日（新增）', accessibility: '第 7 部于 11月3日 完成（新增）' },
  ]);
  assert.equal(bookOnly.nextText, '第 1 品 · 序品');

  const manyDays = Array.from({ length: 12 }, (_, i) => ({
    date: `2026-11-${String(i + 10).padStart(2, '0')}`, oldStart: 1, newStart: 2, startChanged: true,
    oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0,
  }));
  const many = baselineImpactView({
    edit: { taskId: 't', date: null, quantity: 0, baseline: { completedBooks: 1, progressChapters: 2 } },
    impact: { before: projection([]), after: projection([]), requiresReaffirmation: true, changedDays: manyDays },
  }, titles, '卷');
  assert.equal(many.title, '影响 12 天已有记录');
  assert.equal(many.subtitle, '每天卷数不变');
  assert.equal(many.rows.length, 12);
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
  const view = impactView(preview, titles, '品');
  assert.equal(view.title, '累计部数会变');
  assert.deepEqual(view.rows, []);
  assert.equal(view.totals[0].from, '6');
  assert.equal(view.totals[0].to, '7 部');
  assert.equal(view.totals[1].label, '第 6 部完成');
  assert.equal(view.totals[1].from, '11月3日');
  assert.equal(view.totals[1].to, '11月2日');
  assert.equal(view.needsReaffirmation, false);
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
    assert.deepEqual(impactView(preview, titles, '品').rows, []);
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
