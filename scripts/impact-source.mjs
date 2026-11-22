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

const paints = name => STYLE_ATTRIBUTES.includes(name) || LAYOUT_ATTRIBUTES.includes(name);

/**
 * Attribute modifiers (classes implementing AttributeModifier, their subclasses and the constants holding them):
 * 'style' when every attribute they set only paints, else 'structural'. Known kinds from other files are inputs.
 */
export function modifierKinds(text, known = new Map()) {
  const clean = mask(text), tokens = tokensOf(text), local = new Map(), spans = [];
  const classes = [...clean.matchAll(/\bclass\s+(\w+)(?:\s+extends\s+(\w+))?(?:\s+implements\s+([^{]+))?\s*\{/g)].map(m => {
    const open = tokens.findIndex(t => t.offset === m.index + m[0].length - 1);
    const end = tokens[closing(tokens, open, '{', '}')].offset;
    const names = [...clean.slice(m.index, end).matchAll(/\.\s*([A-Za-z_$][\w$]*)\s*\(/g)].map(c => c[1]);
    return { name: m[1], base: m[2], modifier: /\bAttributeModifier\b/.test(m[3] ?? ''), start: lineAt(text, m.index), end: lineAt(text, end),
      paintOnly: names.every(n => paints(n) || /^apply\w*Attribute$/.test(n)) };
  });
  // Classes defined here override inherited knowledge; a base class that is not a known modifier could do anything.
  for (let changed = true; changed;) {
    changed = false;
    for (const c of classes) {
      const baseKind = c.base ? local.get(c.base) ?? known.get(c.base) : undefined;
      if (!c.modifier && baseKind === undefined) continue;
      const kind = c.paintOnly && (!c.base || baseKind === 'style') ? 'style' : 'structural';
      if (local.get(c.name) !== kind) { local.set(c.name, kind); changed = true; }
    }
  }
  const kinds = new Map([...known, ...local]);
  for (const c of classes) if (kinds.has(c.name)) spans.push({ start: c.start, end: c.end, kind: kinds.get(c.name) });
  for (const m of clean.matchAll(/^(?:export\s+)?const\s+(\w+)\s*(?::\s*\w+)?\s*=\s*new\s+(\w+)\s*\(/gm)) {
    if (!kinds.has(m[2])) continue;
    kinds.set(m[1], kinds.get(m[2]));
    spans.push({ start: lineAt(text, m.index), end: lineAt(text, m.index), kind: kinds.get(m[2]) });
  }
  return { kinds, spans };
}

/** An attributeModifier argument paints only when it names at least one modifier and every modifier it names paints. */
function paintingModifier(args, kinds) {
  const names = [...args.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)].map(m => m[1]).filter(n => kinds.has(n));
  return names.length > 0 && names.every(n => kinds.get(n) === 'style');
}

/** Preserve line positions while stripping only whitelisted calls and proven container swaps. */
function lineDescriptions(text, stripped, layoutNames, modifiers = new Map()) {
  const chars = mask(text, false).split(''), effects = linesOf(text).map(() => []);
  const attributes = calls(text, /\.([A-Za-z_$][\w$]*)\s*\(/g).filter(c => paints(c.name) || MOTION_ATTRIBUTES.includes(c.name) ||
    (c.name === 'attributeModifier' && paintingModifier(c.args, modifiers)));
  for (const call of attributes) call.kind = MOTION_ATTRIBUTES.includes(call.name) ? 'motion'
    : LAYOUT_ATTRIBUTES.includes(call.name) || scaleAware(call.args, layoutNames) ? 'layout' : 'style';
  for (const call of [...attributes, ...stripped]) {
    for (let i = call.start; i < call.end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
    if (call.kind) for (let line = call.startLine; line <= call.endLine; line++) effects[line - 1].push(call);
  }
  return linesOf(chars.join('')).map((line, index) => {
    if (/^\s*Blank\(\)\s*;?\s*$/.test(line)) { effects[index].push({ kind: 'style', signature: 'Blank()' }); line = ''; }
    // A drawing primitive without its own handlers only paints; its attributes are classified on their own lines.
    const shape = /^\s*(Path|Circle|Rect|Ellipse|Line|Polyline|Polygon)\(\)\s*;?\s*$/.exec(line);
    if (shape) { effects[index].push({ kind: 'style', signature: `${shape[1]}()` }); line = ''; }
    return { base: arrows(compact(line)), raw: compact(line), effects: effects[index] };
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

/** Where every `this.<name>` sits inside a painting attribute: its kind ('style'/'layout'); null when any use does more. */
function paintedUses(text, name, layoutNames) {
  const attributes = calls(text, /\.([A-Za-z_$][\w$]*)\s*\(/g).filter(c => paints(c.name));
  const kinds = [];
  for (const m of mask(text, false).matchAll(new RegExp(`\\bthis\\.${name}\\b`, 'g'))) {
    const call = attributes.find(c => c.start < m.index && m.index < c.end);
    if (!call) return null;
    kinds.push(LAYOUT_ATTRIBUTES.includes(call.name) || scaleAware(call.args, layoutNames) ? 'layout' : 'style');
  }
  return maxKind([...kinds, 'style']);
}

const MOTION_ATTRIBUTES = ['transition', 'animation'];
/** A void arrow with one statement reads the same as its expression form (left behind by a stripped animateTo). */
const arrows = code => code.replace(/(:void=>)\{([^{};]*);\}/g, '$1$2');

/**
 * animateTo calls new on this side (header on a changed line, no animateTo on the other side of its hunk) whose callback
 * is an arrow: strip all but the callback's statements, so the hunk compares with the statements it now wraps.
 */
function newAnimateTo(texts, diff, side) {
  const text = texts[side], clean = mask(text), tokens = tokensOf(text), result = [];
  const other = linesOf(mask(texts[1 - side]));
  for (const call of calls(text, /(?:\bthis\s*\.\s*getUIContext\s*\(\s*\)\s*\.\s*)?\banimateTo\s*\(/g)) {
    const group = (diff.groups ?? [diff]).find(g => (side ? g.added : g.removed).includes(call.startLine));
    if (!group || (side ? group.removed : group.added).some(n => /\banimateTo\b/.test(other[n - 1] ?? ''))) continue;
    // The callback must be a void arrow; a function reference (`apply`) hides what it changes.
    const arrow = /,\s*\(\s*\)\s*:\s*void\s*=>\s*(\{)?/.exec(call.args);
    if (!arrow) continue;
    const argsStart = call.end - 1 - call.args.length, bodyStart = argsStart + arrow.index + arrow[0].length;
    let tail = call.end - 1; // animateTo's closing parenthesis
    if (arrow[1]) {
      const open = tokens.findIndex(t => t.offset === bodyStart - 1);
      if (open < 0) continue;
      tail = tokens[closing(tokens, open, '{', '}')].offset;
    }
    const semicolon = arrow[1] && clean[call.end] === ';' ? 1 : 0;
    result.push({ start: call.start, end: bodyStart, startLine: call.startLine, endLine: lineAt(text, bodyStart), kind: 'motion',
      signature: `@animateTo${compact(call.args.slice(0, arrow.index))}` },
    { start: tail, end: call.end + semicolon, startLine: lineAt(text, tail), endLine: lineAt(text, call.end), signature: '@animateTo-end' });
  }
  return result;
}

/**
 * New plain containers (no options beyond layout, not a type tests find screen-wide) whose header and closing brace are
 * both changed lines: strip the header as a layout effect and the brace as nothing, so the wrapped children compare as before.
 */
function newWrappers(text, changed, paired, lookupTypes) {
  const clean = mask(text), tokens = tokensOf(text), result = [];
  for (const call of calls(text, /\b(Row|Column|Stack|Flex)\s*\(/g)) {
    const brace = /^\s*\{/.exec(clean.slice(call.end));
    if (!brace || !layoutOptions(call.args) || lookupTypes.includes(call.name) || paired.some(p => p.start === call.start)) continue;
    const open = call.end + brace[0].length - 1;
    let close;
    try { close = tokens[closing(tokens, tokens.findIndex(t => t.offset === open), '{', '}')].offset; } catch { continue; } // fragment without its brace
    if (!changed.has(call.startLine) || !changed.has(lineAt(text, close))) continue;
    // A chain continuing on the next line belonged to whatever that brace closed before; it now styles the wrapper.
    if (/^\s*\n\s*\./.test(clean.slice(clean.indexOf('\n', close) < 0 ? clean.length : clean.indexOf('\n', close)))) continue;
    result.push({ start: call.start, end: open + 1, startLine: call.startLine, endLine: lineAt(text, open), kind: 'layout', signature: '@wrapper' },
      { start: close, end: close + 1, startLine: lineAt(text, close), endLine: lineAt(text, close), signature: '@wrapper-end' });
  }
  return result;
}

/**
 * names: layout export names, or { layout, modifiers, lookupTypes } where modifiers maps modifier classes and constants
 * from other files to their kind and lookupTypes are component types tests find screen-wide.
 */
export function lineKinds(oldText, newText, diff = changedLines(oldText, newText), numericConstants = false, names = []) {
  const context = Array.isArray(names) ? { layout: names } : names;
  const layoutNames = context.layout ?? [], lookupTypes = context.lookupTypes ?? [];
  const texts = [oldText, newText], raw = texts.map(text => linesOf(mask(text, false)));
  // Default for an edit no rule above recognized: inside build()/@Builder and touching no logic, it can only change
  // what the screen looks like or says (2026-11-22, user: narrow by default). Elsewhere, or touching logic, structural.
  const ui = texts.map(text => structMembers(text).filter(m => m.ui));
  const quiet = (n, side, base = '') => {
    const line = raw[side][n - 1] ?? '';
    if (!ui[side].some(m => m.start < n && n <= m.end)) return 'structural';
    if (LOGIC.test(line) || /\bthis\./.test(base ?? '')) return 'structural';
    // A template string mixes fixed words with data; tests look up its fixed parts, so it stays structural (and narrows).
    if (/`[^`]*\$\{/.test(line)) return 'structural';
    // Shown data (Text(this.x), Text(name)) is what tests read values from.
    if (/\b(?:Text|Span|TextInput|TextArea|Search)\s*\(\s*(?![)'"`])/.test(line)) return 'structural';
    const type = /^\s*([A-Z]\w*)\s*\(/.exec(line)?.[1];
    if (type && lookupTypes.includes(type)) return 'structural';
    return wordsOf(line).length ? 'text' : 'style';
  };
  const imports = texts.map(importsLines), layouts = texts.map(layoutLines);
  const modifiers = texts.map(text => modifierKinds(text, context.modifiers ?? new Map()));
  const stripped = containerPairs(oldText, newText, diff, layoutNames);
  [diff.removed, diff.added].forEach((lines, side) => stripped[side].push(...newWrappers(texts[side], new Set(lines), stripped[side], lookupTypes),
    ...newAnimateTo(texts, diff, side)));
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
  const descriptions = texts.map((text, side) => lineDescriptions(text, stripped[side], layoutNames, modifiers[side].kinds));
  // A paint-only field default: same declaration head, every use inside a painting attribute on both sides.
  // A declaration ends with ';' and has a plain type: `onTap: (): void => …` arguments and function-typed fields are not.
  const field = line => /^((?:@\w+(?:\([^)]*\))?\s+)*(?:(?:private|public|protected|readonly)\s+)*(\w+)\s*:\s*[^=()]+?)=(?!>)\s*(.+?);$/.exec(line);
  // An exported number built only from literals and other non-duration constants.
  const derived = line => {
    const m = /^export\s+const\s+(\w+)\s*:\s*number\s*=\s*([\w\s+\-*/().]+?)\s*;\s*$/.exec(line);
    if (!m || /_MS$/.test(m[1])) return null;
    return (m[2].match(/[A-Za-z_$][\w$]*/g) ?? []).every(name => /^[A-Z][A-Z0-9_]*$/.test(name) && !/_MS$/.test(name)) ? m[1] : null;
  };
  const groupBase = (group, side) => arrows((side ? group.added : group.removed).map(k => descriptions[side][k - 1]?.raw ?? '').join(''));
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
    if (modifiers[side].spans.some(s => s.start <= n && n <= s.end && s.kind === 'style')) return 'style';
    if (lookupLines[side].has(n) || counterpart.some(k =>
      ['Text>Span', 'Span>Text', 'Row>Text', 'Text>Row'].includes(`${component(line)}>${component(raw[1 - side][k - 1])}`))) return 'structural';
    if (layouts[side].has(n)) return 'layout';
    const candidates = counterpart.filter(k => descriptions[1 - side][k - 1]?.base === base);
    if (candidates.length) {
      const kinds = candidates.map(k => maxKind(differingEffects(effects, descriptions[1 - side][k - 1].effects).map(e => e.kind)));
      return ['neutral', 'style', 'layout', 'motion'].find(kind => kinds.includes(kind));
    }
    if (!base || /^[{};]+$/.test(base)) return maxKind(effects.map(e => e.kind));
    // Code moved across lines or into a new plain wrapper: the hunk reads the same once paint and wrappers are stripped.
    if (group !== diff && groupBase(group, 0) === groupBase(group, 1)) return maxKind(effects.map(e => e.kind));
    const head = field(line)?.[1].replace(/\s/g, '');
    if (head && counterpart.some(k => field(raw[1 - side][k - 1]?.trim() ?? '')?.[1].replace(/\s/g, '') === head)) {
      const uses = texts.map(text => paintedUses(text, field(line)[2], layoutNames));
      if (uses.every(Boolean)) return maxKind(uses);
    }
    // A new or changed shared number has no behavior of its own; classify its users' edits separately.
    if (numericConstants && side === 1 && !counterpart.length &&
      /^export\s+const\s+\w+\s*:\s*number\s*=\s*[-+]?\d+(?:\.\d+)?\s*;\s*$/.test(raw[side][n - 1])) return 'style';
    if (numericConstants && derived(line) && (!counterpart.length || counterpart.some(k => derived(raw[1 - side][k - 1].trim()) === derived(line)))) return 'style';
    const sameConstant = counterpart.filter(k => numeric(raw[1 - side][k - 1].trim()) === numeric(line) && numeric(line) !== line);
    if (numericConstants && sameConstant.length) {
      // A shared *_MS duration is judged like an inline animation duration.
      const value = text => Number(/=\s*([-+]?\d+(?:\.\d+)?)\s*;/.exec(text)[1]);
      if (!/\bconst\s+\w+_MS\s*:/.test(line)) return 'style';
      const [before, after] = side ? [value(raw[0][sameConstant[0] - 1]), value(line)] : [value(line), value(raw[1][sameConstant[0] - 1])];
      return withinFixedWaits(before, after) ? 'style' : 'structural';
    }
    // Path-data strings (only drawing commands and numbers) cannot be text a test looks up.
    const pathData = text => /^export\s+const\s+(\w+)\s*:\s*string\s*=\s*'[MLHVCSQTAZmlhvcsqtaz\d\s.,+-]+'\s*;\s*$/.exec(text)?.[1];
    if (numericConstants && pathData(line) && (!counterpart.length || counterpart.some(k => pathData(raw[1 - side][k - 1].trim()) === pathData(line)))) return 'style';
    // A field default is judged by its uses above, never by the resource kind it holds.
    const paintResources = !field(line);
    const small = counterpart.map(k => side ? smallEdit(raw[0][k - 1].trim(), line, context.paintParams, paintResources)
      : smallEdit(line, raw[1][k - 1].trim(), context.paintParams, paintResources)).filter(Boolean);
    if (small.length) return ['style', 'text', 'structural'].find(kind => small.includes(kind));
    return quiet(n, side, description.base);
  };
  return { removed: diff.removed.map(n => ({ line: n, kind: classify(n, 0) })), added: diff.added.map(n => ({ line: n, kind: classify(n, 1) })) };
}

/** Struct members with their line ranges and whether they build UI (build() or @Builder). */
export function structMembers(text) {
  const clean = mask(text), result = [];
  let depth = 0, structDepth = -1, headerStart = 0, struct;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      const opened = structDepth < 0 ? /\bstruct\s+(\w+)\s*$/.exec(clean.slice(Math.max(0, i - 80), i)) : null;
      if (opened) { structDepth = depth; headerStart = i + 1; struct = opened[1]; }
      else if (structDepth >= 0 && depth === structDepth + 1) {
        const header = text.slice(headerStart, i);
        const name = [...header.matchAll(/(\w+)\s*\(/g)].at(-1)?.[1];
        const ui = /@Builder\b/.test(header) || name === 'build';
        result.push({ start: lineAt(text, headerStart + header.search(/\S/)), open: i, ui, name, struct });
      }
      depth++;
    } else if (ch === '}') {
      depth--;
      if (structDepth >= 0 && depth === structDepth + 1 && result.length && result.at(-1).end === undefined) {
        result.at(-1).end = lineAt(text, i); headerStart = i + 1;
      } else if (structDepth >= 0 && depth === structDepth) structDepth = -1;
    } else if (ch === ';' && structDepth >= 0 && depth === structDepth + 1) headerStart = i + 1;
  }
  return result.filter(m => m.end !== undefined);
}

/**
 * Device tests wait at most FIXED_WAIT_MS after an action without polling (EditUi and UiHelpers use delayMs(300));
 * polling waits (settled) allow 3000 ms. An animation that ends no later than before, or within that fixed wait, cannot
 * make a test act on a moving or still-hidden component.
 */
export const FIXED_WAIT_MS = 300;
export const withinFixedWaits = (before, after) => after <= Math.max(before, FIXED_WAIT_MS);

const LITERAL = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"/g;
/** Literal contents that can be on-screen words (resource names like 'app.color.ink' are not). */
export const wordsOf = line => [...line.matchAll(LITERAL)].map(m => m[1] ?? m[2]).filter(s => s.length >= 2 && !/^app\./.test(s));

const PAINT_RESOURCE = /^['"]app\.(?:color|media|float)\./;

/** What a device test can act on or depend on: handlers, gestures, bindings, enablement, branches, loops, state writes, navigation, ids. */
const LOGIC = new RegExp([
  String.raw`\.on[A-Z]\w*\s*\(`, String.raw`\.gesture\s*\(`, String.raw`\.(?:bind\w+|enabled|visibility|focusable|hitTestBehavior|responseRegion|swipeAction|draggable|defaultFocus|id|key)\s*\(`,
  String.raw`\bif\s*\(`, String.raw`\belse\b`, String.raw`\b(?:Lazy)?ForEach\s*\(`, String.raw`\bRepeat\s*\(`, '=>', String.raw`\bawait\b`, String.raw`\basync\b`,
  String.raw`\breturn\b`, String.raw`\+\+|--`, String.raw`\banimateTo\b`, String.raw`\$\$`, String.raw`\.(?:push\w*|pop|replace\w*|clear)\s*\(`,
  String.raw`\bthis\.\w+(?:\.\w+)*\s*[-+*/]?=(?!=)`,
  // Sheet, dialog and keyboard options decide whether controls stay reachable (e.g. the save button above the keyboard).
  String.raw`\b(?:keyboardAvoid\w*|expandSafeArea|avoidance|detents|preferType|enableOutsideInteractive|autoCancel|maskColor|showClose|dragBar)\b`,
].join('|'));

/** Top-level comma split of an argument object body, ignoring commas inside brackets and strings. */
function topLevelEntries(body) {
  const entries = [];
  let depth = 0, quote = null, start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0) { entries.push(body.slice(start, i)); start = i + 1; }
  }
  entries.push(body.slice(start));
  return entries.map(e => e.trim()).filter(Boolean);
}

/** Drop `key: value` arguments that the called component only paints with (see paintOnlyParams). */
function withoutPaintArgs(line, paintParams) {
  if (!paintParams?.size) return line;
  return line.replace(/\b([A-Z]\w*)\(\{((?:[^{}]|\{[^{}]*\})*)\}\)/g, (whole, name, body) => {
    const keys = paintParams.get(name);
    if (!keys) return whole;
    const kept = topLevelEntries(body).filter(entry => !keys.has(/^(\w+)\s*:/.exec(entry)?.[1]));
    return `${name}({ ${kept.join(', ')} })`;
  });
}

/**
 * Component params used only inside painting attributes, per struct: a call site that adds or changes one of them
 * changes how the component looks, not what a test can find or do.
 */
export function paintOnlyParams(texts, layoutNames = []) {
  const result = new Map();
  for (const text of texts) {
    if (!text) continue;
    const heads = [...mask(text, false).matchAll(/\bstruct\s+(\w+)\s*\{/g)];
    heads.forEach((head, i) => {
      const body = text.slice(head.index, i + 1 < heads.length ? heads[i + 1].index : text.length);
      const names = [...mask(body, false).matchAll(/@Param\s+(\w+)\s*:/g)].map(m => m[1])
        .filter(name => new RegExp(`\\bthis\\.${name}\\b`).test(body) && paintedUses(body, name, layoutNames) !== null);
      if (names.length) result.set(head[1], new Set(names));
    });
  }
  return result;
}

/**
 * Classify a changed line against one counterpart when they differ only in plain string contents ('text'),
 * an ICON_ constant, or animation timing (duration/delay numbers, Curve.X); null when the edit is anything else.
 */
export function smallEdit(before, after, paintParams, paintResources = false) {
  // A line that keeps its ids unchanged is judged by its other edits; a changed id is never small.
  const idsOf = line => [...line.matchAll(/\.id\s*\(([^)]*)\)/g)].map(m => m[1].trim()).join('\0');
  if (before === after || idsOf(before) !== idsOf(after)) return null;
  // Arguments a component only paints with are dropped first; what remains is judged as usual.
  const [plainBefore, plainAfter] = [withoutPaintArgs(before, paintParams), withoutPaintArgs(after, paintParams)];
  if (plainBefore !== before || plainAfter !== after) {
    if (plainBefore.replace(/\s/g, '') === plainAfter.replace(/\s/g, '')) return 'style';
    return smallEdit(plainBefore, plainAfter, undefined, paintResources);
  }
  const literals = line => [...line.matchAll(LITERAL)].map(m => m[0]);
  const blank = line => line.replace(LITERAL, "''");
  const icons = line => line.replace(/\bICON_[A-Z0-9_]+\b/g, 'ICON_');
  const timings = line => [...line.matchAll(/\b(duration|delay)\s*:\s*(\d+(?:\.\d+)?)/g)].map(m => [m[1], Number(m[2])]);
  const anim = line => line.replace(/\b(duration|delay)\s*:\s*\d+(?:\.\d+)?/g, '$1:#').replace(/\bcurve\s*:\s*Curve\.\w+/g, 'curve:#');
  // Button shape is drawn, not looked up.
  const shapes = line => line.replace(/\bButtonType\.\w+/g, 'ButtonType.#');
  const norm = line => shapes(anim(icons(blank(line))));
  if (norm(before) !== norm(after)) return null;
  const [a, b] = [timings(before), timings(after)];
  if (a.length !== b.length || a.some(([name, value], i) => b[i][0] !== name || !withinFixedWaits(value, b[i][1]))) return 'structural';
  // Color, image and dimension resources only paint; other resource names (strings) stay below.
  const plainWords = line => literals(line).filter(l => !PAINT_RESOURCE.test(l)).join('\0');
  if (paintResources && plainWords(before) === plainWords(after)) return 'style';
  const words = literals(before).join('\0') !== literals(after).join('\0');
  if (!words) return 'style';
  // Resource names and templates are not plain words; a changed resource reference stays structural.
  const changed = [...literals(before), ...literals(after)].filter(l => !literals(before).includes(l) || !literals(after).includes(l));
  return changed.some(l => /^['"]app\./.test(l)) ? 'structural' : 'text';
}

export const maxKind = kinds => ['structural', 'motion', 'layout', 'text', 'style', 'neutral'].find(k => kinds.includes(k)) ?? 'neutral';

/** Words on lines classified 'text', for finding the device cases that look them up. */
export function textWords(oldText, newText, diff = changedLines(oldText, newText), layoutNames = []) {
  const kinds = lineKinds(oldText, newText, diff, false, layoutNames), raw = [oldText, newText].map(text => linesOf(mask(text, false)));
  const [before, after] = [kinds.removed, kinds.added].map((items, side) =>
    new Set(items.filter(item => item.kind === 'text').flatMap(item => wordsOf(raw[side][item.line - 1] ?? ''))));
  // Only the words that changed: an id or a width on the same line is not what the edit touched.
  return [...new Set([...before, ...after])].filter(word => !(before.has(word) && after.has(word)));
}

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
    // Shared files have no word-level case lookup; a changed word there stays structural.
    const kind = maxKind(changes.map(c => c.kind));
    // Shared files have no element-level scope either: motion there reaches every user.
    return [name, kind === 'text' || kind === 'motion' ? 'structural' : kind];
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
