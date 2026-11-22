// Line classification against real edits: what a device test can observe decides structural vs style.
import test from 'node:test';
import assert from 'node:assert/strict';
import { git } from '../scripts/impact-git.mjs';
import { loadSources, selectAffected, classifyPage } from '../scripts/affected.mjs';
import { CASES } from '../scripts/impact-map.mjs';
import { symbolKinds, parseDiff } from '../scripts/impact-source.mjs';

const sources = loadSources();
const page = name => `entry/src/main/ets/pages/${name}.ets`;
const select = (...changes) => selectAffected(changes, sources);
const ids = result => result.deviceCases.map(c => c.id);

// interaction attribute) only take screenshots; edits to handlers, state and scrolling must stay structural.
const fromCommit = (sha, path) => {
  const read = rev => { try { return git(['show', `${rev}:${path}`]); } catch { return ''; } };
  return { path, oldText: read(`${sha}^`), newText: read(sha),
    diff: parseDiff(git(['diff', '-w', '-U0', '--no-color', '--no-renames', `${sha}^`, sha, '--', path])) };
};

test('visual-only edits from history select no functional device cases', () => {
  for (const [sha, file, kind] of [
    ['add3f8d', 'Icon', 'style'], // @Param default color used only in paint attributes
    ['c0ca967', 'Icon', 'style'],
    ['52b3f2c', 'settings/SettingsPage', 'style'], // Toggle selectedColor
    ['52b3f2c', 'Theme', 'style'], // constants derived from other numeric constants
    ['9cc84fb', 'PressFeedback', 'style'], // a new modifier class that only paints
    ['9cc84fb', 'today/TaskRow', 'style'], // switching between paint-only modifiers
    ['c0ca967', 'form/FormParts', 'style'], // SaveBarFrame class and ChoiceFrame arguments
    ['c86e465', 'history/HistoryPage', 'layout'], // ButtonType swaps and press modifiers; a new heightAdaptivePolicy is layout
    ['c86e465', 'today/TodayPage', 'layout'], // plain wrapper containers with padding
  ]) {
    const r = select(fromCommit(sha, page(file)));
    assert.equal(r.files[0].kind, kind, `${sha} ${file}`);
    assert.ok(r.deviceCases.every(c => CASES.find(item => item.id === c.id).check === 'layout'), `${sha} ${file}: ${ids(r)}`);
  }
});

test('handler, state and scroll edits from history stay structural and keep their scope', () => {
  for (const [sha, file, count] of [['ee2b520', 'today/TodayPage', 31], ['c0ca967', 'task/TaskEditPage', 22], ['73cc095', 'task/TaskEditPage', 22]]) {
    const r = select(fromCommit(sha, page(file)));
    assert.equal(r.files[0].kind, 'structural', `${sha} ${file}`);
    assert.ok(ids(r).length >= count, `${sha} ${file}: ${ids(r).length}`);
  }
});

test('a field default is visual only when every use paints; enum and modifier swaps need visual targets', () => {
  const struct = (field, use) => `@ComponentV2\nexport struct Mark {\n  ${field}\n  build() {\n    Path()${use}\n  }\n}\n`;
  const paint = '.fill(this.color)';
  assert.equal(classifyPage(struct("@Param color: ResourceColor = $r('app.color.ink');", paint), struct("@Param color: ResourceColor = $r('app.color.text');", paint)), 'style');
  const handler = '.fill(this.color).onClick((): void => { log(this.color); })';
  assert.equal(classifyPage(struct("@Param color: ResourceColor = $r('app.color.ink');", handler), struct("@Param color: ResourceColor = $r('app.color.text');", handler)), 'structural');
  assert.equal(classifyPage(struct('@Param count: number = 1;', '.id(`m-${this.count}`)'), struct('@Param count: number = 2;', '.id(`m-${this.count}`)')), 'structural');
  // An arrow-function argument is not a paint-only field: a new transition is motion, never style.
  assert.equal(classifyPage("Button({ buttonId: 'b',\n  onTap: (): void => this.go() })", "Button({ buttonId: 'b',\n  onTap: (): void => this.go() }).transition(appearEffect())"), 'motion');
  assert.equal(classifyPage('Button({ type: ButtonType.Normal }) { Icon({ path: ICON_BACK }) }', 'Button({ type: ButtonType.Circle }) { Icon({ path: ICON_BACK }) }'), 'style');
  assert.equal(classifyPage('TextInput({ text: this.v }).type(InputType.Normal)', 'TextInput({ text: this.v }).type(InputType.Number)'), 'structural');
  const modifiers = (body, use) => `class Frame implements AttributeModifier<CommonAttribute> {\n  applyNormalAttribute(instance: CommonAttribute): void {\n    instance${body};\n  }\n}\nexport const FRAME: Frame = new Frame();\n${use}`;
  assert.equal(classifyPage(modifiers('.borderRadius(8)', 'Text(x).attributeModifier(FRAME)'), modifiers('.borderRadius(12)', 'Text(x).attributeModifier(FRAME)')), 'style');
  assert.equal(classifyPage(modifiers('.borderRadius(8)', 'Text(x)'), modifiers('.borderRadius(8)', 'Text(x).attributeModifier(FRAME)')), 'style');
  assert.equal(classifyPage(modifiers('.borderRadius(8)', 'Text(x)'), modifiers('.enabled(false)', 'Text(x)')), 'structural');
  assert.equal(classifyPage(modifiers('.borderRadius(8)', 'Text(x)'), modifiers('.borderRadius(8)', 'Text(x).attributeModifier(this.custom)')), 'structural');
  assert.equal(classifyPage('Text(x).toggleColor(a)', 'Text(x).toggleColor(b)'), 'structural');
});

