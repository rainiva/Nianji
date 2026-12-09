// 色值只在 docs/design/design.css 定义；应用资源 color.json 是它的副本，浅色与深色须逐项一致（名称里的 - 换成 _）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const css = read('docs/design/design.css');

// 设计稿的颜色写作 #RRGGBB 或 rgba()；ArkUI 资源写作 #RRGGBB 或 #AARRGGBB。
function arkColor(value) {
  if (value.startsWith('#')) return value.toUpperCase();
  const [r, g, b, a] = value.slice(5, -1).split(',').map(part => Number(part.trim()));
  const hex = n => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(Math.round(a * 255))}${hex(r)}${hex(g)}${hex(b)}`;
}

function designTokens(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  const block = css.slice(start, css.indexOf('}', start));
  const tokens = {};
  for (const [, name, value] of block.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))/g)) tokens[name.replace(/-/g, '_')] = arkColor(value);
  return tokens;
}

function appColors(path) {
  const colors = {};
  for (const { name, value } of JSON.parse(read(path)).color) colors[name] = value.toUpperCase();
  return colors;
}

test('the app colors are the design tokens, in light and in dark', () => {
  assert.equal(arkColor('rgba(43, 42, 39, .38)'), '#612B2A27');
  assert.deepEqual(appColors('entry/src/main/resources/base/element/color.json'), designTokens(':root'));
  assert.deepEqual(appColors('entry/src/main/resources/dark/element/color.json'), designTokens(':root[data-theme="dark"]'));
});

// 主色分两层：浅灰绿 ink_fill 只做实心填充，对纸色不足 3:1；深灰绿 ink 做文字与细线。实心填充不得用 ink。
function etsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? etsFiles(path) : (entry.name.endsWith('.ets') ? [path] : []);
  });
}

function callArguments(source, name) {
  const args = [];
  for (let at = source.indexOf(`${name}(`); at >= 0; at = source.indexOf(`${name}(`, at + 1)) {
    let depth = 0;
    for (let i = at + name.length; i < source.length; i++) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')' && --depth === 0) { args.push(source.slice(at + name.length + 1, i)); break; }
    }
  }
  return args;
}

test('solid fills use ink_fill, and text on a fill appears only beside ink_fill', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  assert.equal(callArguments(".backgroundColor(a ? $r('x') : (b ? $r('y') : z))", '.backgroundColor')[0], "a ? $r('x') : (b ? $r('y') : z)");
  for (const file of etsFiles(pages)) {
    const source = readFileSync(file, 'utf8');
    for (const arg of callArguments(source, '.backgroundColor')) {
      // 例外：未达标满圈、顺序通读 3vp 经卷推进细线、历史页 2vp 细竖签、自由选品经典 Tab 2vp 短墨签均为极细/小圆点装饰且不写字。
      if (file.endsWith('CountCirclesView.ets') && arg === "this.reached ? $r('app.color.ink_fill')\n              : (dot.fill >= 1 ? $r('app.color.ink') : $r('app.color.circle_partial'))") continue;
      if (file.endsWith('TaskRow.ets') && arg === "this.row.reached ? $r('app.color.ink_fill') : $r('app.color.ink')") continue;
      if (file.endsWith('HistoryRow.ets') && arg === "this.row.reached ? $r('app.color.gold_fill') : $r('app.color.ink')") continue;
      if (file.endsWith('FreeSheet.ets') && arg === "$r('app.color.ink')") continue;
      assert.doesNotMatch(arg, /app\.color\.ink'/, `${file}: backgroundColor(${arg})`);
    }
    if (source.includes("app.color.on_ink'")) assert.match(source, /app\.color\.ink_fill'/, file);
  }
});

// 主色只给主按钮、记数圈与选中态：页头的返回、新建与设置图标用正文色（Icon 默认色）。
test('header and navigation icons do not take the main color', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  assert.match(readFileSync(join(pages, 'Icon.ets'), 'utf8'), /@Param color: ResourceColor = \$r\('app\.color\.text'\)/);
  for (const file of etsFiles(pages)) {
    for (const arg of callArguments(readFileSync(file, 'utf8'), 'Icon')) {
      // 例外：历史未记行“＋ 记录／补记”与历史底部“＋ 补记自由选品”是内容区 ink 次要操作入口，不是页头导航图标。
      if ((file.endsWith('HistoryRow.ets') || file.endsWith('HistoryPage.ets')) && /ICON_PLUS\b/.test(arg)) continue;
      if (/ICON_(BACK|SETTINGS|PLUS)\b/.test(arg)) assert.doesNotMatch(arg, /app\.color\.ink'/, `${file}: Icon(${arg})`);
    }
  }
});

// 版面间距只用 Theme 的四档（SPACE_XS/S/M/L）：元素之间的 margin 与 space 不写数字；负值是光学对齐的外扩，0 表示不留。
test('margins and stack spacing use the four spacing steps', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  const theme = readFileSync(join(pages, 'Theme.ets'), 'utf8');
  for (const [name, value] of [['SPACE_XS', 4], ['SPACE_S', 8], ['SPACE_M', 16], ['SPACE_L', 24]]) {
    assert.match(theme, new RegExp(`export const ${name}: number = ${value};`));
  }
  const offenders = [];
  for (const file of etsFiles(pages)) {
    const source = readFileSync(file, 'utf8');
    const spots = [
      ...callArguments(source, '.margin'),
      ...[...source.matchAll(/\b(?:Row|Column)\(\{ space: ([^}]*)\}/g)].map(m => m[1]),
      ...[...source.matchAll(/space: \{ main: LengthMetrics\.vp\(([^)]*)\)/g)].map(m => m[1]),
    ];
    for (const spot of spots) {
      for (const [, n] of spot.matchAll(/(?<![-\w.*]|\* )(\d+)(?![\w.])/g)) if (Number(n) !== 0) offenders.push(`${file}: ${spot.trim()}`);
    }
  }
  assert.deepEqual(offenders, []);
});

// 今日页台账行的主按钮回归全圆胶囊通透细描边（68% ink 细边、ink 字，路线 2 方圆相济定稿）；全页实心只留给记录面板的通栏保存。
test('today row primary button is a hollow pill outline', () => {
  const row = read('entry/src/main/ets/pages/today/TaskRow.ets');
  const button = row.slice(row.indexOf('Button(this.row.primaryLabel)'), row.indexOf('.onClick((): void => this.onPrimary())'));
  assert.match(button, /\.fontColor\(\$r\('app\.color\.ink'\)\)/);
  assert.match(button, /\.border\(\{ width: 1, color: \$r\('app\.color\.ink_border_btn'\), radius: RADIUS_PILL \}\)/);
  assert.doesNotMatch(button, /ink_fill|on_ink/);
  // 字体页的静态预览直接复用 TaskRow + taskRow，保证常规与大字号下与今日页严格同源
  const preview = read('entry/src/main/ets/pages/settings/FontPage.ets');
  assert.match(preview, /TaskRow\(\{ row: row, preview: true \}\)/);
  assert.match(preview, /taskRow\(PREVIEW_COUNT_TASK\)/);
  assert.doesNotMatch(preview, /ink_fill|on_ink/);
  // 底栏开启 barOverlap 时必须显式关闭系统默认冷白毛玻璃，否则静止态会出现异色横带。
  const index = read('entry/src/main/ets/pages/Index.ets');
  assert.match(index, /\.barOverlap\(true\)\s*\.barBackgroundBlurStyle\(BlurStyle\.NONE\)/);
});

// 统计页口径入口为灰色 ⓘ 图标按钮，紧贴副标题右侧、读屏仍读“口径说明”。
test('stats explanation entry is a muted info icon read as 口径说明', () => {
  const stats = read('entry/src/main/ets/pages/stats/StatsPage.ets');
  assert.match(stats, /Icon\(\{ path: ICON_INFO, iconSize: 15, color: \$r\('app\.color\.muted'\) \}\)/);
  assert.match(stats, /\.accessibilityText\('口径说明'\)/);
  assert.doesNotMatch(stats, /Button\('口径说明'/);
  // 气泡分条排版：自定义内容，不再是一整段 message。
  assert.match(stats, /\.bindPopup\(this\.showExplanation, \{ builder: this\.explanationPopup,/);
  assert.doesNotMatch(stats, /message: this\.model\.explanation/);
});

// 记录面板“已记 N”与“按目标”同行时左信息右胶囊垂直居中，已达目标自动收起快捷胶囊。
test('record sheet previous amount centres beside the target chip in fixed natural order', () => {
  const sheet = read('entry/src/main/ets/pages/today/RecordSheet.ets');
  const line = sheet.slice(sheet.indexOf('if (this.showTargetShortcut() || previousText(this.task) !== null)'), sheet.indexOf('subtaskInputs(): void'));
  assert.match(line, /FlexDirection\.Row/);
  assert.match(line, /alignItems: stackedAt\(textScaleSignal\.fontScale\) \? ItemAlign\.Start : ItemAlign\.Center/);
  assert.match(line, /\.textAlign\(TextAlign\.Start\)/);
  assert.doesNotMatch(sheet, /gripSideAdapter|GripSideAdapter/);
});

// 今日页记数圈不用金色：纯空圈（dot.fill <= 0）圈线柔化为 ink_border_btn（80% 柔灰绿），未达标时半满用 circle_partial（>= 3:1）、满圈为 ink 实心且圈线均为 ink；已达标行满圈与圈线柔化退后为 ink_fill；圈线一律 1，不随填充变粗细。
test('today count circles never turn gold: empty rings soften to ink_border_btn, reached full circles soften to ink_fill and every ring is 1 wide', () => {
  const view = read('entry/src/main/ets/pages/today/CountCirclesView.ets');
  assert.doesNotMatch(view, /gold_fill|gold_text|\.gold\b/);
  assert.match(view, /@Param reached: boolean = false/);
  assert.match(view, /this\.reached \? \$r\('app\.color\.ink_fill'\)\s*: \(dot\.fill >= 1 \? \$r\('app\.color\.ink'\) : \$r\('app\.color\.circle_partial'\)\)/);
  assert.match(view, /\.border\(\{\s*width: 1,\s*color: dot\.fill <= 0\s*\? \$r\('app\.color\.ink_border_btn'\)\s*: \(this\.reached && dot\.fill >= 1 \? \$r\('app\.color\.ink_fill'\) : \$r\('app\.color\.ink'\)\),?\s*\}\)/);
  assert.doesNotMatch(view, /width:\s*[^\n]*dot\.fill/);
  assert.doesNotMatch(view, /dot\.fill > 0 \?/);
  assert.match(view, /Text\(this\.circles\.overflowText\)[^\n]*fontColor\(\$r\('app\.color\.ink'\)\)/);
});

// 今日页采用温润宣纸通底 + 润玉浅宣独立轻卡 + 方案 B 顶/底渐进羽化毛玻璃 + 三类视觉指纹（2026-11-25 正式定稿）。
test('today page uses paper canvas, jade cards, edge fog and three task fingerprints', () => {
  const page = read('entry/src/main/ets/pages/today/TodayPage.ets');
  assert.match(page, /EdgeFog\(\{ edge: 'TOP', active: this\.topFog \}\)/);
  assert.match(page, /EdgeFog\(\{ edge: 'BOTTOM', active: this\.bottomFog \}\)/);
  assert.match(page, /\.id\('today-list'\)[\s\S]*?\.backgroundColor\(\$r\('app\.color\.paper'\)\)/);
  assert.match(page, /LotusMark\(\{ state: 'EMPTY', label: '还没有日课', markSize: 64, seamColor: \$r\('app\.color\.paper'\) \}\)/);
  assert.match(page, /ICON_EDIT[\s\S]*?\.backgroundColor\(\$r\('app\.color\.ink_soft'\)\)/);
  assert.match(page, /ICON_ARCHIVE[\s\S]*?\.backgroundColor\(\$r\('app\.color\.surface'\)\)/);
  assert.match(page, /LIFTED_SURFACE_CARD/);
  assert.doesNotMatch(page, /gripSideAdapter|GripSideAdapter/);

  const row = read('entry/src/main/ets/pages/today/TaskRow.ets');
  assert.match(row, /this\.row\.cardKind === 'SEQUENTIAL'/);
  assert.match(row, /this\.row\.cardKind === 'FIXED'/);
  assert.doesNotMatch(row, /ICON_BOOK_OPEN|ICON_BOOKMARK/);
  assert.match(row, /this\.row\.sequenceProgressText/);
  assert.match(row, /this\.row\.sequenceFinishedTag/);
  assert.match(row, /this\.row\.subtaskNote/);
  assert.match(row, /this\.row\.scaleNote/);
  // 方案 B + B2 精修：未记录普通卡隐去换算注脚保持等高，打开面板用无框深灰绿配右箭头，进度底轨 3vp + track_bg。
  assert.match(row, /return this\.row\.scaleNote !== null && this\.row\.recorded && !this\.row\.reached;/);
  assert.match(row, /panelActionTrigger\(\): void[\s\S]*?ICON_CHEVRON[\s\S]*?app\.color\.ink/);
  assert.match(row, /\.height\(3\)\s*\.borderRadius\(RADIUS_PILL\)\s*\.backgroundColor\(\$r\('app\.color\.track_bg'\)\)/);
  assert.match(row, /cardDoneFeedback : cardRestFeedback/);
  assert.match(row, /CountCirclesView\(\{ circles: this\.row\.circles, animate: this\.animate, reached: this\.row\.reached \}\)/);
  assert.match(row, /minWidth: stackedAt\(this\.textScale\.fontScale\) \? undefined : TODAY_BUTTON_MIN_WIDTH/);
  assert.match(row, /minHeight: stackedAt\(this\.textScale\.fontScale\) \? MIN_TOUCH : TODAY_BUTTON_HEIGHT/);
  assert.doesNotMatch(row, /gripSideAdapter|GripSideAdapter/);
  // 今日页胶囊最小宽提至 96vp 拉齐常见按钮左缘，同时校验 362vp 窄屏下 10 圈记数（含第 5/6 圈分组间隔）仍稳排一行。
  const theme = read('entry/src/main/ets/pages/Theme.ets');
  const num = name => Number(theme.match(new RegExp(`export const ${name}: number = (\\d+);`))?.[1]);
  const btnMinWidth = num('TODAY_BUTTON_MIN_WIDTH');
  assert.equal(btnMinWidth, 96);
  const tenCirclesWidth = 10 * num('CIRCLE') + 9 * num('CIRCLE_GAP') + num('CIRCLE_GAP');
  const narrowLeftBudget = 362 - 2 * num('TAB_GUTTER') - 28 - num('SPACE_S') - btnMinWidth;
  assert.ok(tenCirclesWidth <= narrowLeftBudget, `10 circles (${tenCirclesWidth}vp) must fit narrow screen budget (${narrowLeftBudget}vp)`);
});

// 今日页自由选品与日课行共用润玉圆角轻卡与 cardRestFeedback 按压态。
test('today free-chapter rows share the jade card styling with task rows', () => {
  const page = read('entry/src/main/ets/pages/today/TodayPage.ets');
  const row = page.slice(page.indexOf(".id(`today-free-${index}`)"), page.indexOf('.onClick(', page.indexOf(".id(`today-free-${index}`)")));
  assert.match(row, /\.borderRadius\(RADIUS_CARD\)/);
  assert.match(row, /card_border/);
  assert.match(row, /\.attributeModifier\(cardRestFeedback\)/);
});

// 统计页的累计数值达标后不转金：金色只给塔与“已达长期目标”说明（2026-11-22 用户选定：金色太多）。
test('stats values stay in text color when a goal is reached', () => {
  const list = read('entry/src/main/ets/pages/stats/StatsPage.ets');
  assert.doesNotMatch(list, /valueGold/);
  const detail = read('entry/src/main/ets/pages/stats/StatsDetailParts.ets');
  const value = detail.slice(detail.indexOf(".id(`stats-value-${this.section.taskId}`)"), detail.indexOf(".id(`stats-unit-${this.section.taskId}`)"));
  assert.doesNotMatch(value, /gold_text/);
});

function braceBlock(source, openBrace) {
  let depth = 0;
  for (let i = openBrace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(openBrace, i + 1);
  }
  return '';
}

function pairedFieldSpacings(source) {
  const results = [];
  for (const match of source.matchAll(/\b(Flex|Row)\(([^)]*(?:\([^)]*\)[^)]*)*)\)\s*\{/g)) {
    const body = braceBlock(source, match.index + match[0].length - 1);
    const fields = [...body.matchAll(/\bFormField\(/g)];
    if (fields.length < 2) continue;
    // 只查最内层直接承载并排输入框的 Flex/Row，排除外层包裹容器。
    const inner = body.slice(1, -1);
    if (/\b(?:Flex|Row)\([^)]*(?:\([^)]*\)[^)]*)*\)\s*\{[\s\S]*\bFormField\([\s\S]*\bFormField\(/.test(inner)) continue;
    results.push({ args: match[2], index: match.index });
  }
  return results;
}

// 同一行并排的两个输入框之间统一用 SPACE_M（2026-11-23 用户要求同类一并统一）。
test('side-by-side FormField containers always use SPACE_M spacing', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  let checked = 0;
  for (const file of etsFiles(pages)) {
    const source = readFileSync(file, 'utf8');
    for (const item of pairedFieldSpacings(source)) {
      checked++;
      assert.match(item.args, /\bSPACE_M\b/, `${file}: paired FormField spacing must be SPACE_M, got: ${item.args}`);
    }
  }
  assert.ok(checked >= 3, `expected at least 3 paired FormField rows, got ${checked}`);
  // 负例核对：把任一处改回 SPACE_S 时检查必须失败。
  const sample = read('entry/src/main/ets/pages/task/SequenceTaskFields.ets').replace('LengthMetrics.vp(SPACE_M)', 'LengthMetrics.vp(SPACE_S)');
  assert.ok(pairedFieldSpacings(sample).some(item => !/\bSPACE_M\b/.test(item.args)));
});

function outlineButtonsAfterFields(source) {
  const buttons = [];
  for (let at = source.indexOf('OutlineWideButton('); at >= 0; at = source.indexOf('OutlineWideButton(', at + 1)) {
    const before = source.slice(Math.max(0, at - 400), at);
    if (!/(?:FormField\(|FieldNote\(|TextArea\(|ForEach\()/.test(before)) continue;
    let depth = 0;
    let end = at;
    for (let i = at + 'OutlineWideButton'.length; i < source.length; i++) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')' && --depth === 0) { end = i + 1; break; }
    }
    const after = source.slice(end, Math.min(source.length, end + 200));
    const chain = after.match(/^(?:\s*\.[A-Za-z_]\w*\([^)]*(?:\([^)]*\)[^)]*)*\))*/)?.[0] ?? '';
    buttons.push({ call: source.slice(at, end), chain });
  }
  return buttons;
}

// 通栏空心胶囊紧跟字段、说明或子项行时，上方至少留 SPACE_M（2026-11-23 排查统一；帮助页列表下留 SPACE_L）。
test('OutlineWideButton following fields, notes or rows has SPACE_M top margin', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  let checked = 0;
  for (const file of etsFiles(pages)) {
    const source = readFileSync(file, 'utf8');
    for (const button of outlineButtonsAfterFields(source)) {
      checked++;
      assert.match(button.chain, /\.margin\(\{[^}]*top:\s*SPACE_(?:M|L)\b/, `${file}: ${button.call} missing top: SPACE_M/L`);
    }
  }
  assert.ok(checked >= 1, `expected at least 1 field-adjacent OutlineWideButton call, got ${checked}`);
  // 负例核对：去掉上边距时检查必须失败。
  const sample = read('entry/src/main/ets/pages/scripture/ScriptureEditPage.ets').replace('.margin({ top: SPACE_M })', '');
  assert.ok(outlineButtonsAfterFields(sample).some(button => !/\.margin\(\{[^}]*top:\s*SPACE_(?:M|L)\b/.test(button.chain)));
});

// 今日页右上角新建与设置按钮统一为 48vp 完整圆形淡墨按压态，整体右移使设置按钮右缘贴边，且三主屏一级标题行统一 48vp 垂直居中不跳动。
test('today header add and settings buttons share circular press feedback flush to the right edge', () => {
  const page = read('entry/src/main/ets/pages/today/TodayPage.ets');
  const addStart = page.indexOf(".id('today-add')");
  const addBlock = page.slice(addStart, page.indexOf('.onClick(', addStart));
  assert.match(addBlock, /\.stateEffect\(false\)\s*\.attributeModifier\(circlePressFeedback\)/);
  const start = page.indexOf(".id('today-settings')");
  const block = page.slice(start, page.indexOf('.onClick(', start));
  assert.match(block, /\.width\(MIN_TOUCH\)\.height\(MIN_TOUCH\)/);
  assert.match(block, /\.margin\(\{ right: -TAB_GUTTER \}\)/);
  assert.match(block, /\.stateEffect\(false\)\.attributeModifier\(circlePressFeedback\)/);
  assert.match(page, /\.constraintSize\(\{ minHeight: MIN_TOUCH \}\)\s*\.alignItems\(VerticalAlign\.Center\)/);
  // 三主屏页头对齐守护：今日、历史、统计均以 48vp 行高垂直居中，防止切 Tab 标题上下跳动。
  const statsPage = read('entry/src/main/ets/pages/stats/StatsPage.ets');
  assert.match(statsPage, /\.constraintSize\(\{ minHeight: MIN_TOUCH \}\)\.alignItems\(VerticalAlign\.Center\)/);
});

// 历史页采用 paper 通底 + 方案 B 渐进羽化雾 + 0.5vp 发丝底线 + 一组润玉大卡配 2vp 细竖签 + 实线微描边自由选品；统计页空态同回归 paper 且底雾随滚动启停。
test('history uses paper canvas, jade recorded card and hairline fog while stats retains its current list layout', () => {
  const historyPage = read('entry/src/main/ets/pages/history/HistoryPage.ets');
  assert.match(historyPage, /\.id\('history-day-scroll'\)[\s\S]*?\.backgroundColor\(\$r\('app\.color\.paper'\)\)/);
  assert.match(historyPage, /\.id\('history-lunar'\)[\s\S]*?\.padding\(\{ left: 8, right: 6, top: 6, bottom: 6 \}\)[\s\S]*?\.margin\(\{ left: -8, right: -6, top: -6, bottom: -6 \}\)[\s\S]*?\.onClick\(\(\): void => this\.openMemorials\(\)\)/);
  const todayPage = read('entry/src/main/ets/pages/today/TodayPage.ets');
  assert.match(todayPage, /\.id\('today-lunar'\)[\s\S]*?\.padding\(\{ left: 8, right: 6, top: 6, bottom: 6 \}\)[\s\S]*?\.margin\(\{ left: -8, right: -6, top: -6, bottom: -6 \}\)/);
  assert.match(historyPage, /EdgeFog\(\{ edge: 'TOP', active: this\.topFog \}\)/);
  assert.match(historyPage, /\.height\(0\.5\)\s*\.backgroundColor\(\$r\('app\.color\.hairline'\)\)/);
  assert.match(historyPage, /\.id\('history-lunar'\)[\s\S]{0,600}?\.margin\(\{ bottom: SPACE_L \}\)/);
  // 历史页 H2 精修：日课闭环（已记录 -> 未记录 -> 自由选品 -> 备注），自由选品与回向入口就近右置无框轻入口，去未记录孤立底线与底部巨型胶囊。
  assert.ok(historyPage.indexOf("this.groups.recordedCount > 0") < historyPage.indexOf("id('history-unrecorded-toggle')"), 'unrecorded must follow recorded directly');
  assert.ok(historyPage.indexOf("id('history-unrecorded-toggle')") < historyPage.indexOf("id('history-free-add')"), 'free section follows plan tasks');
  assert.ok(historyPage.indexOf("id('history-free-add')") < historyPage.indexOf("id('history-note-add')"), 'note section sits at bottom');
  const unrecRow = historyPage.slice(historyPage.indexOf("id('history-unrecorded-toggle')"), historyPage.indexOf('if (this.unrecExpanded)'));
  assert.doesNotMatch(unrecRow, /\.border\(\{ width: \{ bottom: 1 \}/);
  const freeAdd = historyPage.slice(historyPage.lastIndexOf('Row({ space: SPACE_XS })', historyPage.indexOf(".id('history-free-add')")), historyPage.indexOf('.onClick((): void => this.openFree(null))'));
  assert.match(freeAdd, /ICON_PLUS/);
  assert.match(freeAdd, /\.attributeModifier\(pressFeedback\)/);
  assert.doesNotMatch(freeAdd, /ButtonType\.Capsule|ink_border_soft/);

  const historyRow = read('entry/src/main/ets/pages/history/HistoryRow.ets');
  assert.match(historyRow, /\.width\(this\.accentBarWidth\(\)\)\s*\.height\(this\.accentBarHeight\(\)\)\s*\.borderRadius\(RADIUS_PILL\)/);
  assert.match(historyRow, /Icon\(\{ path: ICON_CHEVRON, iconSize: 16, color: \$r\('app\.color\.muted'\) \}\)/);

  // 统计页方案 B（2026-12-03 落地）：宣纸通底 + 顶/底渐进羽化雾 + 无缝顶部莲池 + 去竖签纯净润玉汇总大卡 + 精简详情页与整屏莲池画卷。
  const statsPage = read('entry/src/main/ets/pages/stats/StatsPage.ets');
  assert.match(statsPage, /\.id\('stats-list-scroll'\)[\s\S]*?\.backgroundColor\(\$r\('app\.color\.paper'\)\)/);
  assert.match(statsPage, /EdgeFog\(\{ edge: 'TOP', active: this\.topFog \}\)/);
  assert.match(statsPage, /EdgeFog\(\{ edge: 'BOTTOM', active: this\.bottomFog \}\)/);
  assert.match(statsPage, /LotusPondCanvas\(\{/);
  assert.match(statsPage, /\.id\('stats-summary-card'\)[\s\S]*?\.backgroundColor\(\$r\('app\.color\.surface'\)\)/);
  assert.match(statsPage, /LotusMark\(\{ state: 'EMPTY', markSize: 72, label: '', seamColor: \$r\('app\.color\.paper'\) \}\)/);
  assert.doesNotMatch(statsPage, /PagodaMark/);
  assert.match(statsPage, /if \(this\.row\.kind === 'ARCHIVED'\)/);
  // 统计页 L1 精修守护：无框展开标与 ⓘ 图标不叠加双重低 opacity 雾化。
  const expandBlock = statsPage.slice(statsPage.indexOf('ICON_EXPAND_POND'), statsPage.indexOf(".id('stats-pond-entry')"));
  assert.doesNotMatch(expandBlock, /\.opacity\(0\./);
  const infoBlock = statsPage.slice(statsPage.indexOf("id('stats-info-trigger')"), statsPage.indexOf(".accessibilityText('口径说明')"));
  assert.doesNotMatch(infoBlock, /\.opacity\(0\./);

  const pondPage = read('entry/src/main/ets/pages/stats/LotusPondPage.ets');
  assert.match(pondPage, /PageHeader\(\{/);
  assert.match(pondPage, /LotusPondCanvas\(\{/);
  assert.match(pondPage, /\.id\('pond-selection-slip'\)[\s\S]*?\.backgroundColor\(\$r\('app\.color\.surface'\)\)/);
  assert.doesNotMatch(pondPage, /pond-header-summary|pond-slip-action/);

  const detailParts = read('entry/src/main/ets/pages/stats/StatsDetailParts.ets');
  assert.match(detailParts, /LotusDetailHero\(\{\s*stage: this\.section\.lotus\.stage,\s*seed: this\.section\.taskId,\s*subProgress: this\.section\.lotus\.subProgress,\s*totalGrowth: this\.section\.lotus\.totalGrowth,/);
  assert.match(detailParts, /展开详情/);
  assert.match(detailParts, /年度累计/);
  assert.doesNotMatch(detailParts, /PagodaCanvas|GoalCircles|展开分来源/);

  // 分段切换采用方案 A 轻玉无框槽（半透明微墨/微雾 seg_track 适配宣纸与润玉双底，seg_thumb 配极淡细边与柔影，无硬外框）。
  const darkColors = appColors('entry/src/main/resources/dark/element/color.json');
  assert.notEqual(darkColors.seg_track, darkColors.surface, 'dark seg_track must contrast against surface');
  const formParts = read('entry/src/main/ets/pages/form/FormParts.ets');
  assert.match(formParts, /\.backgroundColor\(\$r\('app\.color\.seg_thumb'\)\)\s*\.border\(\{ width: 0\.5, color: \$r\('app\.color\.undo_border'\), radius: RADIUS_PILL \}\)\s*\.shadow\(\{ radius: 4, color: \$r\('app\.color\.undo_shadow'\), offsetY: 1 \}\)/);
  assert.match(formParts, /\.backgroundColor\(\$r\('app\.color\.seg_track'\)\)\s*\.enabled\(this\.canSelect\)/);
});

// 二级长浏览页与所有表单滚动页统一通过 PageHeader(fog: true) 接入顶部 EdgeFog 渐进柔雾，表单底栏坚持实底 SaveBarFrame 不使用毛玻璃。
test('secondary browse and form pages share PageHeader top fog while memorial page adopts jade cards without an accent bar', () => {
  const header = read('entry/src/main/ets/pages/form/PageHeader.ets');
  assert.match(header, /@Param fog: boolean = false/);
  assert.match(header, /EdgeFog\(\{ edge: 'TOP', active: this\.topFog \}\)/);

  for (const path of [
    'entry/src/main/ets/pages/today/MemorialPage.ets',
    'entry/src/main/ets/pages/stats/StatsDetailPage.ets',
    'entry/src/main/ets/pages/stats/ReviewPage.ets',
    'entry/src/main/ets/pages/settings/SettingsPage.ets',
    'entry/src/main/ets/pages/settings/HelpPage.ets',
    'entry/src/main/ets/pages/settings/LicensePage.ets',
    'entry/src/main/ets/pages/scripture/ScripturePickPage.ets',
    'entry/src/main/ets/pages/scripture/ScriptureEditPage.ets',
    'entry/src/main/ets/pages/task/TaskManagePage.ets',
    'entry/src/main/ets/pages/task/TaskCreatePage.ets',
    'entry/src/main/ets/pages/task/TaskEditPage.ets',
  ]) {
    const source = read(path);
    assert.match(source, /PageHeader\(\{[\s\S]*?fog:\s*true[\s\S]*?topFog:\s*this\.topFog/, path);
  }

  const memorial = read('entry/src/main/ets/pages/today/MemorialPage.ets');
  assert.match(memorial, /memorialPageModel\(/);
  assert.match(memorial, /\.fontFamily\(this\.fonts\.name\)/);
  assert.match(memorial, /app\.color\.surface/);
  assert.match(memorial, /RADIUS_CARD/);
  assert.doesNotMatch(memorial, /\.width\(2\)\s*\.height\(14\)/);
  assert.match(memorial, /Span\(`\$\{this\.row\.daysAway\}`\)\.fontSize\(FS_DAY_TITLE\)/);
  assert.match(memorial, /this\.model\.fastDaysNote/);

  const todayAddMenu = read('entry/src/main/ets/pages/today/TodayPage.ets');
  assert.match(todayAddMenu, /ICON_PLUS[\s\S]*?\.width\(24\)\s*\.height\(24\)[\s\S]*?\.bindMenu\(this\.menuShown,\s*this\.addMenu\(\),\s*\{[\s\S]*?placement:\s*Placement\.BottomRight/);

  for (const formPath of [
    'entry/src/main/ets/pages/task/TaskCreatePage.ets',
    'entry/src/main/ets/pages/task/TaskEditPage.ets',
    'entry/src/main/ets/pages/scripture/ScriptureEditPage.ets',
  ]) {
    assert.doesNotMatch(read(formPath), /EdgeFog/, formPath);
  }
});

// 设置页采用宣纸通底 + 润玉分组大卡 + 方案 B（跟随系统开启时收起深色模式）+ 原地展开箭头 + 字体与大小（2026-11-27 精修定稿）。
test('settings page uses jade group cards, collapses dark mode under follow-system and aligns labels', () => {
  const settings = read('entry/src/main/ets/pages/settings/SettingsPage.ets');
  assert.match(settings, /Text\('显示'\)/);
  assert.doesNotMatch(settings, /显示与操作/);
  assert.match(settings, /rowId: 'settings-font', title: '字体与大小'/);
  assert.match(settings, /if \(appearanceSwitches\(this\.mode\)\.darkEnabled\)[\s\S]*?\.id\('settings-dark'\)/);
  assert.match(settings, /rowId: 'settings-export'[\s\S]*?inCard: true, onOpen: \(\): void => \{ this\.exportBackup\(\); \}/);
  assert.doesNotMatch(settings, /exportConfirm/);
  assert.match(settings, /this\.showExportDoneNote\(\);/);
  assert.match(settings, /this\.backupNote = EXPORT_DONE_NOTE;[\s\S]{0,260}?NOTICE_MS/);
  assert.doesNotMatch(settings, /settings-export-note/);
  assert.doesNotMatch(settings, /常见问题，或把问题发给开发者/);
  // 设置页卡片分割线不用原生 Divider，避免 animateTo 展开与 setColorMode 叠加时闪出默认蓝色。
  assert.doesNotMatch(settings, /\bDivider\(/);
  assert.match(settings, /Row\(\)\.width\('100%'\)\.height\(1\)\.backgroundColor\(\$r\('app\.color\.rule'\)\)\.animation\(null\)/);
  assert.ok(settings.indexOf('applyColorMode(context, next)') < settings.indexOf('this.getUIContext().animateTo(expandAnimation(), (): void => { this.mode = next; })'));
  assert.ok((settings.match(/\.backgroundColor\(\$r\('app\.color\.surface'\)\)\s*\.borderRadius\(RADIUS_CARD\)/g) ?? []).length === 4);
  assert.match(read('entry/src/main/ets/pages/settings/FontPage.ets'), /title: '字体与大小'/);
  // 卡片内右箭头取 18vp 并做光学右缘对齐（对齐原生 Toggle 右缘）。
  const formParts = read('entry/src/main/ets/pages/form/FormParts.ets');
  assert.match(formParts, /Icon\(\{ path: ICON_CHEVRON, iconSize: this\.inCard \? 18 : 20, color: \$r\('app\.color\.muted'\) \}\)[\s\S]{0,80}?\.margin\(this\.inCard \? \{ right: -4 \} : 0\)/);
  const help = read('entry/src/main/ets/pages/settings/HelpPage.ets');
  assert.match(help, /color: this\.opened\[index\] \? \$r\('app\.color\.ink'\) : \$r\('app\.color\.muted'\)/);
  assert.match(help, /\.border\(\{ width: \{ left: 2 \}, color: \$r\('app\.color\.rule'\) \}\)/);
  // 日界时间方案 A：宣纸通底 + 顶部纯文字等高动态演示（无竖线、muted 辅助色、左右对称 16vp）+ 一整张静稳润玉圆角大卡（内缩细线、flatPressFeedback、选中项文字与勾号同以 ink 点墨、无 enabled 灰闪）+ 边界提示默认隐藏并在切换时短暂淡出 + 顶雾。
  const dayStart = read('entry/src/main/ets/pages/settings/DayStartPage.ets');
  assert.match(dayStart, /PageHeader\(\{[\s\S]*?fog:\s*true[\s\S]*?topFog:\s*this\.topFog/);
  assert.doesNotMatch(dayStart, /\.border\(\{ width: \{ left: 2 \}/);
  assert.doesNotMatch(dayStart, /\bDivider\(/);
  assert.match(dayStart, /Stack\(\{ alignContent: Alignment\.TopStart \}\)[\s\S]*?dayStartExplanation\(DEFAULT_DAY_START_HOUR\)[\s\S]*?\.opacity\(0\)[\s\S]*?dayStartExplanation\(this\.selected\)[\s\S]*?\.fontColor\(\$r\('app\.color\.muted'\)\)[\s\S]*?\.padding\(\{ left: 16, right: 16 \}\)/);
  assert.match(dayStart, /\.backgroundColor\(\$r\('app\.color\.surface'\)\)\s*\.borderRadius\(RADIUS_CARD\)[\s\S]{0,120}?\.clip\(true\)/);
  assert.match(dayStart, /\.fontColor\(this\.selected === hour \? \$r\('app\.color\.ink'\) : \$r\('app\.color\.text'\)\)/);
  assert.match(dayStart, /Icon\(\{ path: ICON_CHECK, color: \$r\('app\.color\.ink'\) \}\)[\s\S]*?\.opacity\(this\.selected === hour \? 1 : 0\)[\s\S]*?\.scale\(/);
  assert.doesNotMatch(dayStart, /\.enabled\(!this\.busy\)/);
  assert.match(dayStart, /if \(this\.changeNotice && this\.saveFailure === null\)[\s\S]*?Text\(DAY_START_NOTE\)[\s\S]{0,120}?\.fontSize\(FS_META\)/);
  assert.ok(dayStart.indexOf('day-start-${hour}') < dayStart.indexOf('Text(DAY_START_NOTE)'));
  assert.match(dayStart, /\.attributeModifier\(flatPressFeedback\)/);
  assert.doesNotMatch(dayStart, /ink_soft/);
  // 日课管理页去掉“进行中”与“点一项编辑”，仅多于一项日课时轻示“长按拖动排序”，拖动把手退至 0.45 柔化，并经当日视图补全目标与经源摘要。
  const taskManage = read('entry/src/main/ets/pages/task/TaskManagePage.ets');
  assert.match(taskManage, /if \(this\.activeRows\.length > 1\)[\s\S]{0,80}?Text\('长按拖动排序'\)\.fontSize\(FS_META\)/);
  assert.match(taskManage, /Icon\(\{ path: ICON_DRAG_HANDLE, color: \$r\('app\.color\.muted'\) \}\)\.opacity\(0\.45\)/);
  assert.match(taskManage, /services\.days\.dayView\(today\)[\s\S]{0,80}?manageModel\(tasks, today, day\.tasks\)/);
  assert.doesNotMatch(taskManage, /进行中|点一项编辑/);
  // 第二批二级页按内容分治：经典管理态统一右箭头、关于页宣纸扉页加底部轻卡、全站输入控件统一深灰绿光标与柔化占位字。
  const scripturePick = read('entry/src/main/ets/pages/scripture/ScripturePickPage.ets');
  assert.match(scripturePick, /if \(this\.mode === 'MANAGE'\)[\s\S]*?ICON_CHEVRON/);
  assert.match(scripturePick, /\.backgroundColor\(\$r\('app\.color\.surface'\)\)\s*\.borderRadius\(RADIUS_CARD\)/);
  const about = read('entry/src/main/ets/pages/settings/AboutPage.ets');
  assert.match(about, /PageHeader\(\{[\s\S]*?fog:\s*true[\s\S]*?topFog:\s*this\.topFog/);
  assert.match(about, /rowId: 'about-license'[\s\S]*?inCard: true/);
  assert.doesNotMatch(about, /\bDivider\(/);
  assert.match(read('entry/src/main/ets/pages/form/FormParts.ets'), /\.placeholderColor\(\$r\('app\.color\.placeholder'\)\)/);
  assert.match(read('entry/src/main/ets/pages/scripture/ScriptureEditPage.ets'), /\.placeholderColor\(\$r\('app\.color\.placeholder'\)\)/);
  assert.match(read('entry/src/main/ets/pages/today/RecordSheet.ets'), /\.placeholderColor\(\$r\('app\.color\.placeholder'\)\)/);
  for (const inputPath of [
    'entry/src/main/ets/pages/form/FormParts.ets',
    'entry/src/main/ets/pages/scripture/ScriptureEditPage.ets',
    'entry/src/main/ets/pages/today/RecordSheet.ets',
    'entry/src/main/ets/pages/today/SequenceSheet.ets',
  ]) {
    assert.match(read(inputPath), /\.caretColor\(\$r\('app\.color\.ink'\)\)/, inputPath);
  }

  // 新建/编辑日课表单精修（2026-11-27～28）：FieldLabel 中阶墨标题、选择框右箭头、子项置尾、自由选品与顺序通读同享宣纸通底。
  const countFields = read('entry/src/main/ets/pages/task/CountTaskFields.ets');
  assert.match(countFields, /id\('task-start'\)/);
  assert.match(countFields, /startDateText\(this\.form\.activeFrom, this\.today\)[\s\S]{0,200}Icon\(\{ path: ICON_CHEVRON, iconSize: 18, color: \$r\('app\.color\.muted'\) \}\)/);
  assert.match(countFields, /placeholder: this\.fixed \? '如 100' : '如 10000'/);
  assert.ok(countFields.indexOf("FieldLabel({ title: '开始日期' })") < countFields.indexOf("FieldLabel({ title: '子项', optional: true })"), 'subtasks must sit at the end of more settings');

  const seqFields = read('entry/src/main/ets/pages/task/SequenceTaskFields.ets');
  assert.match(seqFields, /this\.selection === null \? \$r\('app\.color\.placeholder'\) : \$r\('app\.color\.text'\)/);
  assert.match(seqFields, /if \(!this\.editMode\) \{\s*Icon\(\{ path: ICON_CHEVRON, iconSize: 18, color: \$r\('app\.color\.muted'\) \}\)/);
  assert.match(seqFields, /startDateText\(this\.form\.activeFrom, this\.today\)[\s\S]{0,200}Icon\(\{ path: ICON_CHEVRON, iconSize: 18, color: \$r\('app\.color\.muted'\) \}\)/);
  assert.match(seqFields, /placeholder: '选经典后自动填入，可修改'/);
  assert.match(seqFields, /这一轮还没开始填 0/);

  const fixedFields = read('entry/src/main/ets/pages/task/FixedTaskFields.ets');
  assert.match(fixedFields, /this\.selection === null \? \$r\('app\.color\.placeholder'\) : \$r\('app\.color\.text'\)/);
  assert.match(fixedFields, /if \(!this\.editMode\) \{\s*Icon\(\{ path: ICON_CHEVRON, iconSize: 18, color: \$r\('app\.color\.muted'\) \}\)/);

  // 视觉层级精修：更多设置降级加发丝线、帮助注脚退到 FS_META、单位不叠多余底距、自由选品与顺序通读均用宣纸通底托润玉牌。
  const moreRow = formParts.slice(formParts.indexOf('export struct MoreSettingsRow'), formParts.indexOf('export struct LoadFailure'));
  assert.match(moreRow, /Row\(\)\.width\('100%'\)\.height\(1\)\.backgroundColor\(\$r\('app\.color\.rule'\)\)/);
  assert.match(moreRow, /Text\('更多设置'\)\.fontSize\(FS_BODY\)\.fontWeight\(FontWeight\.Medium\)/);
  assert.match(moreRow, /ExpandChevron\(\{ expanded: this\.expanded, color: this\.expanded \? \$r\('app\.color\.ink'\) : \$r\('app\.color\.muted'\) \}\)/);
  assert.match(formParts, /\.fontSize\(this\.tone === 'HELP' \? FS_META : FS_NOTE\)/);
  assert.match(countFields, /if \(this\.customUnit\) \{\s*FormField\([\s\S]{0,220}\.transition\(expandEffect\(\)\)\.margin\(\{ top: SPACE_S \}\)/);
  const host = read('entry/src/main/ets/pages/record/DaySheetHost.ets');
  assert.match(host, /this\.active\.kind === 'FREE' \|\| \(this\.active\.task !== null && this\.active\.task\.kind === 'SEQUENTIAL'\)/);
  assert.match(host, /backgroundColor: paperSheet \? \$r\('app\.color\.paper'\) : \$r\('app\.color\.surface'\)/);
  assert.match(read('entry/src/main/ets/pages/history/DateStrip.ets'), /new ChoiceFrame\(this\.day\.selected, RADIUS_FIELD, false, true,\s*\$r\('app\.color\.paper'\), \$r\('app\.color\.control'\), 0\.75, 0\.5, \$r\('app\.color\.ink_border_btn'\)\)/);
});

// 今日页按目标记录后的撤销条：C2 素宣白玉紧凑浮签居中浮在底栏上方、淡入淡出；打开面板等操作时先收起。
test('today undo bar is a floating jade slip that fades and closes before other actions', () => {
  const bar = read('entry/src/main/ets/pages/today/QuickUndoBar.ets');
  assert.match(bar, /\.id\('today-undo-bar'\)/);
  assert.match(bar, /\.id\('today-undo-button'\)/);
  assert.match(bar, /\.backgroundColor\(\$r\('app\.color\.undo_surface'\)\)/);
  assert.match(bar, /width: 0\.5, color: \$r\('app\.color\.undo_border'\)/);
  assert.match(bar, /color: \$r\('app\.color\.undo_shadow'\)/);
  assert.match(bar, /\.constraintSize\(\{ maxWidth: '100%'/);
  assert.doesNotMatch(bar, /\n\s*\.width\('100%'\)/);
  assert.doesNotMatch(bar, /Divider\(/);
  const page = read('entry/src/main/ets/pages/today/TodayPage.ets');
  assert.match(page, /QuickUndoBar\(\{ undo: this\.undoNotice[\s\S]*?\.alignItems\(HorizontalAlign\.Center\)[\s\S]*?\.hitTestBehavior\(HitTestMode\.Transparent\)\s*\.transition\(appearEffect\(\)\)/);
  for (const method of ['openSheet', 'openFree', 'openNote', 'createTask', 'editTask', 'openMemorials', 'manageTasks', 'requestArchive']) {
    const start = page.indexOf(`private ${method}(`) >= 0 ? page.indexOf(`private ${method}(`) : page.indexOf(`private async ${method}(`);
    assert.ok(start >= 0, method);
    assert.match(page.slice(start, page.indexOf('\n  }\n', start)), /this\.clearUndo\(\)/, method);
  }
});

// 2026-12-01 视觉轻量化与输入分治：紧凑次按钮轻描边、纯文本无后缀输入框动态圆形清除钮（数字与带单位框不加）。
test('compact outline button softens border and only plain text FormField shows non-focusing clear button', () => {
  const formParts = read('entry/src/main/ets/pages/form/FormParts.ets');
  const compact = formParts.slice(formParts.indexOf('export struct OutlineCompactButton'), formParts.indexOf('export class FieldFrame'));
  assert.match(compact, /\.border\(\{ width: 0\.75, color: \$r\('app\.color\.ink_border_soft'\), radius: RADIUS_PILL \}\)/);

  const field = formParts.slice(formParts.indexOf('export struct FormField'));
  assert.match(field, /return !this\.numeric && this\.suffix === '' && this\.focused && this\.text\.length > 0;/);
  assert.match(field, /\.id\(`\$\{this\.fieldId\}-clear`\)/);
  assert.match(field, /\.backgroundColor\(\$r\('app\.color\.rule'\)\)/);
  assert.match(field, /Icon\(\{ path: ICON_CLOSE, iconSize: 12, color: \$r\('app\.color\.muted'\) \}\)/);
  assert.match(field, /\.focusable\(false\)\s*\.focusOnTouch\(false\)/);
  assert.match(field, /\.onClick\(\(\): void => this\.onInput\(''\)\)/);

  // 记录面板数字输入框带单位后缀，不加框内清除按钮。
  const recordSheet = read('entry/src/main/ets/pages/today/RecordSheet.ets');
  assert.doesNotMatch(recordSheet, /-clear|cancelButton/);

  // 经典已锁定提示统一复用 FieldNote(INFO)，多行时图标与首行顶对齐，不再用孤立左侧 2vp 竖线。
  const note = formParts.slice(formParts.indexOf('export struct FieldNote'), formParts.indexOf('export class ChoiceFrame'));
  assert.match(note, /\.alignItems\(VerticalAlign\.Top\)/);
  const scriptureEdit = read('entry/src/main/ets/pages/scripture/ScriptureEditPage.ets');
  assert.match(scriptureEdit, /FieldNote\(\{ text: lockHint\(this\.locked\), tone: 'INFO', topGap: 0 \}\)/);
  assert.doesNotMatch(scriptureEdit, /border\(\{ width: \{ left: 2 \}/);
});

// 全站页面禁用 ArkUI 原生 Divider()：其在 animateTo 展开或深浅色刷新时易闪出系统默认蓝色，统一改用 1vp Row + animation(null)。
test('no page uses native ArkUI Divider that flashes system blue during animateTo or theme changes', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  const offenders = etsFiles(pages).filter(file => /\bDivider\s*\(/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(offenders, [], `replace native Divider() with 1vp Row().backgroundColor($r('app.color.rule')).animation(null): ${offenders.join(', ')}`);
});

// 全站页面与桌面卡片禁止硬编码字号、非零数字圆角与裸十六进制色值，统一使用 Theme.ets 与 color.json 语义 Token。
test('pages and widgets use Theme tokens for font sizes, pill/card radii and semantic colors', () => {
  const dirs = [
    fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url)),
    fileURLToPath(new URL('../entry/src/main/ets/widget', import.meta.url)),
  ];
  const fontSizeOffenders = [];
  const radiusOffenders = [];
  const hexOffenders = [];
  for (const dir of dirs) {
    for (const file of etsFiles(dir)) {
      const source = readFileSync(file, 'utf8');
      for (const m of source.matchAll(/\.fontSize\(\s*\d/g)) fontSizeOffenders.push(`${file}: ${m[0]}`);
      for (const m of source.matchAll(/\.borderRadius\(\s*([1-9]\d*)\s*\)/g)) radiusOffenders.push(`${file}: ${m[0]}`);
      for (const m of source.matchAll(/\bradius:\s*999\b/g)) radiusOffenders.push(`${file}: ${m[0]}`);
      // 例外：LotusMedia.ets 离屏花茎渐变绘制（非 UI 主题色）
      if (!file.endsWith('LotusMedia.ets')) {
        for (const m of source.matchAll(/'#[0-9A-Fa-f]{3,8}'/g)) hexOffenders.push(`${file}: ${m[0]}`);
      }
    }
  }
  assert.deepEqual(fontSizeOffenders, [], 'use FS_* constants from Theme.ets instead of raw fontSize numbers');
  assert.deepEqual(radiusOffenders, [], 'use RADIUS_* constants from Theme.ets instead of raw radii');
  assert.deepEqual(hexOffenders, [], 'use $r("app.color.*") semantic tokens instead of raw hex colors');
});

// 永久门禁（根治按压态贴字）：全站挂载 pressFeedback / flatPressFeedback 的非居中可点容器必须显式带左右内边距。
function checkPressableHorizontalPadding(source, label) {
  const offenders = [];
  for (const match of source.matchAll(/\.attributeModifier\((?:[^)]*\b(?:pressFeedback|flatPressFeedback)\b[^)]*)\)/g)) {
    // 向前回溯到当前组件体闭合行（行首仅含空白与 '}'），再覆盖向后到当前修饰链末尾
    const before = source.slice(Math.max(0, match.index - 1200), match.index);
    const blockClose = [...before.matchAll(/\n[ \t]*\}/g)].at(-1);
    const head = blockClose ? before.slice(blockClose.index) : before;
    const after = source.slice(match.index, Math.min(source.length, match.index + match[0].length + 400));
    const tailEnd = after.search(/\n[ \t]*(?:[A-Z]\w*\(|if\s*\(|else\b|\})/);
    const chain = head + (tailEnd >= 0 ? after.slice(0, tailEnd) : after);
    if (/\.justifyContent\(\s*FlexAlign\.Center\s*\)/.test(chain)) continue;
    const hasHorizontalPadding =
      /\.padding\([^)]*\{[^}]*\bleft\s*:[^}]*\bright\s*:/.test(chain)
      || /\.padding\([^)]*\{[^}]*\bright\s*:[^}]*\bleft\s*:/.test(chain)
      || /\.padding\(\s*(?:[1-9]\d*|SPACE_[SML]|GUTTER)\s*\)/.test(chain);
    if (!hasHorizontalPadding) {
      const line = source.slice(0, match.index).split('\n').length;
      offenders.push(`${label}:${line}`);
    }
  }
  return offenders;
}

test('every left-aligned pressable row declares horizontal padding so press wash never hugs text edges', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  const offenders = etsFiles(pages).flatMap(file => checkPressableHorizontalPadding(readFileSync(file, 'utf8'), file));
  assert.deepEqual(offenders, [], 'pressFeedback / flatPressFeedback rows must declare horizontal padding (or expand with calc(100% + 20vp) + negative margin)');
  // 负向自测：只写上下 padding 没写左右 padding 的按压行必须被拦截
  assert.equal(
    checkPressableHorizontalPadding(
      "Row() {\n  Text('测试')\n}\n.padding({ top: SPACE_S, bottom: SPACE_S })\n.attributeModifier(pressFeedback)\n.onClick(() => {})",
      'sample'
    ).length,
    1
  );
});

// 永久门禁（根治半屏页头不统一、键盘遮挡与格子双态冲突）：
// 1. 新建半屏统一复用 SheetHeader，并与 RecordSheet/FreeSheet/SequenceSheet 保持同位同尺寸同色；
// 2. NoteSheet 接入 keyboardHeightChange 避让，Index Tabs 扩展键盘安全区不顶飞底栏；
// 3. ScheduleSheet 格子用单一 ScheduleCellFrame 修饰器，不与 pressFeedback 混写。
test('bottom sheets share unified header geometry, note sheet avoids keyboard without lifting tabs, and schedule cells avoid modifier conflict', () => {
  const sheetHeader = read('entry/src/main/ets/pages/form/SheetHeader.ets');
  assert.match(sheetHeader, /Icon\(\{\s*fixed:\s*true,\s*path:\s*ICON_TRASH,\s*color:\s*\$r\('app\.color\.muted'\)\s*\}\)/);
  assert.match(sheetHeader, /Icon\(\{\s*fixed:\s*true,\s*path:\s*ICON_CLOSE,\s*color:\s*\$r\('app\.color\.text'\)\s*\}\)/);
  assert.match(sheetHeader, /\.margin\(\{\s*top:\s*-12,\s*right:\s*-12\s*\}\)/);
  for (const path of [
    'entry/src/main/ets/pages/today/NoteSheet.ets',
    'entry/src/main/ets/pages/task/ScheduleSheet.ets',
    'entry/src/main/ets/pages/task/PauseSheet.ets',
    'entry/src/main/ets/pages/stats/ReportSheet.ets',
  ]) {
    const source = read(path);
    assert.match(source, /SheetHeader\(\{/, path);
    assert.doesNotMatch(source, /ICON_CLOSE/, `${path} should use shared SheetHeader instead of custom close button`);
  }

  const noteSheet = read('entry/src/main/ets/pages/today/NoteSheet.ets');
  assert.match(noteSheet, /keyboardHeightChange/);
  assert.match(noteSheet, /记一句回向或简短备忘/);
  assert.doesNotMatch(noteSheet, /记一句今日回向/);
  const index = read('entry/src/main/ets/pages/Index.ets');
  assert.match(index, /\.expandSafeArea\(\[SafeAreaType\.KEYBOARD\]\)/);

  const scheduleSheet = read('entry/src/main/ets/pages/task/ScheduleSheet.ets');
  assert.match(scheduleSheet, /class ScheduleCellFrame implements AttributeModifier<CommonAttribute>/);
  assert.doesNotMatch(scheduleSheet, /attributeModifier\(pressFeedback\)/);
  assert.match(scheduleSheet, /\.padding\(\{ left: SPACE_M, right: SPACE_M, top: SPACE_S, bottom: SPACE_M \}\)/);

  const noteStrip = read('entry/src/main/ets/pages/record/DailyNoteStrip.ets');
  assert.match(noteStrip, /ICON_CHEVRON/);
  assert.match(noteStrip, /\.width\('calc\(100% \+ 20vp\)'\)/);
  // B3 定稿：宣纸无卡落款去掉左侧装饰竖线（防与历史页状态竖签语义冲突），眉标静置在按压行之外。
  assert.doesNotMatch(noteStrip, /\.border\(\{ width: \{ left: 2 \}/);
  assert.ok(noteStrip.indexOf("Text('回向与备注')") < noteStrip.indexOf('.id(this.stripId)'));

  // 禁止在带圆角或 surface 实底的独立组件链上误挂 flatPressFeedback（它会将圆角刷 0、底色刷透明）
  const pagesDir = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  const flatConflicts = [];
  for (const file of etsFiles(pagesDir)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\.attributeModifier\(\s*flatPressFeedback\s*\)/g)) {
      const before = source.slice(Math.max(0, match.index - 800), match.index);
      const blockClose = [...before.matchAll(/\n[ \t]*\}/g)].at(-1);
      const chain = blockClose ? before.slice(blockClose.index) : before;
      if (/\.borderRadius\(RADIUS_(?:CARD|FIELD|PILL)\)|\.backgroundColor\(\$r\('app\.color\.surface'\)\)/.test(chain)) {
        const line = source.slice(0, match.index).split('\n').length;
        flatConflicts.push(`${file}:${line}`);
      }
    }
  }
  assert.deepEqual(flatConflicts, [], 'flatPressFeedback resets radius to 0 and background to Transparent; use CardPressFeedback for rounded surfaces');
});
