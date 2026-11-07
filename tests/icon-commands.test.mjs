import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../entry/src/main/ets/pages/Icon.ets', import.meta.url), 'utf8');

function assertDeviceCommands(text) {
  const paths = [...text.matchAll(/'(M[^']*)'/g)].map(match => match[1]);
  assert.ok(paths.length > 0, 'must find icon paths');
  for (const path of paths) {
    assert.match(path, /^[MLAZ\d\s.,+\-]*$/, `unsupported device path command: ${path}`);
  }
}

test('all icon path literals use only absolute M, L, A, Z commands', () => {
  assertDeviceCommands(source);
});

test('device command guard rejects an added cubic path', () => {
  assert.throws(() => assertDeviceCommands(`${source}\nconst bad = 'M0 0 C1 1 2 2 3 3';`),
    /unsupported device path command/);
  for (const command of ['Q', 'S', 'T', 'H', 'V', 'm', 'l', 'a', 'z']) {
    assert.throws(() => assertDeviceCommands(`'M0 0 ${command}1 1'`), /unsupported device path command/);
  }
});

test('icon fill and knockout layers share the stroke viewport in paint order', () => {
  const shape = source.slice(source.indexOf('    Shape() {'), source.indexOf('    .viewPort('));
  const layers = [...shape.matchAll(/\.commands\(this\.(\w+)\)/g)].map(match => match[1]);
  assert.deepEqual(layers, ['fillPath', 'path', 'knockPath']);
  assert.doesNotMatch(shape, /if\s*\(/);
  for (const layer of ['fillPath', 'path', 'knockPath']) {
    const path = shape.slice(shape.lastIndexOf('Path()', shape.indexOf(`.commands(this.${layer})`)));
    const block = path.split('Path()')[1];
    assert.match(block, /\.width\('24px'\)/);
    assert.match(block, /\.height\('24px'\)/);
  }
});

test('lotus Shape has no conditional blocks that break device viewport scaling', () => {
  const lotus = readFileSync(new URL('../entry/src/main/ets/pages/today/LotusMark.ets', import.meta.url), 'utf8');
  const shape = lotus.slice(lotus.indexOf('Shape() {'), lotus.indexOf('.viewPort('));
  assert.doesNotMatch(shape, /if\s*\(/);
});
