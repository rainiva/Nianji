// Narrow page edits to the device cases that can reach the edited words, ids or builder. Pure: texts are inputs.
import { mask, linesOf, parseCases, declarations, importsOf, wordsOf, structMembers as members } from './impact-source.mjs';

const TEST_DIR = 'entry/src/ohosTest/ets/test/';
// A deleted file has no text in the new version.
const testFiles = sources => Object.keys(sources).filter(p => p.startsWith(TEST_DIR) && /\.(?:ets|ts)$/.test(p) && typeof sources[p] === 'string').sort();
const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stripImports = text => text.replace(/^[ \t]*import\b[\s\S]*?;/gm, m => m.replace(/[^\r\n]/g, ' '));

/** Component types a test finds anywhere on screen (ON.type('X') not narrowed by .within). */
export function globalLookupTypes(sources) {
  const types = new Set();
  for (const path of testFiles(sources)) {
    const clean = mask(sources[path], false);
    for (const m of clean.matchAll(/ON\.type\(\s*'(\w+)'\s*\)/g)) {
      const chain = clean.slice(m.index + m[0].length).split(/[;\n]/)[0];
      // A lookup narrowed by text, id, or position next to an id only finds that element or its neighbours; a new element
      // elsewhere cannot shift it (2026-11-22).
      if (!/\.(?:within|text|id)\(|\.is(?:Before|After)\(\s*ON\.id\(/.test(chain)) types.add(m[1]);
    }
  }
  return types;
}

/**
 * Device cases whose code (directly or through helper functions, transitively) contains one of the words
 * or id prefixes. Words match either way round as substrings, so a lookup of part of a sentence still counts.
 */
export function casesReferencing({ ids = [], words = [], fragments = [], variableText = false }, sources) {
  const cjk = text => /[㐀-鿿]/.test(text);
  const idNeedles = [...new Set(ids.filter(n => n.length >= 2))];
  // Chinese words also match a test fragment inside them (tests look up part of a sentence), but only fragments of
  // three or more characters: two-character labels like the 今日 tab are tapped by every case and are not sentence parts.
  // ASCII values match only a whole test string; all-caps codes ('SEQUENTIAL') are never on-screen text (2026-11-22).
  const wordNeedles = [...new Set(words.filter(w => cjk(w) || (w.length >= 3 && !/^[A-Z][A-Z0-9_]*$/.test(w))))];
  // Fixed parts of a template are pieces of a sentence: matched inside test strings whatever their length.
  const fragmentNeedles = [...new Set(fragments.filter(f => f.length >= 2))];
  if (!idNeedles.length && !wordNeedles.length && !fragmentNeedles.length && !variableText) return [];
  const matches = piece => idNeedles.some(id => piece.includes(id)) || fragmentNeedles.some(f => piece.includes(f)) ||
    // A two-character word ('编辑') sits inside many unrelated test strings ('编辑日课'): it matches only a whole string.
    wordNeedles.some(word => !cjk(word) || word.length <= 2 ? piece === word
      : piece.includes(word) || (cjk(piece) && piece.length >= 3 && word.includes(piece)));
  const files = testFiles(sources);
  const cleanOf = Object.fromEntries(files.map(p => [p, stripImports(mask(sources[p], false))]));
  const selected = new Set(), visited = new Set();
  const suiteCases = path => parseCases(sources[path]);
  const owner = (path, line) => {
    const text = sources[path], cases = suiteCases(path);
    const c = cases.find(c => c.start <= line && line <= c.end);
    if (c) return { cases: [c.id] };
    const describeLine = /\bdescribe\(/.test(text) ? lineAt(text, mask(text).search(/\bdescribe\(/)) : 0;
    const span = declarations(text).find(s => s.start <= line && line <= s.end && !(s.start <= describeLine && describeLine <= s.end));
    if (span) return { symbol: span.name };
    // Suite-level code (hooks, shared setup) affects every case of that suite; other file-level code every importer.
    return { cases: cases.length ? cases.map(c => c.id) : files.filter(f => importsOf(f, sources[f], sources).includes(path)).flatMap(f => suiteCases(f).map(c => c.id)) };
  };
  const hit = (path, line) => {
    const found = owner(path, line);
    for (const id of found.cases ?? []) selected.add(id);
    if (found.symbol) callers(path, found.symbol);
  };
  const callers = (path, symbol) => {
    const key = `${path}#${symbol}`;
    if (visited.has(key)) return;
    visited.add(key);
    const pattern = new RegExp(`\\b${escape(symbol)}\\b`, 'g');
    for (const file of files) {
      if (file !== path && !importsOf(file, sources[file], sources).includes(path)) continue;
      const decl = file === path ? declarations(sources[file]).find(s => s.name === symbol) : undefined;
      for (const m of cleanOf[file].matchAll(pattern)) {
        const line = lineAt(cleanOf[file], m.index);
        if (decl && line === decl.start) continue;
        hit(file, line);
      }
    }
  };
  for (const file of files) {
    const clean = cleanOf[file];
    const literals = [...clean.matchAll(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g)];
    for (const m of literals) {
      const pieces = (m[1] ?? m[2] ?? m[3]).split(/\$\{[^}]*\}/).filter(p => p.length >= 2);
      if (pieces.some(matches)) hit(file, lineAt(clean, m.index));
    }
    // Lookups by a variable (task names, dates) can match any shown data.
    if (variableText) for (const m of clean.matchAll(/\.text\(\s*(?!['"`)])/g)) hit(file, lineAt(clean, m.index));
  }
  return [...selected].sort();
}


/** Literal id prefixes passed by callers for a property such as rowId; null when any caller is not a literal prefix. */
function passedPrefixes(struct, property, sources) {
  const prefixes = [];
  for (const [path, text] of Object.entries(sources)) {
    if (!path.startsWith('entry/src/main/ets/pages/')) continue;
    const clean = mask(text, false);
    for (const m of clean.matchAll(new RegExp(`\\b${struct}\\s*\\(\\s*\\{`, 'g'))) {
      const args = clean.slice(m.index, m.index + 600);
      const value = new RegExp(`\\b${property}\\s*:\\s*(['"\`])([^'"\`$]*)`).exec(args);
      if (!value || !value[2]) return null;
      prefixes.push(value[2]);
    }
  }
  return prefixes.length ? prefixes : null;
}

/**
 * { ids, words, dynamicText }: ids, id prefixes and words inside the UI members touched by structural lines; null means the edit can reach
 * any case on the screen (logic member, unresolvable id, or a component type tests find screen-wide).
 */
/**
 * Source of the innermost element block ({…} of a component, if or ForEach) around a line inside a UI member, with the
 * call that opens it; the whole member when the line sits directly in it.
 */
function enclosingBlock(text, line, member) {
  const clean = mask(text), source = linesOf(mask(text, false));
  const lineStart = linesOf(text).slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0);
  const memberLines = source.slice(member.start - 1, member.end).join('\n');
  let depth = 0, open = -1;
  for (let i = lineStart - 1; i > member.open; i--) {
    if (clean[i] === '}') depth++;
    else if (clean[i] === '{') {
      if (depth > 0) { depth--; continue; }
      // An element block follows `X(…)`, `if (…)`, `else` or an arrow; an object literal ({ key: … }) is not one.
      const before = clean.slice(Math.max(member.open, i - 8), i).trimEnd();
      if (/(?:\)|\belse|=>)$/.test(before)) { open = i; break; }
    }
  }
  if (open < 0) return memberLines;
  let close = open, level = 0;
  for (; close < clean.length; close++) {
    if (clean[close] === '{') level++;
    else if (clean[close] === '}' && --level === 0) break;
  }
  // Start at the line that opens the block (the component call or if/ForEach), end after the closing chain.
  const first = lineAt(text, open), last = lineAt(text, close);
  if (first <= member.start) return memberLines;
  return source.slice(first - 1, Math.min(last + 1, member.end)).join('\n');
}

// Code that runs whenever the page opens or leaves: every case through the screen passes it.
const LIFECYCLE = /^(?:aboutToAppear|aboutToDisappear|aboutToReuse|aboutToRecycle|onPageShow|onPageHide|onBackPress|onDidBuild|build)$/;

/**
 * UI members (build/@Builder) that use the method or field a structural line sits in, following calls through other
 * methods of the same struct. null for lifecycle code, decorated watchers, or when no UI member uses it.
 */
function uiUsers(text, scopes, scope, changed) {
  const field = /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:private|public|protected|readonly|static)\s+)*(\w+)\s*[:=]/.exec(changed)?.[1];
  const name = scope ? scope.name : field;
  const struct = scope?.struct ?? scopes.find(s => s.ui)?.struct;
  if (!name || !struct || LIFECYCLE.test(name)) return null;
  const head = linesOf(text).slice(Math.max(0, (scope?.start ?? 1) - 3), scope?.start ?? 0).join('\n');
  if (scope && /@(?:Monitor|Watch|Computed)\b/.test(head)) return null;
  const clean = linesOf(mask(text, false));
  const bodyOf = s => clean.slice(s.start - 1, s.end).join('\n');
  const own = scopes.filter(s => s.struct === struct);
  const found = new Set(), seen = new Set([name]), queue = [name];
  while (queue.length) {
    const use = new RegExp(`\\bthis\\.${queue.shift()}\\b`);
    for (const s of own) {
      if (!use.test(bodyOf(s))) continue;
      if (s.ui) found.add(s);
      else if (LIFECYCLE.test(s.name)) return null;
      else if (!seen.has(s.name)) { seen.add(s.name); queue.push(s.name); }
    }
  }
  return found.size ? [...found] : null;
}

export function structuralScope(oldText, newText, kinds, sources) {
  const types = globalLookupTypes(sources);
  const ids = [], words = [];
  let dynamicText = false;
  for (const [text, items] of [[oldText, kinds.removed], [newText, kinds.added]]) {
    const lines = linesOf(mask(text, false)), scopes = members(text);
    for (const item of items.filter(i => i.kind === 'structural' || i.kind === 'motion')) {
      const scope = scopes.find(s => s.start <= item.line && item.line <= s.end);
      let bodies;
      if (item.kind === 'motion') {
        // Motion reaches only the element it animates; an animateTo around unchanged statements names no element.
        const owners = animatedElements(text, item.line);
        if (owners === null || owners.length && !scope) return null;
        if (!owners.length) continue;
        bodies = [{ body: owners.join('\n'), struct: scope.struct }];
      } else {
        const changed = lines[item.line - 1] ?? '';
        if ([...types].some(type => new RegExp(`\\b${type}\\s*\\(`).test(mask(changed)))) return null;
        // A method or field reaches only the UI members that use it (through other methods); lifecycle code reaches all.
        // Inside UI: only the element block around the edit (2026-11-22, "a component's interaction runs only its cases").
        // Shown data counts only when the edited line shows it; a new button beside a name does not change the name.
        if (scope?.ui) bodies = [{ body: enclosingBlock(text, item.line, scope), struct: scope.struct, data: changed }];
        else {
          const reached = uiUsers(text, scopes, scope, changed);
          if (reached === null) return null;
          bodies = reached.map(s => ({ body: lines.slice(s.start - 1, s.end).join('\n'), struct: s.struct }));
        }
      }
      for (const { body, struct, data } of bodies) {
        for (const m of body.matchAll(/\.id\(\s*([^)]*)\)/g)) {
          const arg = m[1].trim();
          let literal = /^(['"])([^'"]*)\1$/.exec(arg)?.[2] ?? /^`([^`$]+)/.exec(arg)?.[1];
          const property = /^(?:`\$\{)?this\.(\w+)\}?/.exec(arg)?.[1];
          if (literal === undefined && property && !/^this\.\w+\(/.test(arg)) {
            // Resolve against callers of the struct that owns this member.
            const prefixes = passedPrefixes(struct, property, sources);
            if (!prefixes) return null;
            ids.push(...prefixes);
            continue;
          }
          if (literal === undefined) return null;
          ids.push(literal);
        }
        words.push(...wordsOf(body));
        ids.push(...templatePrefixes(body));
        dynamicText ||= shownData(data ?? body);
        const children = childIds(body, sources, new Set([struct]));
        if (children === null) return null;
        ids.push(...children.ids);
        words.push(...children.words);
        dynamicText ||= children.dynamicText;
      }
    }
  }
  return { ids: [...new Set(ids)], words: [...new Set(words)], dynamicText };
}

/**
 * Source of each element whose chain carries a transition/animation call on this line: from the component name through
 * the call. [] when the line has none (an animateTo wrapper); null when the owner cannot be found.
 */
function animatedElements(text, line) {
  const clean = mask(text), result = [];
  const back = (i, close, open) => {
    for (let depth = 0; i >= 0; i--) {
      if (clean[i] === close) depth++;
      else if (clean[i] === open && --depth === 0) return i - 1;
    }
    return -1;
  };
  const skip = i => { while (i >= 0 && /\s/.test(clean[i])) i--; return i; };
  for (const m of clean.matchAll(/\.\s*(?:transition|animation)\s*\(/g)) {
    if (lineAt(text, m.index) !== line) continue;
    let end = m.index + m[0].length;
    for (let depth = 1; depth && end < clean.length; end++) depth += clean[end] === '(' ? 1 : clean[end] === ')' ? -1 : 0;
    // Walk back over chained calls and a trailing child block to the component call that starts the chain.
    let i = skip(m.index - 1), start = -1;
    while (i >= 0) {
      if (clean[i] === '}') i = skip(back(i, '}', '{'));
      if (clean[i] !== ')') break;
      i = skip(back(i, ')', '('));
      let nameEnd = i;
      while (i >= 0 && /[\w$]/.test(clean[i])) i--;
      if (i === nameEnd) break;
      const before = skip(i);
      if (clean[before] === '.') { i = skip(before - 1); continue; }
      start = i + 1;
      break;
    }
    if (start < 0) return null;
    result.push(text.slice(start, end));
  }
  return result;
}

/** Text or Span showing data rather than a fixed string. */
const shownData = text => /\b(?:Text|Span)\(\s*(?!['"`)])/.test(mask(text, false));

/** Fixed leading text of template literals, e.g. 'today-row-' from `today-row-${index}`. */
const templatePrefixes = text => [...text.matchAll(/`([^`$]{2,})(?:\$\{|`)/g)].map(m => m[1]);

/** Ids and words inside page structs called from the scope (transitively); null when a child id cannot be resolved. */
function childIds(body, sources, seen) {
  const ids = [], words = [];
  let dynamicText = false;
  for (const m of mask(body, false).matchAll(/\b([A-Z]\w*)\s*\(\s*\{/g)) {
    const name = m[1];
    if (seen.has(name)) continue;
    seen.add(name);
    const entry = Object.entries(sources).find(([path, text]) => path.startsWith('entry/src/main/ets/pages/') &&
      new RegExp(`\\bstruct\\s+${name}\\b`).test(mask(text)));
    if (!entry) continue;
    const text = entry[1];
    const start = mask(text).search(new RegExp(`\\bstruct\\s+${name}\\b`));
    const next = mask(text).slice(start + 1).search(/\bstruct\s+\w+/);
    const own = next < 0 ? text.slice(start) : text.slice(start, start + 1 + next);
    for (const id of own.matchAll(/\.id\(\s*([^)]*)\)/g)) {
      const arg = id[1].trim();
      const literal = /^(['"])([^'"]*)\1$/.exec(arg)?.[2] ?? /^`([^`$]+)/.exec(arg)?.[1];
      // Ids built from this.<param> are covered by the caller's literal prefixes, collected above.
      if (literal === undefined && !/^(?:`\$\{)?this\.\w+\}?/.test(arg)) return null;
      if (literal !== undefined) ids.push(literal);
    }
    words.push(...wordsOf(own));
    ids.push(...templatePrefixes(own));
    dynamicText ||= shownData(own);
    const nested = childIds(own, sources, seen);
    if (nested === null) return null;
    ids.push(...nested.ids);
    words.push(...nested.words);
    dynamicText ||= nested.dynamicText;
  }
  return { ids, words, dynamicText };
}
