import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

export function resolveSdkRoot() {
  if (process.env.DEVECO_SDK_HOME && existsSync(join(process.env.DEVECO_SDK_HOME, 'default'))) {
    return join(process.env.DEVECO_SDK_HOME, 'default');
  }
  const studio = process.env.DEVECO_HOME ?? 'D:/Apps/DevEco Studio';
  return join(studio, 'sdk/default');
}

const sdk = resolveSdkRoot();
const loader = join(sdk, 'openharmony/ets/build-tools/ets-loader');
export const ts = require(join(loader, 'node_modules/typescript'));

const etsOptions = JSON.parse(readFileSync(join(loader, 'tsconfig.json'), 'utf8')).compilerOptions;
const hmsComponentsDir = join(sdk, 'hms/ets/build-tools/ets-loader/components');
if (existsSync(hmsComponentsDir)) {
  for (const name of readdirSync(hmsComponentsDir)) {
    if (!name.endsWith('.json')) continue;
    const component = JSON.parse(readFileSync(join(hmsComponentsDir, name), 'utf8'));
    if (component.name && !etsOptions.ets.components.includes(component.name)) {
      etsOptions.ets.components.push(component.name);
    }
  }
}

export function parseArkTs(filePath, source = readFileSync(filePath, 'utf8')) {
  return ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.ets') ? ts.ScriptKind.ETS : ts.ScriptKind.TS,
    filePath.endsWith('.ets') ? etsOptions : undefined,
  );
}

export function walkFiles(dir, extRe) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory()
      ? walkFiles(join(dir, entry.name), extRe)
      : extRe.test(entry.name) ? [join(dir, entry.name)] : [],
  );
}

export const normPath = p => p.replaceAll('\\', '/');

export function hasDecorator(node, names) {
  const mods = ts.canHaveDecorators(node) ? ts.getDecorators(node) : undefined;
  if (!mods) return false;
  return mods.some(dec => {
    const expr = dec.expression;
    const id = ts.isIdentifier(expr)
      ? expr.text
      : ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)
        ? expr.expression.text
        : '';
    return names.has(id);
  });
}

export function hasModifier(node, kind) {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods?.some(m => m.kind === kind);
}

export function collectAstImports(filePath, source = readFileSync(filePath, 'utf8')) {
  const sf = parseArkTs(filePath, source);
  const out = [];
  function visit(node) {
    let spec;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) spec = node.moduleSpecifier;
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      spec = node.moduleReference.expression;
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      spec = node.argument.literal;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      spec = node.arguments[0];
    }
    if (spec && (ts.isStringLiteral(spec) || ts.isNoSubstitutionTemplateLiteral(spec))) {
      out.push({ text: spec.text, line: sf.getLineAndCharacterOfPosition(spec.getStart(sf)).line + 1 });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return out;
}

const TEST_RUNNER_NAMES = new Set(['test', 'it', 'describe', 'suite']);
const FORBIDDEN_TEST_METHODS = new Set(['only', 'skip', 'todo']);
const SINGLE_LINE_TS_SUPPRESSION_RE = /^\/\/+\s*@ts-(ignore|nocheck)\b/i;
const BLOCK_TS_SUPPRESSION_RE = /(?:^\/\*+|(?:\r?\n)\s*\**)\s*@ts-(ignore|nocheck)\b/ig;

function isUnconditionalSkipOrTodoInitializer(node) {
  if (!node) return false;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text.length > 0) {
    return true;
  }
  return false;
}

function isMathIdentifierOrGlobalMath(expr) {
  if (ts.isIdentifier(expr) && expr.text === 'Math') return true;
  if (ts.isPropertyAccessExpression(expr) &&
      ts.isIdentifier(expr.expression) &&
      (expr.expression.text === 'globalThis' || expr.expression.text === 'window') &&
      expr.name.text === 'Math') {
    return true;
  }
  return false;
}

/**
 * Stage 0 与全仓测试守卫共用的 AST 检查：
 * 拦截 .only/.skip/.todo、无条件 { only/skip/todo } 与无种子 Math.random。
 */