test('a plain wrapper container is layout; wrapping into a condition or a looked-up type is not', () => {
  const before = 'List() {\n  ListItem() {\n    Item({ a: 1 })\n  }\n}';
  const wrapped = 'List() {\n  ListItem() {\n    Column() {\n      Item({ a: 1 })\n    }.width(\'100%\').padding({ left: 10 })\n  }\n}';
  assert.equal(classifyPage(before, wrapped), 'layout');
  assert.equal(classifyPage('ListItem() { this.empty() }', "ListItem() {\n  Column() { this.empty() }.width('100%').padding({ left: 10 })\n}"), 'layout');
  assert.equal(classifyPage(before, wrapped.replace('Column() {', 'Scroll() {')), 'structural');
  assert.equal(classifyPage(before, wrapped.replace('Column() {', 'if (this.ready) {').replace(".width('100%').padding({ left: 10 })", '')), 'structural');
  assert.equal(classifyPage(before, wrapped.replace(".padding({ left: 10 })", '.onClick((): void => {})')), 'structural');
  // An unchanged attribute chain after the new closing brace now applies to the wrapper instead of its old owner.
  const chained = 'ListItem() {\n  Item({ a: 1 })\n}\n.attributeModifier(FRAME)';
  assert.equal(classifyPage(chained, "ListItem() {\n  Column() {\n    Item({ a: 1 })\n  }.width('100%')\n.attributeModifier(FRAME)\n}"), 'structural');
});

test('constants derived from numeric constants are style values; derived durations are not', () => {
  assert.deepEqual(symbolKinds('', 'export const CHIP_PITCH: number = MIN_TOUCH + SPACE_S;\n'), { CHIP_PITCH: 'style' });
  assert.deepEqual(symbolKinds('export const H: number = 3 * CHIP_PITCH;\n', 'export const H: number = 4 * (CHIP_PITCH - 1);\n'), { H: 'style' });
  assert.deepEqual(symbolKinds('export const FADE_MS: number = BASE_MS;\n', 'export const FADE_MS: number = 2 * BASE_MS;\n'), { FADE_MS: 'structural' });
  assert.deepEqual(symbolKinds('', 'export const N: number = count();\n'), { N: 'structural' });
});

// Motion: a new or changed transition, or an animateTo wrapped around unchanged statements, reaches only the cases
// that use the animated element (plus screenshots and the large-text layout cases); new logic stays structural.
test('transitions and animateTo wrappers from history are motion; new animation logic stays structural', () => {
  for (const [sha, file] of [
    ['1eee89a', 'settings/SettingsPage'], ['1eee89a', 'settings/DayStartPage'], ['1eee89a', 'task/SequenceTaskFields'],
    ['1eee89a', 'task/TaskCreatePage'], ['4e986db', 'settings/SettingsPage'], ['4e986db', 'scripture/ScripturePickPage'],
  ]) assert.equal(select(fromCommit(sha, page(file))).files[0].kind, 'motion', `${sha} ${file}`);
  for (const [sha, file] of [['1eee89a', 'history/HistoryPage'], ['1eee89a', 'task/TaskManagePage'], ['1eee89a', 'task/TaskEditPage'], ['4e986db', 'task/CountTaskFields']]) {
    assert.equal(select(fromCommit(sha, page(file))).files[0].kind, 'structural', `${sha} ${file}`);
  }
});

