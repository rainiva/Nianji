// A deleted page can no longer be listed in SCREENS (listed paths must exist), so it is traced through its old importers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSources, selectAffected } from '../scripts/affected.mjs';
import { CASES, SCREENS } from '../scripts/impact-map.mjs';

const sources = loadSources();
const page = name => `entry/src/main/ets/pages/${name}.ets`;
const change = (path, oldText, newText) => ({ path, oldText, newText });
const select = (...changes) => selectAffected(changes, sources);

test('a deleted page selects every case and screenshot on the screens of the pages that imported it', () => {
  const gone = page('stats/OldChart');
  const parts = page('stats/StatsDetailParts');
  const r = select(change(gone, 'export struct OldChart {\n  build() {}\n}\n', ''),
    change(parts, `import { OldChart } from './OldChart';\n${sources[parts]}`, sources[parts]));
  const screens = Object.keys(SCREENS).filter(screen => SCREENS[screen].includes(parts));
  const through = CASES.filter(c => c.check !== 'shot' && c.screens.some(s => screens.includes(s))).map(c => c.id);
  assert.ok(through.length > 0);
  const selected = r.deviceCases.map(c => c.id);
  for (const id of through) assert.ok(selected.includes(id), id);
  for (const screen of screens) assert.ok(r.screenshots.some(s => s.screen === screen || s === screen), screen);
  assert.deepEqual(r.files.find(f => f.path === gone), { path: gone, category: 'page', kind: 'structural' });
});

test('a page that still exists must be listed, deleted or not imported anywhere', () => {
  assert.throws(() => select(change(page('stats/NewChart'), '', 'export struct NewChart {}\n')), /SCREENS 登记/);
  assert.throws(() => select(change(page('stats/Orphan'), 'export struct Orphan {}\n', '')), /SCREENS 登记/);
});
