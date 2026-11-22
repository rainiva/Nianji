// Pure source analysis. Offsets and line numbers always refer to the original text.
import { posix } from 'node:path';

export const linesOf = text => text.replaceAll('\r', '').split('\n');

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