test('motion selects the cases that use the animated element, not every case through the screen', () => {
  // Through-screen counts: record sheet 11, settings 12 (structural selected all of them before).
  for (const [sha, file, most] of [['1eee89a', 'today/RecordSheet', 2], ['4e986db', 'settings/SettingsPage', 3]]) {
    const r = select(fromCommit(sha, page(file)));
    assert.equal(r.files[0].kind, 'motion', `${sha} ${file}`);
    assert.ok(ids(r).length <= most, `${sha} ${file}: ${ids(r)}`);
    assert.ok(r.screenshots.length > 0);
  }
});

test('animateTo wrappers compare by their statements; timing of an existing animation keeps its rule', () => {
  const wrap = body => `this.getUIContext().animateTo(expandAnimation(), (): void => { ${body} });`;
  assert.equal(classifyPage('this.shown = false;', wrap('this.shown = false;')), 'motion');
  assert.equal(classifyPage('this.shown = false;', wrap('this.shown = true;')), 'structural');
  assert.equal(classifyPage(".onClick((): void => this.go(row.id))", ".onClick((): void => { this.getUIContext().animateTo(expandAnimation(), (): void => this.go(row.id)); })"), 'motion');
  assert.equal(classifyPage('onSelect: (v: string): void => { this.kind = v; this.errors = []; }',
    'onSelect: (v: string): void => {\n  this.getUIContext().animateTo(expandAnimation(), (): void => {\n    this.kind = v; this.errors = [];\n  });\n}'), 'motion');
  assert.equal(classifyPage('this.update();', 'this.getUIContext().animateTo(expandAnimation(), apply);'), 'structural');
  const timed = ms => `this.getUIContext().animateTo({ duration: ${ms}, curve: Curve.EaseOut }, (): void => { this.shown = false; });`;
  assert.equal(classifyPage(timed(250), timed(200)), 'style');
  assert.equal(classifyPage(timed(250), timed(600)), 'structural');
  assert.equal(classifyPage('Text(x).id(\'a\')', 'Text(x).id(\'a\').transition(appearEffect())'), 'motion');
});

// 调用处只多传或改一个“只用来画样子”的参数（组件里该参数只出现在绘制属性中），只截图；参数参与判断或交互的仍算结构改动。
// 颜色与图片资源的替换同样只是样子；文案资源仍按文字处理（2026-11-22 用户：纯文字、纯图片、纯 logo 不该选满整屏）。
test('a call-site argument for a paint-only param is style; one that drives logic stays structural', () => {
  const ctx = { layout: [], paintParams: new Map([['Mark', new Set(['seam', 'tint'])]]) };
  assert.equal(classifyPage("Mark({ state: 'A', size: 64 })", "Mark({ state: 'A', size: 64, seam: true })", undefined, ctx), 'style');
  assert.equal(classifyPage("Mark({ state: 'A', seam: false })", "Mark({ state: 'A', seam: true })", undefined, ctx), 'style');
  assert.equal(classifyPage("Mark({ state: 'A' })", "Mark({ state: 'A', tint: $r('app.color.ink') })", undefined, ctx), 'style');
  // 不在名单里的参数（如 state、onTap）仍是结构改动。
  assert.equal(classifyPage("Mark({ state: 'A' })", "Mark({ state: 'A', open: true })", undefined, ctx), 'structural');
  assert.equal(classifyPage("Mark({ state: 'A' })", "Mark({ state: 'B', seam: true })", undefined, ctx), 'text');
  assert.equal(classifyPage("Mark({ state: 'A' })", "Mark({ state: 'A', seam: true })", undefined, { layout: [] }), 'structural');
});

test('swapping a color or image resource is style; a string resource is still text', () => {
  assert.equal(classifyPage("Text(x).fontColor(a ? $r('app.color.gold_text') : $r('app.color.text'))", "Text(x).fontColor($r('app.color.text'))"), 'style');
  assert.equal(classifyPage("Image($r('app.media.lotus_old')).width(72)", "Image($r('app.media.lotus_new')).width(72)"), 'style');
  assert.equal(classifyPage("Text($r('app.string.old_name'))", "Text($r('app.string.new_name'))"), 'structural');
});

