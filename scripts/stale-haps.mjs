// 设备测试安装前核对：已签名的安装包是否比它的源文件旧。打印需要重新签名的目标（default、ohosTest），每行一个。
// 检查只编译不签名，签名包会停在旧版本；装上旧包时用例找不到或截图拍的是旧页面（2026-11-21 白跑一整轮）。
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 主包的输入；测试包还要加上 ohosTest 源码。build/ 与 node_modules 不算输入。
const MAIN_INPUTS = ['entry/src/main', 'AppScope', 'entry/build-profile.json5', 'entry/hvigorfile.ts', 'entry/oh-package.json5',
  'build-profile.json5', 'oh-package.json5', 'hvigorfile.ts', 'hvigor/hvigor-config.json5'];
const TEST_INPUTS = [...MAIN_INPUTS, 'entry/src/ohosTest'];

export const SIGNED = {
  default: 'entry/build/default/outputs/default/entry-default-signed.hap',
  ohosTest: 'entry/build/default/outputs/ohosTest/entry-ohosTest-signed.hap',
};

function newest(path) {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  // 纳入目录自身的 mtime：删除或重命名目录下源文件时会更新目录修改时间。
  return readdirSync(path).reduce((latest, name) => Math.max(latest, newest(join(path, name))), stat.mtimeMs);
}

/** 返回要重新签名的目标；安装包不存在也算旧。 */
export function staleTargets(root) {
  const inputs = { default: MAIN_INPUTS, ohosTest: TEST_INPUTS };
  return Object.keys(SIGNED).filter((target) => {
    const hap = join(root, SIGNED[target]);
    if (!existsSync(hap)) return true;
    const latest = Math.max(...inputs[target].map((path) => newest(join(root, path))));
    return latest > statSync(hap).mtimeMs;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const target of staleTargets(resolve(fileURLToPath(new URL('..', import.meta.url))))) console.log(target);
}
