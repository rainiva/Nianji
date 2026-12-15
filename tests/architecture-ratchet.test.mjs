import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectAstImports,
  hasDecorator,
  hasModifier,
  normPath,
  parseArkTs,
  ts,
  walkFiles,
} from './helpers/arkts-ast.mjs';
import {
  DEFAULT_ETS_LIMITS,
  DEFAULT_KT_LIMITS,
  LEGACY_ETS_RATCHETS,
  LEGACY_KT_RATCHETS,
  getEtsLimits,
  getKtLimits,
} from '../scripts/architecture-ratchets.mjs';

export { LEGACY_ETS_RATCHETS, LEGACY_KT_RATCHETS };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ETS_ROOT = join(ROOT, 'entry/src/main/ets');
const ANDROID_ROOT = join(ROOT, 'android');

// Retired legacy files must never reappear once removed (deletion gate).
export const DELETED_LEGACY_FILES = new Set([
  'entry/src/main/ets/presentation/GripSide.ts',
  'entry/src/main/ets/infrastructure/GripSideAdapter.ets',
  'entry/src/main/ets/pages/settings/FeedbackPage.ets',
  'entry/src/main/ets/pages/stats/LotusChart.ets',
  'entry/src/main/ets/pages/stats/GoalCircles.ets',
  'entry/src/main/ets/pages/stats/PagodaCanvas.ets',
  'entry/src/main/ets/pages/stats/PagodaMark.ets',
  'entry/src/main/ets/presentation/LotusLayout.ts',
  'docs/product.md',
  'docs/technical-design.md',
  'docs/quality.md',
  'docs/work.md',
  '.githooks/commit-msg',
  'scripts/hooks/commit-docs.mjs',
]);

const FORBIDDEN_LEASE_EXCUSES = ['暂时这样', '后面再改', '为了兼容', '目前先保留', '以后优化'];

const EXTERNAL_BINDING_DECORATORS = new Set([
  'Param', 'Prop', 'Link', 'ObjectLink', 'Event', 'Require',
]);

const INTERNAL_STATE_DECORATORS = new Set([
  'State', 'Local', 'Provide', 'Consume', 'Provider', 'Consumer',
  'Monitor', 'Computed', 'StorageLink', 'StorageProp', 'LocalStorageLink', 'LocalStorageProp',
]);