test('paint-only params are read from component sources, and the real empty-state lotus edit takes screenshots only', () => {
  const stats = page('stats/StatsPage');
  const text = sources[stats];
  const plain = text.replace("LotusMark({ state: 'EMPTY', markSize: 72, label: '', brandSeam: true })", "LotusMark({ state: 'EMPTY', markSize: 72, label: '' })");
  assert.notEqual(plain, text, 'the empty-state lotus passes brandSeam');
  const r = select({ path: stats, oldText: plain, newText: text });
  assert.equal(r.files[0].kind, 'style');
  assert.deepEqual(ids(r), []);
  assert.ok(r.screenshots.includes('stats-list'), r.screenshots.join());
  // label 是读屏文字（不是绘制属性），改它仍不算纯样式。
  const label = select({ path: stats, oldText: text, newText: text.replace("markSize: 72, label: '', brandSeam: true", "markSize: 72, label: '莲花', brandSeam: true") });
  assert.notEqual(label.files[0].kind, 'style');
});

// 默认收窄（2026-11-22 用户要求）：界面描述里的改动，只要不碰事件、状态、条件、循环、查找用的 id 与显示数据，
// 就只截图或只按改到的文字找用例；碰到这些才是结构改动。build() 以外的方法、字段仍按结构改动。
test('edits inside build that touch no logic are style or text; logic, ids and shown data stay structural', () => {
  const ui = body => `@ComponentV2\nexport struct P {\n  @Local v: number = 0;\n  build() {\n    Column() {\n${body}\n    }\n  }\n  private go(): void {\n    this.v = 1;\n  }\n}\n`;
  const base = "      Text('标题').fontSize(FS_BODY)";
  // 新增一行纯文字说明、一张图、一个包裹容器：不选功能用例。
  assert.equal(classifyPage(ui(base), ui(`${base}\n      Text('一行新的说明').fontColor($r('app.color.muted'))`)), 'text');
  assert.equal(classifyPage(ui(base), ui(`${base}\n      Image($r('app.media.lotus')).width(72)`)), 'style');
  assert.equal(classifyPage(ui(base), ui(`      Row() {\n${base}\n      }.width('100%')`)), 'layout');
  assert.equal(classifyPage(ui(base), ui(`${base}\n      Divider().color($r('app.color.rule'))`)), 'style');
  // 碰逻辑的仍是结构改动。
  assert.equal(classifyPage(ui(base), ui(`${base}.onClick((): void => this.go())`)), 'structural');
  assert.equal(classifyPage(ui(base), ui(`      if (this.v > 0) {\n${base}\n      }`)), 'structural');
  assert.equal(classifyPage(ui(base), ui(`${base}\n      Text(this.v.toString())`)), 'structural');
  assert.equal(classifyPage(ui(base), ui(`${base}.enabled(this.v > 0)`)), 'structural');
  assert.equal(classifyPage(ui(base), ui(base).replace('this.v = 1;', 'this.v = 2;')), 'structural');
});

test('a presentation edit adding on-screen hints with enum codes selects no functional cases', () => {
  // daf1555 给 TaskForm 加了 kindHint：中文提示没有测试引用；'SEQUENTIAL' 这类代号不是界面文字，不能撞上测试数据。
  const r = select(fromCommit('daf1555', 'entry/src/main/ets/presentation/TaskForm.ts'));
  assert.deepEqual(ids(r), []);
  assert.ok(r.screenshots.includes('task-form'), r.screenshots.join());
});

