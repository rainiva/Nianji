// 判定手机上的 Hypium 测试进程是否还在；以 uitest 守护进程登记的 pid 为准，不能以任意念迹进程仍在作为存活依据。
import { readFileSync } from 'node:fs';

export function runnerAlive(psText) {
  const lines = psText.split(/\r?\n/);
  const appPids = new Set(lines.map(line => line.trim().split(/\s+/))
    .filter(fields => fields.at(-1) === 'com.app.nianji').map(fields => fields[1]));
  return lines.some(line => {
    const daemon = line.match(/uitest start-daemon com\.app\.nianji@(\d+)@/);
    return daemon !== null && appPids.has(daemon[1]);
  });
}

if (process.argv[1]?.endsWith('device-runner-alive.mjs')) {
  process.exit(runnerAlive(readFileSync(0, 'utf8')) ? 0 : 1);
}
