// ArkTS 工程内的相对导入不写扩展名；测试时为主工程与设备测试纯模块的这类导入补上 .ts，
// 不改写源码本身。通过 node --import 预加载。
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ?? '';
    if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier)
      && (parent.includes('/entry/src/main/ets/') || parent.includes('/entry/src/ohosTest/ets/'))) {
      const candidate = new URL(`${specifier}.ts`, parent);
      if (existsSync(fileURLToPath(candidate))) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
});
