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
      // 唯一例外：今日页填满的记数圈为 ink 实心（2026-11-22 用户选定），圈里不写字。
      if (file.endsWith('CountCirclesView.ets') && arg === "dot.fill >= 1 ? $r('app.color.ink') : $r('app.color.ink_fill')") continue;
      assert.doesNotMatch(arg, /app\.color\.ink'/, `${file}: backgroundColor(${arg})`);
    }
    // 莲座塔详情图不写字：设计规范指定暗沙粒用 on_ink 加透明度，与“填充上的字”无关。
    if (file.endsWith('PagodaCanvas.ets')) continue;
    if (source.includes("app.color.on_ink'")) assert.match(source, /app\.color\.ink_fill'/, file);
  }
});

// 主色只给主按钮、记数圈与选中态：页头的返回、新建与设置图标用正文色（Icon 默认色）。
test('header and navigation icons do not take the main color', () => {
  const pages = fileURLToPath(new URL('../entry/src/main/ets/pages', import.meta.url));
  assert.match(readFileSync(join(pages, 'Icon.ets'), 'utf8'), /@Param color: ResourceColor = \$r\('app\.color\.text'\)/);
  for (const file of etsFiles(pages)) {
    for (const arg of callArguments(readFileSync(file, 'utf8'), 'Icon')) {
      // 例外：反馈页虚线“添加”格是内容区的 ink 次要操作入口，不是页头导航图标。
      if (file.endsWith('FeedbackPage.ets') && /ICON_PLUS\b/.test(arg)) continue;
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

// 今日页台账行的主按钮是空心胶囊（ink 细边、ink 字）；全页实心只留给记录面板的通栏保存（2026-11-16 用户选定）。
test('today row primary button is a hollow capsule', () => {
  const row = read('entry/src/main/ets/pages/today/TaskRow.ets');
  const button = row.slice(row.indexOf('Button(this.row.primaryLabel)'), row.indexOf('.onClick((): void => this.onPrimary())'));
  assert.match(button, /\.fontColor\(\$r\('app\.color\.ink'\)\)/);
  assert.match(button, /\.border\(\{ width: 1, color: \$r\('app\.color\.ink'\) \}\)/);
  assert.doesNotMatch(button, /ink_fill|on_ink/);
  // 字体页的静态预览照今日行画，同为空心
  const preview = read('entry/src/main/ets/pages/settings/FontPage.ets');
  const sample = preview.slice(preview.indexOf("Text('记 50,000 声')"), preview.indexOf(".id('font-preview')"));
  assert.match(sample, /\.border\(\{ width: 1, color: \$r\('app\.color\.ink'\)/);
  assert.doesNotMatch(sample, /ink_fill|on_ink/);
});

// 统计页口径入口为灰色 ⓘ 图标按钮，读屏仍读“口径说明”（2026-11-16 用户选定改回）。
test('stats explanation entry is a muted info icon read as 口径说明', () => {
  const stats = read('entry/src/main/ets/pages/stats/StatsPage.ets');
  assert.match(stats, /Icon\(\{ path: ICON_INFO, iconSize: 18, color: \$r\('app\.color\.muted'\) \}\)/);
  assert.match(stats, /\.accessibilityText\('口径说明'\)/);
  assert.doesNotMatch(stats, /Button\('口径说明'/);
  // 气泡分条排版：自定义内容，不再是一整段 message。
  assert.match(stats, /\.bindPopup\(this\.showExplanation, \{ builder: this\.explanationPopup,/);
  assert.doesNotMatch(stats, /message: this\.model\.explanation/);
});

// 记录面板“原为 N”与“按目标”同行时垂直居中；左手时靠右，与按钮镜像。
test('record sheet previous amount centres beside the target chip and mirrors for the left hand', () => {
  const sheet = read('entry/src/main/ets/pages/today/RecordSheet.ets');
  const line = sheet.slice(sheet.indexOf("this.grip.side === 'RIGHT' ? FlexDirection.RowReverse"), sheet.indexOf('subtaskInputs(): void'));
  assert.match(line, /alignItems: stackedAt\(textScaleSignal\.fontScale\) \? ItemAlign\.Start : ItemAlign\.Center/);
  assert.match(line, /\.textAlign\(this\.grip\.side === 'LEFT' && this\.task\.target !== null && !stackedAt\(textScaleSignal\.fontScale\) \? TextAlign\.End : TextAlign\.Start\)/);
});

// 今日页记数圈不用金色：填满的圈为 ink 实心，只填一部分仍为 ink_fill；圈线一律 1，不随填充变粗细（2026-11-22 用户选定）。
test('today count circles never turn gold: full ones are solid ink and every ring is 1 wide', () => {
  const view = read('entry/src/main/ets/pages/today/CountCirclesView.ets');
  assert.doesNotMatch(view, /gold_fill|gold_text|\.gold\b/);
  assert.match(view, /dot\.fill >= 1 \? \$r\('app\.color\.ink'\) : \$r\('app\.color\.ink_fill'\)/);
  assert.match(view, /\.border\(\{ width: 1, color: \$r\('app\.color\.ink'\) \}\)/);
  assert.doesNotMatch(view, /dot\.fill > 0 \?/);
  assert.match(view, /Text\(this\.circles\.overflowText\)[^\n]*fontColor\(\$r\('app\.color\.ink'\)\)/);
});

// 今日页的按下底色左右各外扩 10vp，文字与底色边缘留白；自由选品小结行与日课行一致（2026-11-22 用户发现自由选品行贴边）。
test('today free-chapter rows press with the same outward wash as task rows', () => {
  const page = read('entry/src/main/ets/pages/today/TodayPage.ets');
  const row = page.slice(page.indexOf(".id(`today-free-${index}`)"), page.indexOf('.attributeModifier(pressFeedback)', page.indexOf(".id(`today-free-${index}`)")));
  assert.match(row, /\.width\('calc\(100% \+ 20vp\)'\)\.margin\(\{ left: -10, right: -10 \}\)/);
  assert.match(row, /\.padding\(\{ left: 10, right: 10, top: 12, bottom: 12 \}\)/);
  const task = read('entry/src/main/ets/pages/today/TaskRow.ets');
  assert.match(task, /\.width\('calc\(100% \+ 20vp\)'\)\.margin\(\{ left: -10, right: -10 \}\)/);
});

// 统计页的累计数值达标后不转金：金色只给塔与“已达长期目标”说明（2026-11-22 用户选定：金色太多）。
test('stats values stay in text color when a goal is reached', () => {
  const list = read('entry/src/main/ets/pages/stats/StatsPage.ets');
  assert.doesNotMatch(list, /valueGold/);
  const detail = read('entry/src/main/ets/pages/stats/StatsDetailParts.ets');
  const value = detail.slice(detail.indexOf(".id(`stats-value-${this.section.taskId}`)"), detail.indexOf(".id(`stats-unit-${this.section.taskId}`)"));
  assert.doesNotMatch(value, /gold_text/);
});
