// Node checks layout bindings and executes the host's navigation callback; device geometry still needs acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { SheetSessions } from '../entry/src/main/ets/presentation/SheetSessions.ts';

const read = name => readFileSync(new URL(`../entry/src/main/ets/pages/${name}.ets`, import.meta.url), 'utf8');
const free = read('today/FreeSheet');
const today = read('today/TodayPage');
const section = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end));

test('plus menu items share padding and a start-aligned parent', () => {
  const menu = section(today, '  addMenu(): void {', '  pageHead(): void {');
  const paddings = [...menu.matchAll(/\.padding\(\{ left: (\d+), right: (\d+), top: (\d+), bottom: (\d+) \}\)/g)];
  assert.equal(paddings.length, 2);
  assert.deepEqual(paddings[0].slice(1), paddings[1].slice(1));
  assert.match(menu, /\}\s*\.alignItems\(HorizontalAlign.Start\)\s*\.padding\(\{ top: 6, bottom: 6 \}\)/);
});

test('empty and deletion copy are bound to the presentation layer', () => {
  assert.match(free, /Text\(FREE_EMPTY_LIBRARY\)/);
  assert.match(free, /Text\(freeDeleteWarning\(this.date, this.today\)\)/);
});

test('chapter names and accessibility use the shared label with the selected unit', () => {
  assert.match(free, /this.segmentUnit = state.segmentUnit/);
  assert.equal([...free.matchAll(/chapterLabel\(chapter.ordinal, chapter.title, this.segmentUnit\)/g)].length, 4);
  assert.doesNotMatch(free, /第\$\{chapter.ordinal\}品/);
});

test('scripture chips align left and chapter grid has a cap without fixed height', () => {
  const chips = section(free, '  scriptureChoices(): void {', '  chapterChoices(): void {');
  assert.match(chips, /\.align\(Alignment.Start\)/);
  const choices = section(free, '  chapterChoices(): void {', '  deleteConfirmation(): void {');
  assert.match(choices, /\.constraintSize\(\{ maxHeight: 162 \}\)/);
  assert.doesNotMatch(choices, /\.height\(162\)/);
  assert.match(choices, /\.height\(108\)/);
  assert.equal([...choices.matchAll(/\.height\(BUTTON_HEIGHT\)/g)].length, 2);
  assert.equal([...choices.matchAll(/\.responseRegion\(TOUCH_REGION\)/g)].length, 2);
  assert.doesNotMatch(choices, /\.padding\(\{ top: 4, bottom: 4 \}\)/);
});

test('today free heading is a small muted secondary label', () => {
  assert.match(today, /Text\('今天的自由选品'\)\.fontSize\(FS_NOTE\)\.fontColor\(\$r\('app.color.muted'\)\)/);
});

test('create scripture pop reopens through a fresh host request for the original date', () => {
  const source = read('record/DaySheetHost');
  const method = section(source, '  private disappeared(', '  private switchToFree(');
  const Host = new Function(`${stripTypeScriptTypes(`class Host { ${method} }`)}; return Host;`)();
  for (const result of ['new-scripture', undefined, null, '', 42]) {
    const host = new Host();
    host.alive = true;
    host.sessions = new SheetSessions();
    const original = { id: 4, kind: 'FREE', date: '2026-11-06', task: null, scriptureId: null, dayScriptureIds: ['old'] };
    const session = host.sessions.open(original);
    host.active = original;
    host.createAfterClose = session;
    host.freeFlow = { dispose() {} };
    const opened = [];
    host.open = request => opened.push(request);
    let onPop;
    host.stack = { pushPathByName(name, param, callback) {
      assert.equal(name, 'scripture-edit'); assert.deepEqual(param, { scriptureId: null });
      assert.equal(host.sessions.current, null, 'sheet cleanup must precede navigation');
      onPop = callback;
    } };
    host.disappeared(session);
    assert.equal(typeof onPop, 'function');
    onPop({ result });
    assert.deepEqual(opened, result === 'new-scripture' ? [{ ...original, id: 5, scriptureId: result }] : []);
    host.alive = false;
    onPop({ result: 'late' });
    assert.equal(opened.length, result === 'new-scripture' ? 1 : 0);
  }
});
