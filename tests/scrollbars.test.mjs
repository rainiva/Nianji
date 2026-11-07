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
}

function checkDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) checkDirectory(file);
    else if (entry.name.endsWith('.ets')) assertHiddenScrollbars(readFileSync(file, 'utf8'), relative(pages, file));
  }
}

test('all page scrollable containers hide their scrollbars', () => {
  checkDirectory(pages);
});

test('the scrollbar guard rejects a container missing the modifier', () => {
  for (const container of ['Scroll', 'List', 'Grid', 'WaterFlow']) {
    assert.throws(() => assertHiddenScrollbars(`${container}() {}`, 'sample.ets'), /sample\.ets/);
    assertHiddenScrollbars(`${container}() {}.scrollBar(BarState.Off)`, 'sample.ets');
  }
});