export function checkEtsModuleRatchet(fileRel, source, ratchets = LEGACY_ETS_RATCHETS) {
  const errors = [];
  const overrides = ratchets.get(fileRel);
  const limits = getEtsLimits(fileRel, ratchets);
  const loc = source.split(/\r?\n/).length;
  const sf = parseArkTs(fileRel, source);

  let states = 0;
  let builders = 0;
  let maxStructBindings = 0;
  let publicMethods = 0;
  const isUiLayer = fileRel.startsWith('pages/') || fileRel.startsWith('widget/');

  function visit(node) {
    if (node.kind === ts.SyntaxKind.StructDeclaration) {
      let bindings = 0;
      for (const m of node.members ?? []) {
        if (ts.isPropertyDeclaration(m)) {
          if (hasDecorator(m, new Set(['State', 'Local']))) states += 1;
          const isExternalDec = hasDecorator(m, EXTERNAL_BINDING_DECORATORS);
          const isPriv = hasModifier(m, ts.SyntaxKind.PrivateKeyword);
          const isReadonly = hasModifier(m, ts.SyntaxKind.ReadonlyKeyword);
          const isStatic = hasModifier(m, ts.SyntaxKind.StaticKeyword);
          const isInternalDec = hasDecorator(m, INTERNAL_STATE_DECORATORS);
          if (isExternalDec || (!isPriv && !isReadonly && !isStatic && !isInternalDec)) bindings += 1;
        } else if (ts.isMethodDeclaration(m)) {
          if (hasDecorator(m, new Set(['Builder']))) builders += 1;
        }
      }
      if (bindings > maxStructBindings) maxStructBindings = bindings;
    } else if (ts.isFunctionDeclaration(node)) {
      if (hasDecorator(node, new Set(['Builder']))) builders += 1;
      if (!isUiLayer && hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
        publicMethods += 1;
      }
    } else if (!isUiLayer && ts.isClassDeclaration(node)) {
      for (const m of node.members) {
        if (ts.isMethodDeclaration(m)) {
          const hidden = hasModifier(m, ts.SyntaxKind.PrivateKeyword) || hasModifier(m, ts.SyntaxKind.ProtectedKeyword);
          if (!hidden) publicMethods += 1;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  const relImports = collectAstImports(fileRel, source).filter(imp => imp.text.startsWith('.')).length;

  const metrics = [
    { key: 'maxLoc', label: 'LOC', actual: loc, extra: ' (split by change axis)' },
    { key: 'maxState', label: '@State/@Local count', actual: states, extra: '' },
    { key: 'maxBuilder', label: '@Builder count', actual: builders, extra: '' },
    { key: 'maxBindings', label: 'component binding count', actual: maxStructBindings, extra: ' (avoid prop-drilling fake splits)' },
    ...(!isUiLayer
      ? [{ key: 'maxPublicMethods', label: 'public method count', actual: publicMethods, extra: ' (avoid fat facade)' }]
      : []),
    { key: 'maxRelativeImports', label: 'internal relative import count', actual: relImports, extra: '' },
  ];

  for (const { key, label, actual, extra } of metrics) {
    const limit = limits[key];
    if (actual > limit) {
      const hint = key === 'maxBindings' ? ' (@Param/@Prop/@Link/callbacks)' : '';
      errors.push(`${fileRel}: ${label} ${actual}${hint} exceeds ratchet limit ${limit}${extra}`);
    } else if (overrides && overrides[key] !== undefined) {
      const def = DEFAULT_ETS_LIMITS[key];
      if (overrides[key] <= def) {
        errors.push(`${fileRel}: redundant LEGACY_ETS_RATCHETS.${key} (${overrides[key]} <= default ${def}) — remove override`);
      } else if (actual < overrides[key]) {
        errors.push(
          `${fileRel}: ${label} dropped to ${actual} below ratchet ${overrides[key]} — tighten LEGACY_ETS_RATCHETS.${key}` +
          (actual <= def ? ` (or remove override since <= default ${def})` : ''),
        );
      }
    }
  }
  return errors;
}

export function checkKtModuleRatchet(fileRel, source, ratchets = LEGACY_KT_RATCHETS) {
  const overrides = ratchets.get(fileRel);
  const limits = getKtLimits(fileRel, ratchets);
  const loc = source.split(/\r?\n/).length;
  if (loc > limits.maxLoc) {
    return [`android/${fileRel}: LOC ${loc} exceeds ratchet limit ${limits.maxLoc} (split by responsibility)`];
  }
  if (overrides && overrides.maxLoc !== undefined) {
    if (overrides.maxLoc <= DEFAULT_KT_LIMITS.maxLoc) {
      return [`android/${fileRel}: redundant LEGACY_KT_RATCHETS.maxLoc — remove override`];
    }
    if (loc < overrides.maxLoc) {
      return [`android/${fileRel}: LOC dropped to ${loc} below ratchet ${overrides.maxLoc} — tighten LEGACY_KT_RATCHETS`];
    }
  }
  return [];
}

export function checkExceptionLeases(markdown, todayIso) {
  const errors = [];
  const match = markdown.match(/```json\s*([\s\S]*?)```/);
  if (!match) return ['EXCEPTIONS.md: missing machine-readable ```json lease block'];
  let entries;
  try {
    entries = JSON.parse(match[1]);
  } catch (err) {
    return [`EXCEPTIONS.md: invalid JSON lease block (${err instanceof Error ? err.message : String(err)})`];
  }
  if (!Array.isArray(entries)) return ['EXCEPTIONS.md: lease block must be a JSON array'];

  const seenIds = new Set();
  const required = ['id', 'tier', 'rule', 'scope', 'owner', 'created_at', 'expires_at', 'removal_condition'];
  for (const item of entries) {
    const tag = item?.id ?? '<missing-id>';
    for (const key of required) {
      if (typeof item?.[key] !== 'string' || item[key].trim() === '') {
        errors.push(`EXCEPTIONS.md [${tag}]: missing required field "${key}"`);
      }
    }
    if (typeof item?.id === 'string') {
      if (seenIds.has(item.id)) errors.push(`EXCEPTIONS.md [${item.id}]: duplicate lease id`);
      seenIds.add(item.id);
    }
    if (item?.tier !== 'A' && item?.tier !== 'B') {
      errors.push(`EXCEPTIONS.md [${tag}]: tier "${item?.tier}" must be "A" or "B"`);
    }
    if (typeof item?.reason === 'string') {
      for (const bad of FORBIDDEN_LEASE_EXCUSES) {
        if (item.reason.includes(bad)) errors.push(`EXCEPTIONS.md [${tag}]: vague excuse "${bad}" is forbidden`);
      }
    }
    if (
      typeof item?.renewals !== 'number' || !Number.isInteger(item.renewals) || item.renewals < 0 ||
      typeof item?.max_renewals !== 'number' || !Number.isInteger(item.max_renewals) ||
      item.max_renewals < 0 || item.max_renewals > 1 || item.renewals > item.max_renewals
    ) {
      errors.push(`EXCEPTIONS.md [${tag}]: renewals (${item?.renewals}) invalid or exceeds max_renewals (${item?.max_renewals}, ceiling 1)`);
    }
    const validCreated = typeof item?.created_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.created_at);
    if (typeof item?.created_at === 'string' && !validCreated) {
      errors.push(`EXCEPTIONS.md [${tag}]: created_at "${item.created_at}" must be YYYY-MM-DD`);
    }
    if (typeof item?.expires_at === 'string') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(item.expires_at)) {
        errors.push(`EXCEPTIONS.md [${tag}]: expires_at "${item.expires_at}" must be YYYY-MM-DD`);
      } else {
        if (item.expires_at < todayIso) {
          errors.push(`EXCEPTIONS.md [${tag}]: lease EXPIRED on ${item.expires_at} (today ${todayIso}) — remove debt or formally review`);
        }
        if (validCreated && (item.tier === 'A' || item.tier === 'B')) {
          const spanDays = (Date.parse(`${item.expires_at}T00:00:00Z`) - Date.parse(`${item.created_at}T00:00:00Z`)) / 86400000;
          const maxDays = item.tier === 'A' ? 14 : 45;
          if (spanDays < 0 || spanDays > maxDays * (1 + Math.max(0, Number(item.renewals) || 0))) {
            errors.push(`EXCEPTIONS.md [${tag}]: lease duration ${spanDays}d exceeds tier ${item.tier} limit (${maxDays}d)`);
          }
        }
      }
    }
  }
  return errors;
}

export function checkDeletedLegacyFiles(repoRoot, deleted = DELETED_LEGACY_FILES) {
  const errors = [];
  for (const rel of deleted) {
    if (existsSync(join(repoRoot, rel))) {
      errors.push(`${rel}: retired legacy file reappeared (violates deletion gate)`);
    }
  }
  return errors;
}

export const AGENT_RULES_LIMITS = {
  maxLines: 30,
  maxBytes: 8 * 1024,
};

export function checkAgentRuleConciseness(agentsSource, claudeSource, limits = AGENT_RULES_LIMITS) {
  const errors = [];
  const text = String(agentsSource ?? '');
  const trimmedTrailingNewline = text.replace(/\r?\n$/, '');
  const lineCount = trimmedTrailingNewline.length === 0 ? 0 : trimmedTrailingNewline.split(/\r?\n/).length;
  const byteLength = Buffer.byteLength(text, 'utf8');
  if (text.trim().length === 0) {
    errors.push('AGENTS.md must not be empty');
  } else if (lineCount > limits.maxLines) {
    errors.push(`AGENTS.md has ${lineCount} lines (> ${limits.maxLines}); push checkable constraints down to L1-L6 instead of bloating L7 rules`);
  }
  if (byteLength > limits.maxBytes) {
    errors.push(`AGENTS.md is ${byteLength} bytes (> ${limits.maxBytes}); keep project rules ultra-thin`);
  }
  if (String(claudeSource ?? '').trim() !== '@AGENTS.md') {
    errors.push('CLAUDE.md must stay a single-source pointer "@AGENTS.md" to avoid rule drift');
  }
  return errors;
}

function localTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('all HarmonyOS & Android production modules stay within bidirectional anti-bloat and anti-prop-drilling ratchets', () => {
    const errors = [];
    const seenEts = new Set();
    for (const file of walkFiles(ETS_ROOT, /\.(?:ts|ets)$/)) {
      const rel = normPath(relative(ETS_ROOT, file));
      seenEts.add(rel);
      errors.push(...checkEtsModuleRatchet(rel, readFileSync(file, 'utf8')));
    }
    for (const key of LEGACY_ETS_RATCHETS.keys()) {
      if (!seenEts.has(key)) errors.push(`stale LEGACY_ETS_RATCHETS entry: ${key} no longer exists`);
    }

    const seenKt = new Set();
    if (existsSync(ANDROID_ROOT)) {
      for (const file of walkFiles(ANDROID_ROOT, /\.kt$/)) {
        const rel = normPath(relative(ANDROID_ROOT, file));
        if (!/^[^/]+\/src\/main\//.test(rel)) continue;
        seenKt.add(rel);
        errors.push(...checkKtModuleRatchet(rel, readFileSync(file, 'utf8')));
      }
    }
    for (const key of LEGACY_KT_RATCHETS.keys()) {
      if (!seenKt.has(key)) errors.push(`stale LEGACY_KT_RATCHETS entry: android/${key} no longer exists`);
    }

    errors.push(...checkDeletedLegacyFiles(ROOT));
    assert.deepEqual(errors, []);
  });

  test('EXCEPTIONS.md leases are valid and unexpired; ARCHITECTURE.md / AGENTS.md stay concise with single-source CLAUDE.md', () => {
    const leasePath = join(ROOT, 'EXCEPTIONS.md');
    assert.ok(existsSync(leasePath), 'EXCEPTIONS.md must exist');
    assert.deepEqual(checkExceptionLeases(readFileSync(leasePath, 'utf8'), localTodayIso()), []);

    const archPath = join(ROOT, 'ARCHITECTURE.md');
    assert.ok(existsSync(archPath), 'ARCHITECTURE.md must exist');
    const archLines = readFileSync(archPath, 'utf8').replace(/\r?\n$/, '').split(/\r?\n/).length;
    assert.ok(archLines <= 100, `ARCHITECTURE.md has ${archLines} lines (> 100); keep only slow-changing authority maps & ADRs`);

    const agentsPath = join(ROOT, 'AGENTS.md');
    const claudePath = join(ROOT, 'CLAUDE.md');
    assert.ok(existsSync(agentsPath), 'AGENTS.md must exist');
    assert.ok(existsSync(claudePath), 'CLAUDE.md must exist');
    assert.deepEqual(
      checkAgentRuleConciseness(readFileSync(agentsPath, 'utf8'), readFileSync(claudePath, 'utf8')),
      [],
    );
  });

  test('architecture ratchets, lease gates and conciseness checks catch concrete violations (negative tests)', () => {
    const bloatedEts = Array.from({ length: 720 }, (_, i) => `const line${i} = ${i};`).join('\n');
    assert.match(checkEtsModuleRatchet('pages/NewFeature.ets', bloatedEts).join('\n'), /LOC 720 exceeds ratchet limit 700/);

    const manyStates = `@ComponentV2 export struct S {\n${Array.from({ length: 24 }, (_, i) => `  @Local private s${i}: number = 0;`).join('\n')}\n  build() {}\n}`;
    assert.match(checkEtsModuleRatchet('pages/NewFeature.ets', manyStates).join('\n'), /@State\/@Local count 24 exceeds ratchet limit 22/);

    const manyBuilders = `@ComponentV2 export struct S {\n${Array.from({ length: 12 }, (_, i) => `  @Builder private b${i}() {}`).join('\n')}\n  build() {}\n}`;
    assert.match(checkEtsModuleRatchet('pages/NewFeature.ets', manyBuilders).join('\n'), /@Builder count 12 exceeds ratchet limit 10/);

    const propDrill = `@ComponentV2 export struct FakeSplit {\n${Array.from({ length: 8 }, (_, i) => `  @Param p${i}: number = 0;`).join('\n')}\n${Array.from({ length: 6 }, (_, i) => `  onAction${i}: () => void = () => {};`).join('\n')}\n  build() {}\n}`;
    assert.match(checkEtsModuleRatchet('pages/FakeSplit.ets', propDrill).join('\n'), /binding count 14 .* exceeds ratchet limit 12/);

    const fatFacade = `export class FatFacade {\n${Array.from({ length: 17 }, (_, i) => `  m${i}(): void {}`).join('\n')}\n}`;
    assert.match(checkEtsModuleRatchet('application/FatFacade.ts', fatFacade).join('\n'), /public method count 17 exceeds ratchet limit 15/);

    const manyImports = Array.from({ length: 20 }, (_, i) => `import { x${i} } from './m${i}';`).join('\n');
    assert.match(checkEtsModuleRatchet('application/Hub.ts', manyImports).join('\n'), /relative import count 20 exceeds ratchet limit 18/);

    const bloatedKt = Array.from({ length: 720 }, (_, i) => `val line${i} = ${i}`).join('\n');
    assert.match(checkKtModuleRatchet('core-domain/src/main/kotlin/Fat.kt', bloatedKt).join('\n'), /LOC 720 exceeds ratchet limit 700/);

    const shrunkEts = Array.from({ length: 750 }, (_, i) => `const line${i} = ${i};`).join('\n');
    assert.match(
      checkEtsModuleRatchet('pages/Legacy.ets', shrunkEts, new Map([['pages/Legacy.ets', { maxLoc: 800 }]])).join('\n'),
      /dropped to 750 below ratchet 800.*tighten LEGACY_ETS_RATCHETS\.maxLoc/,
    );

    const badLeases = '```json\n' + JSON.stringify([
      {
        id: 'EX-BAD-1', tier: 'C', rule: 'R', scope: 'S', owner: 'O',
        created_at: '2026-10-01', expires_at: '2026-11-01', renewals: -1, max_renewals: 1,
        reason: '暂时这样，为了兼容', removal_condition: 'delete',
      },
      {
        id: 'EX-BAD-2', tier: 'A', rule: 'R', scope: 'S', owner: 'O',
        created_at: '2026-12-01', expires_at: '2027-02-01', renewals: 0, max_renewals: 1,
        reason: 'bounded migration', removal_condition: 'delete',
      },
    ]) + '\n```';
    const leaseErrs = checkExceptionLeases(badLeases, '2026-12-15').join('\n');
    assert.match(leaseErrs, /tier "C" must be "A" or "B"/);
    assert.match(leaseErrs, /EXPIRED on 2026-11-01/);
    assert.match(leaseErrs, /vague excuse "暂时这样"/);
    assert.match(leaseErrs, /renewals \(-1\) invalid/);
    assert.match(leaseErrs, /exceeds tier A limit \(14d\)/);

    assert.match(checkDeletedLegacyFiles(ROOT, new Set(['AGENTS.md'])).join('\n'), /violates deletion gate/);

    assert.match(checkAgentRuleConciseness('', '@AGENTS.md').join('\n'), /must not be empty/);
    const overLines = Array.from({ length: AGENT_RULES_LIMITS.maxLines + 1 }, (_, i) => `- rule ${i}`).join('\n') + '\n';
    assert.match(checkAgentRuleConciseness(overLines, '@AGENTS.md').join('\n'), /lines/);
    assert.match(checkAgentRuleConciseness('# rules\n', '# duplicated\n').join('\n'), /@AGENTS\.md/);

    assert.deepEqual(checkEtsModuleRatchet('pages/Clean.ets', '@ComponentV2 export struct Clean { @Local a: number = 1; @Param b: string = ""; onTap: () => void = () => {}; build() {} }'), []);
    assert.deepEqual(checkKtModuleRatchet('core-domain/src/main/kotlin/Clean.kt', 'package com.app.nianji\nfun ok() = 1\n'), []);
  });
}
