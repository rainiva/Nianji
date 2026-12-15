/**
 * Zero-dependency Kotlin/Java comment & string lexer.
 *
 * Produces:
 *   - comments: line and (nested) block comments with accurate 1-based line ranges
 *   - codeMask: source with comments and string/char contents masked to spaces (newlines preserved)
 *   - commentFree: source with only comments masked to spaces (string literals and newlines preserved)
 */

export function extractKotlinCommentsAndMasks(source) {
  const comments = [];
  const codeMaskChars = [];
  const commentFreeChars = [];
  const n = source.length;
  let i = 0;
  let line = 1;
  const templateStack = [];

  const emit = (ch, maskCode, maskCommentFree) => {
    if (ch === '\n') {
      line += 1;
      codeMaskChars.push('\n');
      commentFreeChars.push('\n');
    } else if (ch === '\r') {
      codeMaskChars.push('\r');
      commentFreeChars.push('\r');
    } else {
      codeMaskChars.push(maskCode ? ' ' : ch);
      commentFreeChars.push(maskCommentFree ? ' ' : ch);
    }
  };

  const scanNormalString = () => {
    while (i < n) {
      const ch = source[i];
      if (ch === '\\') {
        emit(ch, true, false); i += 1;
        if (i < n) { emit(source[i], true, false); i += 1; }
        continue;
      }
      if (ch === '$' && source[i + 1] === '{') {
        emit('$', true, false); i += 1;
        emit('{', true, false); i += 1;
        templateStack.push({ kind: 'normal', braceDepth: 0 });
        return;
      }
      emit(ch, true, false); i += 1;
      if (ch === '"') return;
    }
  };

  const scanRawString = () => {
    while (i < n) {
      const ch = source[i];
      if (ch === '$' && source[i + 1] === '{') {
        emit('$', true, false); i += 1;
        emit('{', true, false); i += 1;
        templateStack.push({ kind: 'raw', braceDepth: 0 });
        return;
      }
      if (ch === '"') {
        let quotes = 0;
        while (i + quotes < n && source[i + quotes] === '"') quotes += 1;
        for (let k = 0; k < quotes; k++) { emit('"', true, false); i += 1; }
        if (quotes >= 3) return;
        continue;
      }
      emit(ch, true, false); i += 1;
    }
  };

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    if (templateStack.length > 0) {
      const top = templateStack.at(-1);
      if (ch === '{') {
        top.braceDepth += 1;
        emit(ch, false, false); i += 1;
        continue;
      }
      if (ch === '}') {
        if (top.braceDepth === 0) {
          emit(ch, true, false); i += 1;
          templateStack.pop();
          if (top.kind === 'raw') scanRawString();
          else scanNormalString();
          continue;
        }
        top.braceDepth -= 1;
        emit(ch, false, false); i += 1;
        continue;
      }
    }

    if (ch === '"' && next === '"' && source[i + 2] === '"') {
      emit('"', true, false); emit('"', true, false); emit('"', true, false); i += 3;
      scanRawString();
      continue;
    }
    if (ch === '"') {
      emit('"', true, false); i += 1;
      scanNormalString();
      continue;
    }
    if (ch === "'") {
      emit("'", true, false); i += 1;
      while (i < n) {
        const c = source[i];
        if (c === '\\') {
          emit(c, true, false); i += 1;
          if (i < n) { emit(source[i], true, false); i += 1; }
          continue;
        }
        emit(c, true, false); i += 1;
        if (c === "'") break;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      const start = i;
      const startLine = line;
      while (i < n && source[i] !== '\n') { emit(source[i], true, true); i += 1; }
      const raw = source.slice(start, i);
      comments.push({ line: startLine, endLine: startLine, kind: 'line', raw, body: raw.slice(2).trim() });
      continue;
    }
    if (ch === '/' && next === '*') {
      const start = i;
      const startLine = line;
      let depth = 1;
      emit('/', true, true); emit('*', true, true); i += 2;
      while (i < n && depth > 0) {
        if (source[i] === '/' && source[i + 1] === '*') {
          depth += 1;
          emit('/', true, true); emit('*', true, true); i += 2;
        } else if (source[i] === '*' && source[i + 1] === '/') {
          depth -= 1;
          emit('*', true, true); emit('/', true, true); i += 2;
        } else {
          emit(source[i], true, true); i += 1;
        }
      }
      const raw = source.slice(start, i);
      const body = depth === 0 && raw.endsWith('*/') && raw.length >= 4
        ? raw.slice(2, -2).trim()
        : raw.slice(2).trim();
      comments.push({ line: startLine, endLine: line, kind: 'block', raw, body });
      continue;
    }
    emit(ch, false, false); i += 1;
  }

  return {
    comments,
    codeMask: codeMaskChars.join(''),
    commentFree: commentFreeChars.join(''),
  };
}
