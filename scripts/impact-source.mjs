// Pure source analysis. Offsets and line numbers always refer to the original text.
import { posix } from 'node:path';
import { LAYOUT_PREDICATES, STYLE_ATTRIBUTES, LAYOUT_ATTRIBUTES } from './impact-map.mjs';

export const linesOf = text => text.replaceAll('\r', '').split('\n');
export const word = name => new RegExp(`\\b${name}\\b`);

/** Mask comments and optionally quoted/template contents without moving braces or newlines. */
export function mask(text, strings = true) {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`/g,
    value => !strings && /^["'`]/.test(value) ? value : value.replace(/[^\n\r]/g, ' '));
}

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;
const tokensOf = text => [...mask(text).matchAll(/[A-Za-z_$][\w$]*|[^\s]/g)].map(m => ({ value: m[0], offset: m.index }));
function closing(tokens, start, left, right) {
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    if (tokens[i].value === left) depth++;
    if (tokens[i].value === right && --depth === 0) return i;
  }
  throw new Error(`Unclosed ${left} at ${tokens[start]?.offset}`);
}

/** Predicate conditions are layout; negated bodies and positive else bodies remain default-path. */
export function layoutLines(text) {
  const tokens = tokensOf(text);
  const result = new Set();
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].value !== 'if' || tokens[i + 1].value !== '(') continue;
    const end = closing(tokens, i + 1, '(', ')');
    if (tokens[end + 1]?.value !== '{') continue;
    const predicates = tokens.slice(i + 2, end).map((t, n) => ({ ...t, index: i + 2 + n }))
      .filter(t => LAYOUT_PREDICATES.includes(t.value));
    if (!predicates.length) continue;
    const blockEnd = closing(tokens, end + 1, '{', '}');
    const positive = predicates.some(t => {
      let previous = t.index - 1;
      while (previous > i + 1 && tokens[previous].value === '(') previous--;
      return tokens[previous].value !== '!';
    });
    const last = positive ? blockEnd : end;
    for (let line = lineAt(text, tokens[i].offset); line <= lineAt(text, tokens[last].offset); line++) result.add(line);
  }
  return result;
}

export function parseCases(text) {
  const clean = mask(text, false);
  const suite = /\bdescribe\(\s*['"]([^'"]+)['"]/.exec(clean)?.[1];
  if (!suite) return [];
  const tokens = tokensOf(text);
  return [...clean.matchAll(/^\s+it\(\s*['"]([^'"]+)['"]/gm)].map(m => {
    const start = clean.indexOf('it(', m.index);
    const arrow = tokens.findIndex(t => t.offset > start && t.value === '=' && text.slice(t.offset, t.offset + 2) === '=>');
    const open = tokens.findIndex((t, i) => i > arrow && t.value === '{');
    if (arrow < 0 || open < 0) throw new Error(`Cannot parse ${suite}#${m[1]}`);
    const end = closing(tokens, open, '{', '}');
    return { id: `${suite}#${m[1]}`, start: lineAt(text, start), end: lineAt(text, tokens[end].offset),
      text: text.slice(start, tokens[end].offset + 1) };
  });
}

export function declarations(text) {
  const clean = mask(text);
  const matches = [...clean.matchAll(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|function|class|struct|interface|type|enum)\s+(\w+)/gm)];
  const lines = linesOf(text);
  return matches.map((m, i) => {
    let start = lineAt(text, m.index);
    while (start > 1 && /^@/.test(lines[start - 2])) start--;
    let end = i + 1 < matches.length ? lineAt(text, matches[i + 1].index) - 1 : lines.length;
    while (end > start && /^@/.test(lines[end - 1])) end--;
    return { name: m[1], start, end };
  });
}

/** Synthetic changes use an LCS with the same whitespace-insensitive equality as git -w. */
export function changedLines(oldText, newText) {
  const old = linesOf(oldText), next = linesOf(newText);
  const normalize = line => line.replace(/\s/g, '');
  const a = old.map(normalize), b = next.map(normalize);
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const removed = [], added = [], groups = [];
  let group;
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; group = undefined; }
    else {
      if (!group) { group = { removed: [], added: [] }; groups.push(group); }
      if (i < a.length && (j === b.length || dp[i + 1][j] >= dp[i][j + 1])) { removed.push(++i); group.removed.push(i); }
      else { added.push(++j); group.added.push(j); }
    }
  }
  return { removed, added, groups };
}

