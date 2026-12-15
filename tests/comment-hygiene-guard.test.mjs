import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normPath, parseArkTs, ts, walkFiles } from './helpers/arkts-ast.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ETS_ROOT = join(ROOT, 'entry/src/main/ets');
const ANDROID_ROOT = join(ROOT, 'android');

export const DEFAULT_MAX_COMMENT_RATIO = 0.28;
export const MIN_LINES_FOR_DENSITY = 30;

// 双向棘轮：仅冻结存量设计常量与领域契约头注释行数，只减不增，新文件不得超 28% 注释密度。
export const LEGACY_COMMENT_LINE_RATCHETS = new Map([
  ['domain/Stats.ts', 23],
  ['pages/Theme.ets', 30],
]);

const HACK_RE = /\b(?:TODO|FIXME|HACK|XXX|WORKAROUND|KLUDGE|TEMP(?:ORARY)?\s+FIX)\b|暂时这样|临时绕过|先这样|后面再改|以后再修|为了兼容暂时/i;
const LEASE_ID_RE = /\bEX-[A-Z0-9-]+\b/g;
const SUPPRESS_COMMENT_RE = /@ts-ignore|@ts-nocheck|@ts-expect-error|eslint-disable|biome-ignore|noinspection|detekt-disable|ktlint-disable/i;
const BANNER_RE = /[=\-*#~]{8,}/;
const CHANGELOG_RE = /^(?:(?:Added|Changed|Modified|Updated|Removed|Fixed|Refactored)\s+(?:by|from|to|for|in|the|bug|issue)\b|(?:新增|修改为|改为|修复了[^，。]{0,16}(?:bug|问题))[:：])/i;
const WHY_RATIONALE_RE = /\b(?:because|since|so that|so\s+(?:[a-z_]+\s+){1,4}(?:never|won't|cannot|can't|does not|doesn't)|to avoid|to prevent|otherwise|due to|invariant|contract)\b|确保|防止|避免|因为|以免|否则|保证/i;
const NARRATOR_RE = /^(?:Step\s+\d+\s*[:.-]|步骤\s*\d+\s*[:：]|(?:Initialize|Return|Check if|Loop through|Iterate over|Set the|Get the|Create a new|Call the|Update the|Define the|Helper (?:function|method) (?:to|for))\b|(?:返回结果|循环遍历|初始化变量|检查是否为空|设置.{1,12}的值)$)/i;

const MODIFIER_PREFIX = '(?:(?:export|default|async|public|private|protected|internal|override|suspend|inline|data|sealed|open|abstract|readonly)\\s+)*';
const CODE_LINE_RE = new RegExp(
  `^(?:${MODIFIER_PREFIX}(?:(?:const|let|var|val|fun|function|class|interface|type|import|return|throw|await)\\s+|(?:if|for|while|switch|catch)\\s*\\(|else(?:\\s*\\{|\\s+if\\s*\\()|try\\s*\\{)|[A-Za-z_$][\\w$.]*\\s*\\([^)]*\\)\\s*;\\s*$|[{}[\\]();]+\\s*$)`,
);
const SINGLE_LINE_STMT_RE = new RegExp(
  `^${MODIFIER_PREFIX}(?:import\\s+.+\\s+from\\s+['"]|import\\s+[a-z][\\w.]*\\.[A-Za-z_][\\w.*]*\\s*$|export\\s+(?:const|let|var|function|class|interface|type)\\s+|(?:const|let|var)\\s+[A-Za-z_$][\\w$]*\\s*(?::[^=]+)?=\\s*.+;|(?:return|await|throw)\\s+.+;|(?:val|var)\\s+[A-Za-z_][\\w]*\\s*(?::[^=]+)?=\\s*.+|fun\\s+[A-Za-z_][\\w]*\\s*\\([^)]*\\)\\s*(?::|\\{|=>|=))`,
);
const KOTLIN_SUPPRESS_RE = /@(?:(?:file|field|property|get|set|receiver|param|setparam|delegate)\s*:\s*)?Suppress(?:Warnings)?\s*\(/;

export function extractTsComments(fileRel, source) {
  const sf = parseArkTs(fileRel, source);
  const seen = new Map();

  const addRanges = ranges => {
    if (!ranges) return;
    for (const r of ranges) {
      if (seen.has(r.pos)) continue;
      const raw = source.slice(r.pos, r.end);
      const startLine = sf.getLineAndCharacterOfPosition(r.pos).line + 1;
      const endPos = r.end > r.pos ? r.end - 1 : r.pos;
      const endLine = sf.getLineAndCharacterOfPosition(endPos).line + 1;
      const kind = r.kind === ts.SyntaxKind.SingleLineCommentTrivia ? 'line' : 'block';
      const body = kind === 'line'
        ? raw.slice(2).trim()
        : (raw.endsWith('*/') && raw.length >= 4 ? raw.slice(2, -2).trim() : raw.slice(2).trim());
      seen.set(r.pos, { pos: r.pos, line: startLine, endLine, kind, raw, body });
    }
  };

  const visit = node => {
    addRanges(ts.getLeadingCommentRanges(source, node.pos));
    addRanges(ts.getTrailingCommentRanges(source, node.end));
    for (const child of node.getChildren(sf)) visit(child);
  };
  visit(sf);

  return [...seen.values()].sort((a, b) => a.pos - b.pos).map(({ pos: _pos, ...rest }) => rest);
}

export function extractKotlinCommentsAndCodeMask(source) {
  const comments = [];
  const maskChars = [];
  const n = source.length;
  let i = 0;
  let line = 1;
  // Track nested string template interpolations: ${ ... }
  const templateStack = [];

  const emit = (ch, masked) => {
    if (ch === '\n') {
      line += 1;
      maskChars.push('\n');
    } else if (ch === '\r') {
      maskChars.push('\r');
    } else {
      maskChars.push(masked ? ' ' : ch);
    }
  };

  const scanNormalString = () => {
    while (i < n) {
      const ch = source[i];
      if (ch === '\\') {
        emit(ch, true); i += 1;
        if (i < n) { emit(source[i], true); i += 1; }
        continue;
      }
      if (ch === '$' && source[i + 1] === '{') {
        emit('$', true); i += 1;
        emit('{', true); i += 1;
        templateStack.push({ kind: 'normal', braceDepth: 0 });
        return;
      }
      emit(ch, true); i += 1;
      if (ch === '"') return;
    }
  };

  const scanRawString = () => {
    while (i < n) {
      const ch = source[i];
      if (ch === '$' && source[i + 1] === '{') {
        emit('$', true); i += 1;
        emit('{', true); i += 1;
        templateStack.push({ kind: 'raw', braceDepth: 0 });
        return;
      }
      if (ch === '"') {
        let quotes = 0;
        while (i + quotes < n && source[i + quotes] === '"') quotes += 1;
        for (let k = 0; k < quotes; k++) { emit('"', true); i += 1; }
        if (quotes >= 3) return;
        continue;
      }
      emit(ch, true); i += 1;
    }
  };

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    if (templateStack.length > 0) {
      const top = templateStack.at(-1);
      if (ch === '{') {
        top.braceDepth += 1;
        emit(ch, false); i += 1;
        continue;
      }
      if (ch === '}') {
        if (top.braceDepth === 0) {
          emit(ch, true); i += 1;
          templateStack.pop();
          if (top.kind === 'raw') scanRawString();
          else scanNormalString();
          continue;
        }
        top.braceDepth -= 1;
        emit(ch, false); i += 1;
        continue;
      }
    }

    // Triple-quoted raw string
    if (ch === '"' && next === '"' && source[i + 2] === '"') {
      emit('"', true); emit('"', true); emit('"', true); i += 3;
      scanRawString();
      continue;
    }
    // Regular string literal
    if (ch === '"') {
      emit('"', true); i += 1;
      scanNormalString();
      continue;
    }
    // Char literal
    if (ch === "'") {
      emit("'", true); i += 1;
      while (i < n) {
        const c = source[i];
        if (c === '\\') {
          emit(c, true); i += 1;
          if (i < n) { emit(source[i], true); i += 1; }
          continue;
        }
        emit(c, true); i += 1;
        if (c === "'") break;
      }
      continue;
    }
    // Line comment
    if (ch === '/' && next === '/') {
      const start = i;
      const startLine = line;
      while (i < n && source[i] !== '\n') { emit(source[i], true); i += 1; }
      const raw = source.slice(start, i);
      comments.push({ line: startLine, endLine: startLine, kind: 'line', raw, body: raw.slice(2).trim() });
      continue;
    }
    // Nested block comment (Kotlin supports /* /* */ */)
    if (ch === '/' && next === '*') {
      const start = i;
      const startLine = line;
      let depth = 1;
      emit('/', true); emit('*', true); i += 2;
      while (i < n && depth > 0) {
        if (source[i] === '/' && source[i + 1] === '*') {
          depth += 1;
          emit('/', true); emit('*', true); i += 2;
        } else if (source[i] === '*' && source[i + 1] === '/') {
          depth -= 1;
          emit('*', true); emit('/', true); i += 2;
        } else {
          emit(source[i], true); i += 1;
        }
      }
      const raw = source.slice(start, i);
      const body = depth === 0 && raw.endsWith('*/') && raw.length >= 4
        ? raw.slice(2, -2).trim()
        : raw.slice(2).trim();
      comments.push({ line: startLine, endLine: line, kind: 'block', raw, body });
      continue;
    }
    emit(ch, false); i += 1;
  }
  return { comments, codeMask: maskChars.join('') };
}

export function extractKotlinComments(source) {
  return extractKotlinCommentsAndCodeMask(source).comments;
}

export function extractComments(fileRel, source) {
  return fileRel.endsWith('.kt') ? extractKotlinComments(source) : extractTsComments(fileRel, source);
}

export function loadActiveLeases(repoRoot = ROOT) {
  const path = join(repoRoot, 'EXCEPTIONS.md');
  if (!existsSync(path)) return new Map();
  const match = readFileSync(path, 'utf8').match(/```json\s*([\s\S]*?)```/);
  if (!match) return new Map();
  try {
    const list = JSON.parse(match[1]);
    const map = new Map();
    if (Array.isArray(list)) {
      for (const item of list) {
        if (typeof item?.id === 'string' && item.id.trim() !== '') {
          map.set(item.id.trim(), typeof item?.scope === 'string' ? item.scope.trim() : '*');
        }
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

function leaseScopeCovers(scope, fileRel) {
  const normScope = normPath(scope);
  const normFile = normPath(fileRel);
  if (normScope === '*' || normScope === '') return true;
  const candidates = [normFile];
  if (!normFile.startsWith('entry/src/main/ets/') && !normFile.startsWith('android/')) {
    candidates.push(`entry/src/main/ets/${normFile}`);
  }
  const cleanScope = normScope.replace(/\/\*+$/, '').replace(/\/$/, '');
  return candidates.some(c => c === cleanScope || c.startsWith(`${cleanScope}/`));
}

function normalizeActiveLeases(options) {
  if (options.activeLeases instanceof Map) return options.activeLeases;
  if (options.activeLeaseIds instanceof Set) {
    return new Map([...options.activeLeaseIds].map(id => [id, '*']));
  }
  return loadActiveLeases(ROOT);
}

function stripBlockDocPrefix(text) {
  return text
    .split(/\r?\n/)
    .map(l => l.trim().replace(/^\*(?!\*)\s?/, '').trim())
    .filter(Boolean);
}

function hasDecorativeBanner(comment) {
  const rawInner = comment.kind === 'line'
    ? comment.raw.slice(2)
    : (comment.raw.endsWith('*/') && comment.raw.length >= 4 ? comment.raw.slice(2, -2) : comment.raw.slice(2));
  const lines = rawInner.split(/\r?\n/).map(l => l.trim());
  return lines.some(line => {
    const withoutLeadingSingleStar = line.replace(/^\*(?!\*)\s?/, '').trim();
    return BANNER_RE.test(withoutLeadingSingleStar);
  });
}

function isNarratorSlop(line) {
  if (!NARRATOR_RE.test(line)) return false;
  if (/^(?:Step\s+\d+\s*[:.-]|步骤\s*\d+\s*[:：])/i.test(line)) return true;
  if (WHY_RATIONALE_RE.test(line)) return false;
  return true;
}

export function checkCommentHygiene(fileRel, source, options = {}) {
  const activeLeases = normalizeActiveLeases(options);
  const ratchets = options.ratchets ?? LEGACY_COMMENT_LINE_RATCHETS;
  const checkRatchet = options.checkRatchet ?? true;
  const errors = [];
  const isKotlin = fileRel.endsWith('.kt');
  const ktParsed = isKotlin ? extractKotlinCommentsAndCodeMask(source) : null;
  const comments = isKotlin ? ktParsed.comments : extractTsComments(fileRel, source);

  const commentedLines = new Set();
  let codeStreak = [];
  const flushStreak = () => {
    if (codeStreak.length >= 2) {
      errors.push(
        `${fileRel}:${codeStreak[0].line}: commented-out dead code block (${codeStreak.length} lines) — delete dead code instead of commenting it out`,
      );
    }
    codeStreak = [];
  };

  const validLeaseLines = new Set();
  for (const c of comments) {
    const ids = c.body.match(LEASE_ID_RE) ?? [];
    if (ids.some(id => activeLeases.has(id) && leaseScopeCovers(activeLeases.get(id), fileRel))) {
      for (let ln = c.line; ln <= c.endLine; ln++) validLeaseLines.add(ln);
    }
  }

  for (const c of comments) {
    for (let ln = c.line; ln <= c.endLine; ln++) commentedLines.add(ln);
    const contentLines = c.kind === 'line' ? [c.body] : stripBlockDocPrefix(c.body);

    // 1. Hack / TODO / excuse comments require an active EXCEPTIONS.md lease covering this scope.
    if (HACK_RE.test(c.body)) {
      const leaseIds = c.body.match(LEASE_ID_RE) ?? [];
      const covering = leaseIds.some(id => activeLeases.has(id) && leaseScopeCovers(activeLeases.get(id), fileRel));
      if (!covering) {
        let extra = '';
        if (leaseIds.length > 0) {
          const outOfScope = leaseIds.find(id => activeLeases.has(id));
          extra = outOfScope
            ? ` (lease ${outOfScope} scope "${activeLeases.get(outOfScope)}" does not cover "${fileRel}")`
            : ` (unknown lease ${leaseIds.join(', ')})`;
        }
        errors.push(
          `${fileRel}:${c.line}: forbidden hack/TODO/excuse comment without active EXCEPTIONS.md lease${extra}: "${c.body.slice(0, 80)}"`,
        );
      }
    }

    // 2. Lint / type-checker suppression comments are forbidden.
    if (SUPPRESS_COMMENT_RE.test(c.body)) {
      errors.push(`${fileRel}:${c.line}: forbidden lint/type suppression comment: "${c.body.slice(0, 80)}"`);
    }

    // 3. Visual ASCII banner dividers (including pure-asterisk block banners).
    if (hasDecorativeBanner(c)) {
      errors.push(`${fileRel}:${c.line}: forbidden decorative comment banner — keep code self-structured`);
    }

    // 4. Changelog comments belong in git history, not source comments.
    if (c.kind === 'line' && CHANGELOG_RE.test(c.body)) {
      errors.push(`${fileRel}:${c.line}: changelog comment belongs in git log, not source: "${c.body.slice(0, 80)}"`);
    }

    // 5. Narrator slop comments restating obvious "what" instead of "why".
    if (c.kind === 'line' && isNarratorSlop(c.body)) {
      errors.push(`${fileRel}:${c.line}: narrator slop comment restating code instead of explaining why: "${c.body.slice(0, 80)}"`);
    }

    // 6. Commented-out dead code (line comments and multi-line block comments).
    if (c.kind === 'line') {
      if (SINGLE_LINE_STMT_RE.test(c.body)) {
        errors.push(`${fileRel}:${c.line}: commented-out code statement — delete dead code: "${c.body.slice(0, 80)}"`);
        flushStreak();
      } else {
        const prev = codeStreak.at(-1);
        if (CODE_LINE_RE.test(c.body) && (!prev || c.line === prev.line + 1)) {
          codeStreak.push(c);
        } else {
          flushStreak();
          if (CODE_LINE_RE.test(c.body)) codeStreak.push(c);
        }
      }
    } else {
      flushStreak();
      let blockCodeLines = 0;
      for (const line of contentLines) {
        if (SINGLE_LINE_STMT_RE.test(line) || CODE_LINE_RE.test(line)) blockCodeLines += 1;
      }
      if (blockCodeLines >= 2) {
        errors.push(
          `${fileRel}:${c.line}: commented-out dead code block (${blockCodeLines} code lines inside block comment) — delete dead code`,
        );
      }
    }
  }
  flushStreak();

  // Kotlin @Suppress / @file:Suppress / @SuppressWarnings scanned on comment/string-stripped code mask.
  if (isKotlin) {
    const maskLines = ktParsed.codeMask.split(/\r?\n/);
    for (let idx = 0; idx < maskLines.length; idx++) {
      const ln = idx + 1;
      if (KOTLIN_SUPPRESS_RE.test(maskLines[idx]) && !validLeaseLines.has(ln) && !validLeaseLines.has(ln - 1)) {
        errors.push(`${fileRel}:${ln}: @Suppress/@SuppressWarnings requires an active EXCEPTIONS.md lease`);
      }
    }
  }

  // 7. Comment density bidirectional ratchet (deduplicated per line).
  const totalLines = source.split(/\r?\n/).length;
  const commentLineCount = commentedLines.size;
  const maxAllowedLines = Math.floor(totalLines * DEFAULT_MAX_COMMENT_RATIO);
  const override = ratchets.get(fileRel);
  if (totalLines < MIN_LINES_FOR_DENSITY) {
    if (checkRatchet && override !== undefined) {
      errors.push(`${fileRel}: stale LEGACY_COMMENT_LINE_RATCHETS entry on short file (${totalLines} < ${MIN_LINES_FOR_DENSITY} lines) — remove override`);
    }
  } else {
    const ceiling = override ?? maxAllowedLines;
    if (commentLineCount > ceiling) {
      const pct = Math.round((commentLineCount / totalLines) * 100);
      errors.push(
        `${fileRel}: comment line count ${commentLineCount}/${totalLines} (${pct}%) exceeds ceiling ${ceiling} — trim redundant comments`,
      );
    } else if (checkRatchet && override !== undefined) {
      if (override <= maxAllowedLines) {
        errors.push(`${fileRel}: redundant LEGACY_COMMENT_LINE_RATCHETS entry (${override} <= default ${maxAllowedLines}) — remove override`);
      } else if (commentLineCount < override) {
        errors.push(`${fileRel}: comment lines dropped to ${commentLineCount} below ratchet ${override} — tighten LEGACY_COMMENT_LINE_RATCHETS`);
      }
    }
  }

  return errors;
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('all HarmonyOS and Android production files pass AST comment hygiene guard and bidirectional density ratchet', () => {
    const activeLeases = loadActiveLeases(ROOT);
    const errors = [];
    const seen = new Set();

    for (const file of walkFiles(ETS_ROOT, /\.(?:ts|ets)$/)) {
      const rel = normPath(relative(ETS_ROOT, file));
      seen.add(rel);
      errors.push(...checkCommentHygiene(rel, readFileSync(file, 'utf8'), { activeLeases }));
    }
    if (existsSync(ANDROID_ROOT)) {
      for (const file of walkFiles(ANDROID_ROOT, /\.kt$/)) {
        const rel = normPath(relative(ANDROID_ROOT, file));
        if (!/^[^/]+\/src\/main\//.test(rel)) continue;
        const key = `android/${rel}`;
        seen.add(key);
        errors.push(...checkCommentHygiene(key, readFileSync(file, 'utf8'), { activeLeases }));
      }
    }
    for (const key of LEGACY_COMMENT_LINE_RATCHETS.keys()) {
      if (!seen.has(key)) errors.push(`stale LEGACY_COMMENT_LINE_RATCHETS entry: ${key} no longer exists`);
    }
    assert.deepEqual(errors, []);
  });

  test('AST TS/ETS extractor handles template interpolations and regex literals without desync or false positives', () => {
    const afterTemplate = [
      'export const a = `hello ${name}`;',
      '// TODO: must stay visible after template interpolation',
      '// @ts-ignore',
      'export const b = `world`;',
    ].join('\n');
    const errs = checkCommentHygiene('application/Template.ts', afterTemplate, { activeLeases: new Map() }).join('\n');
    assert.match(errs, /forbidden hack\/TODO\/excuse/);
    assert.match(errs, /forbidden lint\/type suppression/);

    const cleanTemplatesAndRegex = [
      'export const msg = `prefix ${x} // TODO: inside template tail`;',
      'export const re1 = /https?:\\/\\//;',
      'export const re2 = /\\/\\* TODO \\*\\//;',
      'export const re3 = /[/*]/;',
      '// important: SQLite foreign keys are deferred until COMMIT.',
      '// returns empty array when no rows exist.',
      '// Check if pending exists before opening tx because RDB locks conflict.',
      '// Return early so concurrent refresh never overwrites newer state.',
    ].join('\n');
    assert.deepEqual(checkCommentHygiene('application/Clean.ts', cleanTemplatesAndRegex, { activeLeases: new Map() }), []);
  });

  test('comment hygiene guard catches TODO/hacks, suppressions, banners, changelogs, narrator slop, block dead code, Kotlin edge cases and bidirectional ratchets', () => {
    const badTs = [
      '// TODO: fix this later',
      '// 暂时这样，后面再改',
      '// @ts-ignore',
      '// ========================',
      '/* ********************** */',
      '// Added by AI to handle edge case',
      '// Step 1: validate input',
      '// Return the computed value',
      '// const stale = computeOld();',
      '// if (legacy) {',
      '//   runLegacy();',
      '// }',
      '/*\nconst oldA = legacyCall();\nif (oldA) {\n  runLegacy();\n}\n*/',
      'export const ok = 1;',
    ].join('\n');

    const tsErrs = checkCommentHygiene('application/Bad.ts', badTs, { activeLeases: new Map() }).join('\n');
    assert.match(tsErrs, /forbidden hack\/TODO\/excuse/);
    assert.match(tsErrs, /forbidden lint\/type suppression/);
    assert.equal((tsErrs.match(/decorative comment banner/g) ?? []).length, 2);
    assert.match(tsErrs, /changelog comment/);
    assert.match(tsErrs, /narrator slop/);
    assert.match(tsErrs, /commented-out code statement/);
    assert.match(tsErrs, /commented-out dead code block \(3 lines\)/);
    assert.match(tsErrs, /inside block comment/);

    // Lease validation enforces both existence and scope coverage.
    const leased = '// TODO(EX-2026-01): bounded migration\nexport const x = 1;\n';
    assert.deepEqual(
      checkCommentHygiene('application/Leased.ts', leased, { activeLeases: new Map([['EX-2026-01', 'entry/src/main/ets/application']]) }),
      [],
    );
    assert.match(
      checkCommentHygiene('application/Leased.ts', leased, { activeLeases: new Map([['EX-2026-01', 'entry/src/main/ets/pages']]) }).join('\n'),
      /does not cover/,
    );
    assert.match(
      checkCommentHygiene('application/Leased.ts', leased, { activeLeases: new Map() }).join('\n'),
      /unknown lease EX-2026-01/,
    );

    // Kotlin lexer handles four-quote raw strings, ${...} templates, unclosed comments, use-site @file:Suppress, block lease & code mask.
    const badKt = [
      '@file:Suppress("UNCHECKED_CAST")',
      'package com.app.nianji',
      'val rawFour = """hello""""',
      '// TODO: visible after four-quote raw string',
      'val tmpl = "a ${\n  // FIXME: visible inside template expression\n  "b"\n}"',
      '// private val stale = 1',
      '// override fun oldMethod() {}',
      '/* outer /* nested */ HACK: hidden */',
      '/* TODO',
    ].join('\n');
    const ktErrs = checkCommentHygiene('android/core-domain/src/main/kotlin/Bad.kt', badKt, { activeLeases: new Map() }).join('\n');
    assert.match(ktErrs, /@Suppress\/@SuppressWarnings requires/);
    assert.match(ktErrs, /visible after four-quote raw string/);
    assert.match(ktErrs, /visible inside template expression/);
    assert.match(ktErrs, /private val stale/);
    assert.match(ktErrs, /override fun oldMethod/);
    assert.match(ktErrs, /HACK: hidden/);
    assert.match(ktErrs, /"TODO"/);

    const goodKt = [
      'package com.app.nianji',
      '/** 跨端备份格式必须与鸿蒙 V3 字节一致。 */',
      'fun demo(m: Map<String, String>) = "prefix ${m["// TODO: data not comment"]}"',
      'val doc = "avoid @Suppress(\\"ALL\\")"',
      '// Never write @Suppress("UNCHECKED_CAST") here because casts hide bugs.',
      '/*\n * EX-2026-02: bounded interop\n */',
      '@Suppress("UNCHECKED_CAST")',
      'fun bridged(v: Any) = v as String',
    ].join('\n');
    assert.deepEqual(
      checkCommentHygiene('android/core-domain/src/main/kotlin/Good.kt', goodKt, { activeLeases: new Map([['EX-2026-02', 'android/core-domain']]) }),
      [],
    );

    // Same-line multiple comments are deduplicated per line; bidirectional ratchet catches bloat, tightening & stale short-file overrides.
    const sameLineTwice = Array.from({ length: 30 }, (_, i) => (i < 5 ? `/* a */ export const v${i} = ${i}; /* b */` : `export const v${i} = ${i};`)).join('\n');
    assert.deepEqual(checkCommentHygiene('application/Dedup.ts', sameLineTwice, { activeLeases: new Map() }), []);

    const bloated = Array.from({ length: 12 }, (_, i) => `// 解释理由 ${i}`).concat(
      Array.from({ length: 24 }, (_, i) => `export const v${i} = ${i};`),
    ).join('\n');
    assert.match(checkCommentHygiene('application/Chatty.ts', bloated, { activeLeases: new Map() }).join('\n'), /exceeds ceiling/);

    const tightened = Array.from({ length: 10 }, (_, i) => `// 解释理由 ${i}`).concat(
      Array.from({ length: 22 }, (_, i) => `export const v${i} = ${i};`),
    ).join('\n');
    assert.match(
      checkCommentHygiene('application/Legacy.ts', tightened, { activeLeases: new Map(), ratchets: new Map([['application/Legacy.ts', 12]]) }).join('\n'),
      /dropped to 10 below ratchet 12.*tighten/,
    );
    assert.match(
      checkCommentHygiene('application/Redundant.ts', tightened, { activeLeases: new Map(), ratchets: new Map([['application/Redundant.ts', 8]]) }).join('\n'),
      /exceeds ceiling/,
    );
    assert.match(
      checkCommentHygiene('application/Short.ts', 'export const a = 1;\n', { activeLeases: new Map(), ratchets: new Map([['application/Short.ts', 10]]) }).join('\n'),
      /stale LEGACY_COMMENT_LINE_RATCHETS entry on short file/,
    );
  });
}
