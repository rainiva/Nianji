import test from 'node:test';
import assert from 'node:assert/strict';
import { runnerAlive } from '../scripts/device-runner-alive.mjs';

const hung = `UID PID PPID C STIME TTY TIME CMD
shell          2837   2128 0 19:55:49 ?     00:00:00 sh -c aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout 420000 -s class AccessUi#largeTextKeepsActionsReachable
shell          2840   2837 0 19:55:49 ?     00:00:02 aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout 420000 -s class AccessUi#largeTextKeepsActionsReachable
shell         17510  17508 0 01:51:34 ?     00:00:00 aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout 420000 -s class EditUi#archiveFromSwipeHidesTheTaskAndShowsItInStats
shell         18109   2128 0 04:28:12 ?     00:00:00 aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout 420000 -s class AccessUi
20020228      18135    583 0 04:28:12 ?     00:00:00 com.app.nianji`;

const healthy = `UID PID PPID C STIME TTY TIME CMD
root              1      0 0 00:00:00 ?     00:00:01 init
shell         17510  17508 0 01:51:33 ?     00:00:00 aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout 420000 -s class EditUi#archiveFromSwipeHidesTheTaskAndShowsItInStats
20020228      24773    583 0 04:44:01 ?     00:00:10 com.app.nianji
shell         24800   2128 0 04:44:01 ?     00:00:00 aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout 420000 -s class EditUi
shell         24877      1 0 04:44:02 ?     00:00:05 uitest start-daemon com.app.nianji@24773@20020228@1`;

const daemon = 'shell 24877 1 0 04:44:02 ? 00:00:05 uitest start-daemon com.app.nianji@24773@20020228@1';
const stale = `${hung}\n${daemon}`;

for (const [ending, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  for (const [name, psText, expected] of [
    ['hung with another app process', hung, false],
    ['healthy runner registered by uitest', healthy, true],
    ['stale daemon with no matching app pid', stale, false],
    ['empty process list', '', false],
    ['short-lived app process at group start', '20020228 24773 583 0 04:44:01 ? 00:00:00 com.app.nianji', false],
    ['matching number only in PPID', `${daemon}\n20020228 30000 24773 0 04:44:01 ? 00:00:00 com.app.nianji`, false],
    ['matching pid with a different command', `${daemon}\n20020228 24773 583 0 04:44:01 ? 00:00:00 com.app.nianji:other`, false],
    ['live runner alongside a stale daemon', `${stale}\n${healthy}`, true],
  ]) {
    test(`${name} (${ending})`, () => {
      assert.equal(runnerAlive(psText.replaceAll('\n', newline)), expected);
    });
  }
}