// 结构改动也定向（2026-11-22 用户要求）：改在方法或字段里，顺着调用找到用到它的界面块，只选经过那几块的用例；
// 只有页面一打开就会运行的生命周期代码仍要整屏。
test('a method or field edit narrows to the builders that use it; lifecycle code stays whole-screen', () => {
  const path = page('today/TaskRow');
  const view = (method, setup = 'this.ready = true;') => ['@ComponentV2', 'export struct TaskRow {', '  @Local zzCount: number = 0;',
    '  aboutToAppear(): void {', `    ${setup}`, '  }',
    '  private zzBump(): void {', `    ${method}`, '  }',
    '  @Builder', '  head(): void {', '    Row() {', "      Button() { Icon({ path: ICON_SETTINGS }) }.id('today-settings').onClick((): void => this.zzBump())", '    }', '  }',
    '  @Builder', '  foot(): void {', '    Row() {', "      Row() {}.id('zz-unseen')", '    }', '  }',
    '  build() {', '    Column() {', '      this.head()', '      this.foot()', '    }', '  }', '}', ''].join('\n');
  const all = CASES.filter(c => c.check === 'functional' && c.screens.includes('today')).map(c => c.id);
  const method = select({ path, oldText: view('this.zzCount++;'), newText: view('this.zzCount += 2;') });
  assert.equal(method.files[0].kind, 'structural');
  const functional = ids(method).filter(id => CASES.find(c => c.id === id).check === 'functional');
  assert.ok(functional.includes('SettingsUi#settingsIsOnlyReachedFromTodayTab'), functional.join());
  assert.ok(functional.length < all.length, `${functional.length} of ${all.length}`);
  const lifecycle = select({ path, oldText: view('this.zzCount++;'), newText: view('this.zzCount++;', 'this.ready = false;') });
  assert.deepEqual(ids(lifecycle).filter(id => CASES.find(c => c.id === id).check === 'functional').sort(), [...all].sort());
});

test('sheet and keyboard options are logic even though they only look like settings', () => {
  // 9e0bca5：记录面板改了 keyboardAvoidMode，决定键盘弹起时保存按钮还点不点得到，不能只截图。
  const r = select(fromCommit('9e0bca5', page('today/TodayPage')));
  assert.notEqual(r.files[0].kind, 'style');
  assert.ok(ids(r).some(id => CASES.find(c => c.id === id).check === 'functional'), ids(r).join());
});

// 测试里带文字或 id 条件的按类型查找（ON.type('Text').text('已归档')）只找那一个元素，新加一行别的文字碰不到它；
// 只按类型或位置找的（Scroll、DatePicker）才算整屏查找（2026-11-22）。
test('adding a plain text line or a divider to a page selects no functional cases', () => {
  const today = page('today/TodayPage'), text = sources[today];
  const anchor = "Text('今天的自由选品')";
  assert.ok(text.includes(anchor));
  const r = select({ path: today, oldText: text, newText: text.replace(anchor, `${anchor}\n              Text('一行新说明').fontSize(FS_NOTE)`) });
  assert.deepEqual(ids(r).filter(id => CASES.find(c => c.id === id).check === 'functional'), []);
  const scroll = select({ path: today, oldText: text, newText: text.replace(anchor, `${anchor}\n              Scroll() {}`) });
  assert.ok(ids(scroll).length > 3, 'a new Scroll can shift the tests that take the first Scroll');
});

// 共享组件也按改到的文字与组件收窄（2026-11-22）：改今日行里的一句话或加一行说明，不再扩到所有用到它的页面。
test('a text edit or a new line in a shared component no longer reaches every case on its screens', () => {
  const row = page('today/TaskRow'), text = sources[row];
  const lit = /Text\('([^'\n]{2,})'\)/.exec(text);
  const functional = r => ids(r).filter(id => CASES.find(c => c.id === id).check === 'functional');
  const all = CASES.filter(c => c.check === 'functional' && c.screens.includes('today')).length;
  if (lit) {
    const r = select({ path: row, oldText: text, newText: text.replace(lit[0], `Text('${lit[1]}改')`) });
    assert.ok(functional(r).length < all / 2, functional(r).join());
  }
  const parts = page('form/FormParts'), form = sources[parts];
  const anchor = /\n(\s*)Text\(this\.note\)/.exec(form);
  assert.ok(anchor, 'FormParts has a note line');
  const added = select({ path: parts, oldText: form, newText: form.replace(anchor[0], `\n${anchor[1]}Divider()${anchor[0]}`) });
  assert.deepEqual(functional(added), []);
});

test('template pieces of a composed sentence still find the cases that tap the whole sentence', () => {
  // 6e762a3 改了按钮文字模板“将{哪天}设为 {数量}”；测试点的是整句“将今日设为 700 声”，两个字的片段“设为”也要算引用。
  const r = select(fromCommit('6e762a3', 'entry/src/main/ets/presentation/RecordPanel.ts'));
  assert.ok(ids(r).some(id => id.startsWith('TodayUi#')), ids(r).join());
});