export function collectTestGuardViolationsAst(filePath, source) {
  const sf = filePath.toLowerCase().endsWith('.ets')
    ? parseArkTs(filePath, source)
    : ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const violations = [];
  const lineOf = node => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  function visit(node) {
    if (ts.isPropertyAccessExpression(node) &&
        isMathIdentifierOrGlobalMath(node.expression) &&
        node.name.text === 'random') {
      const line = lineOf(node.name);
      const detail = 'unseeded Math.random in test';
      violations.push({ line, kind: 'nondeterministic', detail, message: `${filePath}:${line}: ${detail}` });
    } else if (ts.isElementAccessExpression(node) &&
        isMathIdentifierOrGlobalMath(node.expression) &&
        node.argumentExpression &&
        (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression)) &&
        node.argumentExpression.text === 'random') {
      const line = lineOf(node.argumentExpression);
      const detail = "unseeded Math['random'] in test";
      violations.push({ line, kind: 'nondeterministic', detail, message: `${filePath}:${line}: ${detail}` });
    }

    if (ts.isCallExpression(node)) {
      if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)) {
        const receiver = node.expression.expression.text;
        const prop = node.expression.name.text;
        if (TEST_RUNNER_NAMES.has(receiver) && FORBIDDEN_TEST_METHODS.has(prop)) {
          const line = lineOf(node.expression.name);
          const detail = `forbidden ${receiver}.${prop}()`;
          violations.push({ line, kind: prop === 'only' ? 'focus' : 'skip', detail, message: `${filePath}:${line}: ${detail}` });
        }
      } else if (ts.isElementAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.argumentExpression &&
          (ts.isStringLiteral(node.expression.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.expression.argumentExpression))) {
        const receiver = node.expression.expression.text;
        const prop = node.expression.argumentExpression.text;
        if (TEST_RUNNER_NAMES.has(receiver) && FORBIDDEN_TEST_METHODS.has(prop)) {
          const line = lineOf(node.expression.argumentExpression);
          const detail = `forbidden ${receiver}['${prop}']()`;
          violations.push({ line, kind: prop === 'only' ? 'focus' : 'skip', detail, message: `${filePath}:${line}: ${detail}` });
        }
      }

      if (ts.isIdentifier(node.expression) && TEST_RUNNER_NAMES.has(node.expression.text)) {
        for (const arg of node.arguments) {
          if (!ts.isObjectLiteralExpression(arg)) continue;
          for (const prop of arg.properties) {
            if (!ts.isPropertyAssignment(prop)) continue;
            const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : '';
            if (key === 'only' && prop.initializer.kind === ts.SyntaxKind.TrueKeyword) {
              const line = lineOf(prop);
              const detail = 'forbidden { only: true }';
              violations.push({ line, kind: 'focus', detail, message: `${filePath}:${line}: ${detail}` });
            } else if ((key === 'skip' || key === 'todo') && isUnconditionalSkipOrTodoInitializer(prop.initializer)) {
              const line = lineOf(prop);
              const detail = `forbidden unconditional { ${key}: ... }`;
              violations.push({ line, kind: 'skip', detail, message: `${filePath}:${line}: ${detail}` });
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return violations;
}

export function findTestGuardViolationsAst(filePath, source) {
  return collectTestGuardViolationsAst(filePath, source).map(v => v.message);
}

/**
 * 生产代码类型逃生舱（@ts-ignore / @ts-nocheck）与 debugger 语句 AST 检查。
 */
export function collectProdTsGuardViolationsAst(filePath, source, options = {}) {
  const includeDebugger = options.includeDebugger ?? false;
  const sf = parseArkTs(filePath, source);
  const violations = [];
  const seenPos = new Set();

  function inspectRanges(ranges) {
    if (!ranges) return;
    for (const range of ranges) {
      if (seenPos.has(range.pos)) continue;
      seenPos.add(range.pos);
      const text = source.slice(range.pos, range.end);
      if (text.startsWith('//')) {
        const match = SINGLE_LINE_TS_SUPPRESSION_RE.exec(text);
        if (match) {
          const directive = `@ts-${match[1].toLowerCase()}`;
          const line = sf.getLineAndCharacterOfPosition(range.pos).line + 1;
          violations.push({ line, kind: 'ts-suppression', directive, message: `${filePath}:${line}: forbidden ${directive} directive` });
        }
      } else {
        BLOCK_TS_SUPPRESSION_RE.lastIndex = 0;
        let match;
        while ((match = BLOCK_TS_SUPPRESSION_RE.exec(text)) !== null) {
          const directive = `@ts-${match[1].toLowerCase()}`;
          const atOffset = match[0].lastIndexOf('@');
          const absPos = range.pos + match.index + (atOffset >= 0 ? atOffset : 0);
          const line = sf.getLineAndCharacterOfPosition(absPos).line + 1;
          violations.push({ line, kind: 'ts-suppression', directive, message: `${filePath}:${line}: forbidden ${directive} directive` });
        }
      }
    }
  }

  function visit(node) {
    inspectRanges(ts.getLeadingCommentRanges(source, node.pos));
    inspectRanges(ts.getTrailingCommentRanges(source, node.end));
    if (includeDebugger && node.kind === ts.SyntaxKind.DebuggerStatement) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      violations.push({ line, kind: 'debugger', message: `${filePath}:${line}: forbidden debugger statement` });
    }
    for (const child of node.getChildren(sf)) {
      visit(child);
    }
  }
  visit(sf);
  return violations;
}

export function findTsSuppressionViolationsAst(filePath, source) {
  return collectProdTsGuardViolationsAst(filePath, source, { includeDebugger: false }).map(v => v.message);
}
