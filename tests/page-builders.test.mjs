/*
 * ArkUI @Builder 方法按值接收参数时，状态变化不会让界面随之刷新。
 * 新建日课页曾遇到此问题（2026-11-06 设备实测），修复方式是使用带 @Param 的子组件。
 * 本测试防止问题复发：pages 下所有带参数的 @Builder 方法都必须列入允许名单；
 * 只有页面显示期间参数不变的方法才能保留，并且必须写明理由。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAGES = join(ROOT, 'entry', 'src', 'main', 'ets', 'pages');
const ALLOWED = {
  'Index.ets: destinations': '导航目的页的路由名，由 Navigation 调用',
  'Index.ets: tabItem': '标签名、图标与序号固定；选中态在方法内读 this.tab',
  'task/CountTaskFields.ets: label': '固定的字段标题',
  'task/SequenceTaskFields.ets: label': '固定的字段标题',
  'settings/FontPage.ets: styleRow': '样式枚举、名称与说明均是固定参数；当前样式、字体与忙碌状态在方法内读取',
  'settings/FontPage.ets: scaleRow': '系统或自选的行类型、名称与说明固定；选中档位与忙碌状态在方法内读取',
  'today/RecordSheet.ets: chip': '文字在面板打开期间不变（目标在打开时固定）',
  'history/DateStrip.ets: weekRow': '参数是按格子内容做键的一周，内容一变整行重建；展开状态在方法内读取，透明度才能落在拉开收起的同一动画里',
  'today/TodayPage.ets: rowActions': '参数仅是稳定 taskId；序号、高度与忙碌状态在方法内读取并传入响应式子组件',
};

function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (entry.name.endsWith('.ets')) out.push(full);
  }
  return out;
}

test('parameterized page builders match the allowlist of unchanging parameters', () => {
  const found = new Set();
  for (const file of sourceFiles(PAGES)) {
    const name = relative(PAGES, file).split(sep).join('/');
    // 从行首缩进匹配装饰器，避免把注释中的 @Builder 当作方法。
    const builders = /^[\t ]+@Builder\s+([\w$]+)\s*\(([\s\S]*?)\)\s*:\s*void\b/gm;
    for (const match of readFileSync(file, 'utf8').matchAll(builders)) {
      if (match[2].trim() !== '') found.add(`${name}: ${match[1]}`);
    }
  }
  assert.deepEqual([...found].sort(), Object.keys(ALLOWED).sort(),
    '带参数的 @Builder 不随状态刷新：参数会变就改用子组件 @Param；确认不变再加入允许名单并写明理由。新增未获允许的方法或允许名单中的失效条目都会失败。');
});