export function parseDiff(diff) {
  const removed = [], added = [], groups = [];
  let group;
  let oldLine = 0, newLine = 0, inHunk = false;
  for (const line of diff.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]); newLine = Number(hunk[2]); inHunk = true;
      group = { removed: [], added: [] }; groups.push(group);
    }
    else if (inHunk && line.startsWith('-')) { removed.push(oldLine); group.removed.push(oldLine++); }
    else if (inHunk && line.startsWith('+')) { added.push(newLine); group.added.push(newLine++); }
    else if (inHunk && line.startsWith(' ')) { oldLine++; newLine++; }
  }
  return { removed, added, groups };
}

function importsLines(text) {
  const result = new Set();
  for (const m of mask(text, false).matchAll(/^[ \t]*(?:import\b[\s\S]*?;|export\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"];?)/gm)) {
    for (let n = lineAt(text, m.index); n <= lineAt(text, m.index + m[0].length); n++) result.add(n);
  }
  return result;
}

const compact = text => text.replace(/\s/g, '');

/** Read complete calls, including nested and multi-line arguments, from masked source. */
function calls(text, pattern) {
  const clean = mask(text), result = [];
  for (const m of clean.matchAll(pattern)) {
    let depth = 1, end = m.index + m[0].length;
    const argsStart = end;
    while (depth && end < clean.length) {
      if (clean[end] === '(') depth++;
      if (clean[end] === ')') depth--;
      end++;
    }
    if (depth) continue;
    result.push({ name: m[1], start: m.index, end, startLine: lineAt(text, m.index), endLine: lineAt(text, end - 1),
      args: clean.slice(argsStart, end - 1), signature: compact(mask(text.slice(m.index, end), false)) });
  }
  return result;
}

function scaleAware(text, layoutNames) {
  const names = [...LAYOUT_PREDICATES, 'fontScale', ...layoutNames];
  return names.some(name => word(name).test(mask(text)));
}

function layoutOptions(args) {
  if (!args.trim()) return true;
  const object = args.trim();
  if (!object.startsWith('{') || !object.endsWith('}')) return false;
  const fields = [], body = object.slice(1, -1);
  let depth = 0, start = 0;
  for (let i = 0; i <= body.length; i++) {
    if ('({['.includes(body[i] ?? '\0')) depth++;
    if (')}]'.includes(body[i] ?? '\0')) depth--;
    if ((body[i] === ',' && depth === 0) || i === body.length) { fields.push(body.slice(start, i)); start = i + 1; }
  }
  return fields.filter(f => f.trim()).every(f => /^(?:space|direction|alignItems|justifyContent|wrap)\s*:/.test(f.trim()));
}

// Pair only headers in the same edit hunk. New wrappers stay structural, and children are classified separately.
function containerPairs(oldText, newText, diff, layoutNames) {
  const texts = [oldText, newText];
  const headers = texts.map(text => calls(text, /\b(Row|Column|Flex|Stack|RelativeContainer)\s*\(/g)
    .filter(call => layoutOptions(call.args) && /^\s*\{/.test(mask(text).slice(call.end)))
    .map(call => {
      const first = text.lastIndexOf('\n', call.start - 1) + 1;
      const last = text.indexOf('\n', call.end);
      return { ...call, key: compact(mask(text.slice(first, call.start) + '@container' + text.slice(call.end, last < 0 ? text.length : last), false)),
        kind: scaleAware(call.args, layoutNames) ? 'layout' : 'style' };
    }));
  const paired = [new Set(), new Set()];
  for (const group of diff.groups ?? [diff]) {
    const touched = headers.map((items, side) => items.filter(h => (side ? group.added : group.removed).some(n => h.startLine <= n && n <= h.endLine)));
    for (const before of touched[0]) for (const after of touched[1]) if (before.key === after.key) {
      paired[0].add(before); paired[1].add(after);
    }
  }
  return paired.map(items => [...items]);
}

/** Preserve line positions while stripping only whitelisted calls and proven container swaps. */
function lineDescriptions(text, stripped, layoutNames) {
  const chars = mask(text, false).split(''), effects = linesOf(text).map(() => []);
  const attributes = calls(text, /\.([A-Za-z_$][\w$]*)\s*\(/g).filter(c => STYLE_ATTRIBUTES.includes(c.name) || LAYOUT_ATTRIBUTES.includes(c.name));
  for (const call of attributes) call.kind = LAYOUT_ATTRIBUTES.includes(call.name) || scaleAware(call.args, layoutNames) ? 'layout' : 'style';
  for (const call of [...attributes, ...stripped]) {
    for (let i = call.start; i < call.end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
    if (call.kind) for (let line = call.startLine; line <= call.endLine; line++) effects[line - 1].push(call);
  }
  return linesOf(chars.join('')).map((line, index) => {
    if (/^\s*Blank\(\)\s*;?\s*$/.test(line)) { effects[index].push({ kind: 'style', signature: 'Blank()' }); line = ''; }
    return { base: compact(line), effects: effects[index] };
  });
}

function differingEffects(before, after) {
  const remaining = [...after], result = [];
  for (const effect of before) {
    const match = remaining.findIndex(other => other.signature === effect.signature);
    if (match < 0) result.push(effect); else remaining.splice(match, 1);
  }
  return [...result, ...remaining];
}

export function lineKinds(oldText, newText, diff = changedLines(oldText, newText), numericConstants = false, layoutNames = []) {
  const texts = [oldText, newText], raw = texts.map(text => linesOf(mask(text, false)));
  const imports = texts.map(importsLines), layouts = texts.map(layoutLines);
  const stripped = containerPairs(oldText, newText, diff, layoutNames);
  // Keep removed/changed identities visible to comparison; mask only additional calls on the new side.
  const oldIds = calls(oldText, /\.(id)\s*\(/g).map(c => c.signature);
  for (const call of calls(newText, /\.(id)\s*\(/g)) {
    const existing = oldIds.indexOf(call.signature);
    if (existing >= 0) oldIds.splice(existing, 1); else stripped[1].push(call);
  }
  // These calls and component types change TestKit lookup, even inside a large-font-only branch.
  const accessibility = texts.map(text => calls(text, /\.(accessibilityGroup)\s*\(/g));
  const lookupLines = [new Set(), new Set()];
  for (const effect of differingEffects(accessibility[0], accessibility[1])) {
    const side = accessibility[0].includes(effect) ? 0 : 1;
    for (let n = effect.startLine; n <= effect.endLine; n++) lookupLines[side].add(n);
  }
  const component = line => /^\s*(Text|Span|Row)\s*\(/.exec(mask(line))?.[1];
  const descriptions = texts.map((text, side) => lineDescriptions(text, stripped[side], layoutNames));
  const numeric = line => line.replace(/(\bconst\s+\w+\s*:\s*number\s*=\s*)[-+]?\d+(?:\.\d+)?(?=\s*;)/, '$1#');
  const classify = (n, side) => {
    const line = raw[side][n - 1]?.trim() ?? '';
    if (!line || imports[side].has(n) || /^@(?:Local|State|Provide|Consume)\s+\w+\s*:\s*\w*Signal\s*=/.test(line)) return 'neutral';
    if (/^[{};\s]+$/.test(line) || /^}\s*else\s*{$/.test(line)) return 'neutral';
    const description = descriptions[side][n - 1];
    const { base, effects } = description;
    if (!effects.length && (!base || /^[{};]+$/.test(base))) return 'neutral';
    const group = diff.groups?.find(g => (side ? g.added : g.removed).includes(n)) ?? diff;
    const counterpart = side ? group.removed : group.added;
    if (lookupLines[side].has(n) || counterpart.some(k =>
      ['Text>Span', 'Span>Text', 'Row>Text', 'Text>Row'].includes(`${component(line)}>${component(raw[1 - side][k - 1])}`))) return 'structural';
    if (layouts[side].has(n)) return 'layout';
    const candidates = counterpart.filter(k => descriptions[1 - side][k - 1]?.base === base);
    if (candidates.length) {
      const kinds = candidates.map(k => maxKind(differingEffects(effects, descriptions[1 - side][k - 1].effects).map(e => e.kind)));
      return ['neutral', 'style', 'layout'].find(kind => kinds.includes(kind));
    }
    if (!base || /^[{};]+$/.test(base)) return maxKind(effects.map(e => e.kind));
    // A new shared numeric literal has no behavior of its own; classify its users' edits separately.
    if (numericConstants && side === 1 && !counterpart.length &&
      /^export\s+const\s+\w+\s*:\s*number\s*=\s*[-+]?\d+(?:\.\d+)?\s*;\s*$/.test(raw[side][n - 1])) return 'style';
    if (numericConstants && counterpart.some(k => numeric(raw[1 - side][k - 1].trim()) === numeric(line) && numeric(line) !== line)) return 'style';
    return 'structural';
  };
  return { removed: diff.removed.map(n => ({ line: n, kind: classify(n, 0) })), added: diff.added.map(n => ({ line: n, kind: classify(n, 1) })) };
}

export const maxKind = kinds => ['structural', 'layout', 'style', 'neutral'].find(k => kinds.includes(k)) ?? 'neutral';
export function classifyPage(oldText, newText, diff, layoutNames) {
  const kinds = lineKinds(oldText, newText, diff, false, layoutNames);
  return maxKind([...kinds.removed, ...kinds.added].map(c => c.kind));
}

/** A symbol's kind cannot inherit a structural edit in an unrelated declaration. */
export function symbolKinds(oldText, newText, diff = changedLines(oldText, newText), layoutNames) {
  const kinds = lineKinds(oldText, newText, diff, true, layoutNames);
  const spans = [declarations(oldText), declarations(newText)];
  return Object.fromEntries(changedSymbols(oldText, newText, diff).map(name => {
    const changes = [kinds.removed, kinds.added].flatMap((items, side) => items.filter(item => {
      const owner = spans[side].find(s => s.start <= item.line && item.line <= s.end);
      return !owner || owner.name === name;
    }));
    return [name, maxKind(changes.map(c => c.kind))];
  }));
}

export function changedSymbols(oldText, newText, diff = changedLines(oldText, newText)) {
  const symbols = new Set();
  for (const [text, lines] of [[oldText, diff.removed], [newText, diff.added]]) {
    const spans = declarations(text), imports = importsLines(text), clean = linesOf(mask(text, false));
    for (const line of lines) {
      const span = spans.find(s => s.start <= line && line <= s.end);
      if (span) symbols.add(span.name);
      else if (clean[line - 1]?.trim() && !imports.has(line)) for (const s of [...declarations(oldText), ...declarations(newText)]) symbols.add(s.name);
    }
  }
  return [...symbols];
}

export function importsOf(path, text, sources) {
  const specs = [...mask(text, false).matchAll(/\b(?:import|export)\s+(?:[^;'"`]*?\s+from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)];
  return specs.flatMap(m => {
    const spec = m[1] ?? m[2];
    if (!spec.startsWith('.')) return [];
    const base = posix.normalize(posix.join(posix.dirname(path), spec));
    return [base, `${base}.ts`, `${base}.ets`, `${base}.mjs`, `${base}/index.ts`].filter(p => Object.hasOwn(sources, p)).slice(0, 1);
  });
}

export function matchesGlob(path, pattern) {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('**', '\0').replaceAll('*', '[^/]*').replaceAll('\0', '.*');
  return new RegExp(`^${escaped}$`).test(path);
}
