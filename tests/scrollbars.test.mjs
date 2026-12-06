import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const pages = fileURLToPath(new URL('../entry/src/main/ets/pages/', import.meta.url));

function assertHiddenScrollbars(source, file) {
  const containers = source.match(/\b(Scroll|List|Grid|WaterFlow)\(/g) ?? [];
  const hidden = source.match(/\.scrollBar\(BarState\.Off\)/g) ?? [];
  assert.ok(hidden.length >= containers.length, `${file}: every scrollable container must hide its scrollbar`);
  const spring = source.match(/\.edgeEffect\(EdgeEffect\.Spring\b/g) ?? [];
  assert.ok(spring.length >= containers.length, `${file}: every scrollable container must enable EdgeEffect.Spring`);
}

function checkDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) checkDirectory(file);
    else if (entry.name.endsWith('.ets')) assertHiddenScrollbars(readFileSync(file, 'utf8'), relative(pages, file));
  }
}

test('all page scrollable containers hide their scrollbars and enable spring edge effect', () => {
  checkDirectory(pages);
});

test('the scrollbar and edgeEffect guard rejects a container missing either modifier', () => {
  for (const container of ['Scroll', 'List', 'Grid', 'WaterFlow']) {
    assert.throws(() => assertHiddenScrollbars(`${container}() {}`, 'sample.ets'), /sample\.ets/);
    assert.throws(() => assertHiddenScrollbars(`${container}() {}.scrollBar(BarState.Off)`, 'sample.ets'), /sample\.ets/);
    assert.throws(() => assertHiddenScrollbars(`${container}() {}.edgeEffect(EdgeEffect.Spring)`, 'sample.ets'), /sample\.ets/);
    assertHiddenScrollbars(`${container}() {}.scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)`, 'sample.ets');
  }
});
