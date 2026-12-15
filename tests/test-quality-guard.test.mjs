import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectTestGuardViolationsAst,
  normPath,
  parseArkTs,
  ts,
  walkFiles,
} from './helpers/arkts-ast.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Collects ClassName/StructName -> Set<MethodName> and constructor-owned fields across entry/src/main/ets.
 */
export function collectProductionClassInfo(repoRoot = ROOT) {
  const methodMap = new Map();
  const fieldTypeMap = new Map();
  const baseClassMap = new Map();
  const ownedProps = [];
  const dir = join(repoRoot, 'entry/src/main/ets');
  if (existsSync(dir)) {
    for (const file of walkFiles(dir, /\.(?:ts|ets)$/)) {
      const sf = parseArkTs(file);
      const visit = node => {
        if ((ts.isClassDeclaration(node) || node.kind === ts.SyntaxKind.StructDeclaration) && node.name && ts.isIdentifier(node.name)) {
          const clsName = node.name.text;
          let set = methodMap.get(clsName);
          if (!set) {
            set = new Set();
            methodMap.set(clsName, set);
          }
          if (!fieldTypeMap.has(clsName)) fieldTypeMap.set(clsName, new Map());
          if (ts.isClassDeclaration(node) && node.heritageClauses) {
            for (const clause of node.heritageClauses) {
              if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
              const first = clause.types?.[0]?.expression;
              if (first && ts.isIdentifier(first)) baseClassMap.set(clsName, first.text);
            }
          }
          for (const member of node.members ?? []) {
            if (ts.isMethodDeclaration(member) && member.name && ts.isIdentifier(member.name)) {
              set.add(member.name.text);
            } else if (ts.isPropertyDeclaration(member) && member.name && ts.isIdentifier(member.name)) {
              if (member.initializer && ts.isNewExpression(member.initializer) && ts.isIdentifier(member.initializer.expression)) {
                ownedProps.push({ clsName, propName: member.name.text, targetCls: member.initializer.expression.text });
              }
            } else if (ts.isConstructorDeclaration(member) && member.body) {
              const scanCtor = n => {
                if (
                  ts.isBinaryExpression(n) &&
                  n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
                  ts.isPropertyAccessExpression(n.left) &&
                  n.left.expression.kind === ts.SyntaxKind.ThisKeyword &&
                  ts.isNewExpression(n.right) &&
                  ts.isIdentifier(n.right.expression)
                ) {
                  ownedProps.push({ clsName, propName: n.left.name.text, targetCls: n.right.expression.text });
                }
                if (!ts.isFunctionLike(n)) ts.forEachChild(n, scanCtor);
              };
              ts.forEachChild(member.body, scanCtor);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
  }

  for (const { clsName, propName, targetCls } of ownedProps) {
    if (methodMap.has(targetCls)) fieldTypeMap.get(clsName).set(propName, targetCls);
  }
  for (const clsName of methodMap.keys()) {
    const targetMethods = methodMap.get(clsName);
    const targetFields = fieldTypeMap.get(clsName);
    const seen = new Set([clsName]);
    let parent = baseClassMap.get(clsName);
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const pm = methodMap.get(parent);
      if (pm) for (const m of pm) targetMethods.add(m);
      const pf = fieldTypeMap.get(parent);
      if (pf) for (const [k, v] of pf) if (!targetFields.has(k)) targetFields.set(k, v);
      parent = baseClassMap.get(parent);
    }
  }
  return { methodMap, fieldTypeMap };
}

export function collectProductionClassMethods(repoRoot = ROOT) {
  return collectProductionClassInfo(repoRoot).methodMap;
}

const TEST_RUNNER_NAMES = new Set(['test', 'it', 'describe', 'suite']);
const TEST_RUNNER_SUB_PROPS = new Set(['test', 'only', 'skip', 'todo']);

function isTestEntryCall(node) {
  if (!ts.isCallExpression(node)) return false;
  const expr = node.expression;
  if (ts.isIdentifier(expr) && TEST_RUNNER_NAMES.has(expr.text)) return true;
  if (ts.isPropertyAccessExpression(expr) && TEST_RUNNER_SUB_PROPS.has(expr.name.text)) {
    if (ts.isIdentifier(expr.expression)) {
      return TEST_RUNNER_NAMES.has(expr.expression.text) || expr.name.text === 'test';
    }
    return expr.name.text === 'test';
  }
  return false;
}

function collectBindingNames(bindingName, out) {
  if (!bindingName) return;
  if (ts.isIdentifier(bindingName)) out.push(bindingName.text);
  else if (ts.isObjectBindingPattern(bindingName) || ts.isArrayBindingPattern(bindingName)) {
    for (const el of bindingName.elements) {
      if (ts.isBindingElement(el)) collectBindingNames(el.name, out);
    }
  }
}

function getStringLiteralKey(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

function getPropertyNameText(nameNode) {
  if (!nameNode) return null;
  if (ts.isIdentifier(nameNode)) return nameNode.text;
  if (ts.isStringLiteral(nameNode) || ts.isNoSubstitutionTemplateLiteral(nameNode)) return nameNode.text;
  return null;
}

function classifyArrayUsage(arrExpr) {
  const p = arrExpr.parent;
  if (!p) return 'read';
  if (
    ts.isPropertyAccessExpression(p) &&
    p.expression === arrExpr &&
    (p.name.text === 'push' || p.name.text === 'unshift') &&
    ts.isCallExpression(p.parent) &&
    p.parent.expression === p
  ) {
    return 'write';
  }
  if (
    ts.isPropertyAccessExpression(p) &&
    p.expression === arrExpr &&
    p.name.text === 'splice' &&
    ts.isCallExpression(p.parent) &&
    p.parent.expression === p &&
    ts.isExpressionStatement(p.parent.parent)
  ) {
    return 'write';
  }
  if (
    ts.isPropertyAccessExpression(p) &&
    p.expression === arrExpr &&
    p.name.text === 'length' &&
    ts.isBinaryExpression(p.parent) &&
    p.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    p.parent.left === p
  ) {
    return 'reset';
  }
  if (
    ts.isBinaryExpression(p) &&
    p.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    p.left === arrExpr
  ) {
    return 'reset';
  }
  return 'read';
}

function unwrapAwaitAndParens(expr) {
  let cur = expr;
  while (cur) {
    if (ts.isParenthesizedExpression(cur)) cur = cur.expression;
    else if (ts.isAwaitExpression(cur)) cur = cur.expression;
    else break;
  }
  return cur;
}

/**
 * Counts forbidden vm / new Function / eval / data:text/javascript source slicing in tests.
 */
export function countForbiddenSourceSlicing(source, fileRel = 'tests/synthetic.test.mjs') {
  const sf = ts.createSourceFile(fileRel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let count = 0;
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (node.moduleSpecifier.text === 'node:vm' || node.moduleSpecifier.text === 'vm') count += 1;
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Function') {
      count += 1;
    }
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression) && (node.expression.text === 'eval' || node.expression.text === 'Function')) {
        count += 1;
      }
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0]) {
        const argText = node.arguments[0].getText(sf);
        if (/data:text\/javascript/i.test(argText)) count += 1;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return count;
}

/**
 * AST Test Quality Guard:
 * 1. Detects write-only collection arrays & object-property arrays inside test scopes.
 * 2. Detects sibling-method monkey-patching on production class instances/prototypes.
 */
export function checkTestQuality(fileRel, source, prodClassMethods, prodClassFields = new Map()) {
  const sf = ts.createSourceFile(fileRel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const errors = [];
  const lineOf = node => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const localClasses = new Set();
  const findLocalClasses = node => {
    if (ts.isClassDeclaration(node) && node.name && ts.isIdentifier(node.name)) localClasses.add(node.name.text);
    ts.forEachChild(node, findLocalClasses);
  };
  findLocalClasses(sf);

  const isProdClass = name => prodClassMethods.has(name) && !localClasses.has(name);
  const localFnSummaries = new Map();

  function summarizeLocalFunction(fnName, fnNode) {
    const body = fnNode.body;
    if (!body) return;
    const localInst = new Map();
    let returnSummary = null;
    const paramNames = fnNode.parameters.map(p => (ts.isIdentifier(p.name) ? p.name.text : null));
    const paramPropUsage = paramNames.map(() => ({ escaped: false, props: new Map() }));
    const paramIndexByName = new Map();
    paramNames.forEach((n, idx) => { if (n) paramIndexByName.set(n, idx); });

    const resolveExprClass = expr => {
      const u = unwrapAwaitAndParens(expr);
      if (!u) return null;
      if (ts.isNewExpression(u) && ts.isIdentifier(u.expression) && isProdClass(u.expression.text)) return u.expression.text;
      if (ts.isIdentifier(u)) return localInst.get(u.text) ?? null;
      if (ts.isPropertyAccessExpression(u)) {
        const owner = resolveExprClass(u.expression);
        return owner ? (prodClassFields.get(owner)?.get(u.name.text) ?? null) : null;
      }
      return null;
    };

    const inspectReturnExpr = expr => {
      const u = unwrapAwaitAndParens(expr);
      if (!u) return;
      const cls = resolveExprClass(u);
      if (cls) { returnSummary = { kind: 'instance', className: cls }; return; }
      if (ts.isObjectLiteralExpression(u)) {
        const fields = new Map();
        for (const prop of u.properties) {
          if (ts.isShorthandPropertyAssignment(prop)) {
            const c = localInst.get(prop.name.text);
            if (c) fields.set(prop.name.text, c);
          } else if (ts.isPropertyAssignment(prop)) {
            const key = getPropertyNameText(prop.name);
            const c = resolveExprClass(prop.initializer);
            if (key && c) fields.set(key, c);
          }
        }
        if (fields.size > 0) returnSummary = { kind: 'object', fields };
      }
    };

    const isNestedFn = n =>
      ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) ||
      ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) ||
      ts.isConstructorDeclaration(n);

    const scanFn = (node, inNestedFn, shadowedParams) => {
      if (isNestedFn(node)) {
        const nextShadow = new Set(shadowedParams);
        for (const p of node.parameters ?? []) if (ts.isIdentifier(p.name)) nextShadow.add(p.name.text);
        ts.forEachChild(node, child => scanFn(child, true, nextShadow));
        return;
      }
      if (!inNestedFn && ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const cls = resolveExprClass(node.initializer);
        if (cls) localInst.set(node.name.text, cls);
      }
      if (!inNestedFn && ts.isReturnStatement(node) && node.expression && !returnSummary) {
        inspectReturnExpr(node.expression);
      }
      if (ts.isIdentifier(node) && paramIndexByName.has(node.text) && !shadowedParams.has(node.text)) {
        const pIdx = paramIndexByName.get(node.text);
        const p = node.parent;
        if (ts.isParameter(p) && p.name === node) {
          // declaration site
        } else if ((ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isPropertyAssignment(p) && p.name === node)) {
          // property key
        } else if (ts.isPropertyAccessExpression(p) && p.expression === node) {
          const propName = p.name.text;
          const usage = classifyArrayUsage(p);
          const entry = paramPropUsage[pIdx].props.get(propName) ?? { writes: 0, reads: 0 };
          if (usage === 'write') entry.writes += 1;
          else if (usage === 'read') entry.reads += 1;
          paramPropUsage[pIdx].props.set(propName, entry);
        } else {
          paramPropUsage[pIdx].escaped = true;
        }
      }
      ts.forEachChild(node, child => scanFn(child, inNestedFn, shadowedParams));
    };
    if (ts.isBlock(body)) scanFn(body, false, new Set());
    else { inspectReturnExpr(body); scanFn(body, false, new Set()); }
    localFnSummaries.set(fnName, { returnSummary, paramPropUsage });
  }

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && ts.isIdentifier(stmt.name)) {
      summarizeLocalFunction(stmt.name.text, stmt);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))) {
          summarizeLocalFunction(decl.name.text, decl.initializer);
        }
      }
    }
  }

  function createScope(parent, inTest) {
    return { parent, inTest, arrays: new Map(), objArrays: new Map(), instances: new Map(), objectInstances: new Map(), shadowed: new Set() };
  }
  const lookup = (scope, field, name) => {
    for (let cur = scope; cur; cur = cur.parent) {
      if (cur[field].has(name)) return cur[field].get(name);
      if (cur.shadowed.has(name)) return null;
    }
    return null;
  };
  function resolveExprClass(expr, scope) {
    const u = unwrapAwaitAndParens(expr);
    if (!u) return null;
    if (ts.isIdentifier(u)) return lookup(scope, 'instances', u.text);
    if (ts.isNewExpression(u) && ts.isIdentifier(u.expression) && isProdClass(u.expression.text)) return u.expression.text;
    if (ts.isCallExpression(u) && ts.isIdentifier(u.expression)) {
      const summary = localFnSummaries.get(u.expression.text)?.returnSummary;
      if (summary?.kind === 'instance') return summary.className;
    }
    if (ts.isPropertyAccessExpression(u)) {
      if (ts.isIdentifier(u.expression)) {
        const objMap = lookup(scope, 'objectInstances', u.expression.text);
        if (objMap?.has(u.name.text)) return objMap.get(u.name.text);
      }
      const ownerCls = resolveExprClass(u.expression, scope);
      if (ownerCls) return prodClassFields.get(ownerCls)?.get(u.name.text) ?? null;
    }
    return null;
  }
  function checkSiblingOverride(clsName, propName, node) {
    if (!clsName || !propName || !isProdClass(clsName)) return;
    const methods = prodClassMethods.get(clsName);
    if (methods && methods.has(propName)) {
      errors.push(`${fileRel}:${lineOf(node)}: test overrides sibling method ${clsName}.${propName}() on production instance (drive real collaboration instead)`);
    }
  }
  function finishScope(scope) {
    for (const [name, info] of scope.arrays) {
      if (info.pushes > 0 && info.reads === 0) {
        errors.push(`${fileRel}:${info.line}: write-only test array "${name}" (${info.pushes} write call(s), 0 reads/assertions)`);
      }
    }
    for (const [objName, propMap] of scope.objArrays) {
      for (const [propName, info] of propMap) {
        if (info.pushes > 0 && info.reads === 0) {
          errors.push(`${fileRel}:${info.line}: write-only test array property "${objName}.${propName}" (${info.pushes} write call(s), 0 reads/assertions)`);
        }
      }
    }
  }
  function registerParams(scope, params) {
    for (const p of params ?? []) {
      const names = [];
      collectBindingNames(p.name, names);
      for (const n of names) scope.shadowed.add(n);
    }
  }
  function markObjAllRead(propMap) { for (const info of propMap.values()) info.reads += 1; }

  function walk(node, scope) {
    if (ts.isBlock(node)) {
      const blockScope = createScope(scope, scope.inTest);
      for (const stmt of node.statements) walk(stmt, blockScope);
      finishScope(blockScope);
      return;
    }
    if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) {
      const loopScope = createScope(scope, scope.inTest);
      ts.forEachChild(node, child => walk(child, loopScope));
      finishScope(loopScope);
      return;
    }
    if (ts.isCatchClause(node)) {
      const catchScope = createScope(scope, scope.inTest);
      if (node.variableDeclaration) {
        const names = [];
        collectBindingNames(node.variableDeclaration.name, names);
        for (const n of names) catchScope.shadowed.add(n);
      }
      walk(node.block, catchScope);
      finishScope(catchScope);
      return;
    }
    if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
      if (ts.isFunctionDeclaration(node) && node.name && ts.isIdentifier(node.name)) scope.shadowed.add(node.name.text);
      const fnScope = createScope(scope, scope.inTest);
      registerParams(fnScope, node.parameters);
      if (node.body) walk(node.body, fnScope);
      finishScope(fnScope);
      return;
    }
    if (isTestEntryCall(node)) {
      walk(node.expression, scope);
      for (const arg of node.arguments) {
        if (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) {
          const testScope = createScope(scope, true);
          registerParams(testScope, arg.parameters);
          if (arg.body) walk(arg.body, testScope);
          finishScope(testScope);
        } else walk(arg, scope);
      }
      return;
    }
    if (ts.isVariableDeclaration(node)) {
      const names = [];
      collectBindingNames(node.name, names);
      if (node.initializer) walk(node.initializer, scope);
      const initUnwrapped = unwrapAwaitAndParens(node.initializer);
      if (ts.isIdentifier(node.name)) {
        const name = node.name.text;
        scope.shadowed.add(name);
        if (scope.inTest && node.initializer && ts.isArrayLiteralExpression(node.initializer) && node.initializer.elements.length === 0) {
          scope.arrays.set(name, { line: lineOf(node), pushes: 0, reads: 0 });
        } else if (scope.inTest && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
          const propMap = new Map();
          for (const prop of node.initializer.properties) {
            if (ts.isPropertyAssignment(prop) && ts.isArrayLiteralExpression(prop.initializer) && prop.initializer.elements.length === 0) {
              const key = getPropertyNameText(prop.name);
              if (key) propMap.set(key, { line: lineOf(prop), pushes: 0, reads: 0 });
            }
          }
          if (propMap.size > 0) scope.objArrays.set(name, propMap);
        } else {
          const clsName = resolveExprClass(node.initializer, scope);
          if (clsName) scope.instances.set(name, clsName);
          else if (initUnwrapped && ts.isCallExpression(initUnwrapped) && ts.isIdentifier(initUnwrapped.expression)) {
            const ret = localFnSummaries.get(initUnwrapped.expression.text)?.returnSummary;
            if (ret?.kind === 'object') scope.objectInstances.set(name, ret.fields);
          }
        }
      } else if (ts.isObjectBindingPattern(node.name)) {
        for (const n of names) scope.shadowed.add(n);
        let objFields = null;
        if (initUnwrapped && ts.isCallExpression(initUnwrapped) && ts.isIdentifier(initUnwrapped.expression)) {
          const ret = localFnSummaries.get(initUnwrapped.expression.text)?.returnSummary;
          if (ret?.kind === 'object') objFields = ret.fields;
        } else if (initUnwrapped && ts.isIdentifier(initUnwrapped)) {
          objFields = lookup(scope, 'objectInstances', initUnwrapped.text);
        }
        if (objFields) {
          for (const el of node.name.elements) {
            if (!ts.isBindingElement(el) || !ts.isIdentifier(el.name)) continue;
            const srcKey = el.propertyName ? getPropertyNameText(el.propertyName) : el.name.text;
            const clsName = srcKey ? objFields.get(srcKey) : null;
            if (clsName) scope.instances.set(el.name.text, clsName);
          }
        }
      } else {
        for (const n of names) scope.shadowed.add(n);
      }
      return;
    }

    if (ts.isIdentifier(node)) {
      const p = node.parent;
      const isDeclOrKey =
        (ts.isVariableDeclaration(p) && p.name === node) ||
        (ts.isPropertyAccessExpression(p) && p.name === node) ||
        (ts.isPropertyAssignment(p) && p.name === node);
      if (!isDeclOrKey) {
        const arr = lookup(scope, 'arrays', node.text);
        if (arr) {
          const usage = classifyArrayUsage(node);
          if (usage === 'write') arr.pushes += 1;
          else if (usage === 'read') arr.reads += 1;
        }
        const propMap = lookup(scope, 'objArrays', node.text);
        if (propMap) {
          if (ts.isPropertyAccessExpression(p) && p.expression === node) {
            const entry = propMap.get(p.name.text);
            if (entry) {
              const usage = classifyArrayUsage(p);
              if (usage === 'write') entry.pushes += 1;
              else if (usage === 'read') entry.reads += 1;
            }
          } else if (ts.isCallExpression(p) && p.arguments.includes(node) && ts.isIdentifier(p.expression) && localFnSummaries.has(p.expression.text)) {
            const argIdx = p.arguments.indexOf(node);
            const paramUsage = localFnSummaries.get(p.expression.text).paramPropUsage[argIdx];
            if (!paramUsage || paramUsage.escaped) markObjAllRead(propMap);
            else {
              for (const [propName, entry] of propMap) {
                const u = paramUsage.props.get(propName);
                if (u) { entry.pushes += u.writes; entry.reads += u.reads; }
              }
            }
          } else markObjAllRead(propMap);
        }
      }
    }

    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const lhs = node.left;
      if (ts.isPropertyAccessExpression(lhs)) {
        if (ts.isPropertyAccessExpression(lhs.expression) && lhs.expression.name.text === 'prototype' && ts.isIdentifier(lhs.expression.expression)) {
          checkSiblingOverride(lhs.expression.expression.text, lhs.name.text, node);
        } else {
          checkSiblingOverride(resolveExprClass(lhs.expression, scope), lhs.name.text, node);
        }
      } else if (ts.isElementAccessExpression(lhs)) {
        const key = getStringLiteralKey(lhs.argumentExpression);
        if (key) {
          if (ts.isPropertyAccessExpression(lhs.expression) && lhs.expression.name.text === 'prototype' && ts.isIdentifier(lhs.expression.expression)) {
            checkSiblingOverride(lhs.expression.expression.text, key, node);
          } else {
            checkSiblingOverride(resolveExprClass(lhs.expression, scope), key, node);
          }
        }
      }
    }

    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const prop = callee.name.text;
      if (ts.isIdentifier(callee.expression) && callee.expression.text === 'Object') {
        if (prop === 'assign' && node.arguments.length >= 2) {
          const clsName = resolveExprClass(node.arguments[0], scope);
          if (clsName) {
            for (const srcArg of node.arguments.slice(1)) {
              if (!ts.isObjectLiteralExpression(srcArg)) continue;
              for (const p of srcArg.properties) {
                const key = getPropertyNameText(p.name);
                if (key) checkSiblingOverride(clsName, key, p);
              }
            }
          }
        } else if (prop === 'defineProperty' && node.arguments.length >= 2) {
          const clsName = resolveExprClass(node.arguments[0], scope);
          const key = getStringLiteralKey(node.arguments[1]);
          if (clsName && key) checkSiblingOverride(clsName, key, node);
        }
      } else if (prop === 'method' && node.arguments.length >= 2) {
        const isMockReceiver =
          (ts.isIdentifier(callee.expression) && callee.expression.text === 'mock') ||
          (ts.isPropertyAccessExpression(callee.expression) && callee.expression.name.text === 'mock');
        if (isMockReceiver) {
          const clsName = resolveExprClass(node.arguments[0], scope);
          const key = getStringLiteralKey(node.arguments[1]);
          if (clsName && key) checkSiblingOverride(clsName, key, node);
        }
      }
    }
    ts.forEachChild(node, child => walk(child, scope));
  }

  const rootScope = createScope(null, false);
  for (const stmt of sf.statements) walk(stmt, rootScope);
  finishScope(rootScope);
  return errors;
}

// Bidirectional ratchet for existing .ets host-test adapters (must ONLY shrink; 0 new slicing allowed).
export const FROZEN_SOURCE_SLICING_TESTS = new Map([
  ['tests/device-test-guards.test.mjs', 5],
  ['tests/font-scale-adapter.test.mjs', 1],
]);

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('all test files have zero write-only push arrays, sibling-method overrides, focus/skip or unseeded Math.random and respect source-slicing ratchet', () => {
    const { methodMap: prodClassMethods, fieldTypeMap: prodClassFields } = collectProductionClassInfo(ROOT);
    assert.ok(prodClassMethods.has('BackupService'), 'must discover real production classes');
    assert.ok(prodClassMethods.has('SequenceService'), 'must discover real production classes');

    const offenders = [];
    const seen = new Set();
    for (const full of walkFiles(join(ROOT, 'tests'), /\.test\.mjs$/)) {
      const rel = normPath(relative(ROOT, full));
      seen.add(rel);
      if (rel === 'tests/test-quality-guard.test.mjs') continue;
      const src = readFileSync(full, 'utf8');
      offenders.push(...checkTestQuality(rel, src, prodClassMethods, prodClassFields));
      const sliceCount = countForbiddenSourceSlicing(src, rel);
      const cap = FROZEN_SOURCE_SLICING_TESTS.get(rel) ?? 0;
      if (sliceCount > cap) {
        offenders.push(`${rel}: forbidden vm/Function/eval/data-url source slicing count ${sliceCount} exceeds ratchet ${cap}`);
      } else if (FROZEN_SOURCE_SLICING_TESTS.has(rel) && sliceCount < cap) {
        offenders.push(`${rel}: source slicing dropped to ${sliceCount} below ratchet ${cap} — tighten FROZEN_SOURCE_SLICING_TESTS`);
      }
      for (const v of collectTestGuardViolationsAst(rel, src)) offenders.push(v.message);
    }
    for (const key of FROZEN_SOURCE_SLICING_TESTS.keys()) {
      if (!seen.has(key)) offenders.push(`stale FROZEN_SOURCE_SLICING_TESTS entry: ${key}`);
    }
    for (const full of walkFiles(join(ROOT, 'entry/src/ohosTest/ets/test'), /\.test\.ets$/)) {
      const rel = normPath(relative(ROOT, full));
      const src = readFileSync(full, 'utf8');
      for (const v of collectTestGuardViolationsAst(rel, src)) offenders.push(v.message);
    }
    assert.deepEqual(offenders, [], `test quality guard violations:\n${offenders.join('\n')}`);
  });

  test('test quality AST guard catches write-only arrays, sibling overrides, slicing and non-determinism (negative tests)', () => {
    const { methodMap: prodClassMethods } = collectProductionClassInfo(ROOT);

    const badPush = `
      test('fake recording', () => {
        const events = [];
        events.push('step1');
        events.length = 0;
        assert.equal(1, 1);
      });
    `;
    assert.match(checkTestQuality('tests/synthetic.test.mjs', badPush, prodClassMethods).join('\n'), /write-only test array "events"/);

    const goodPush = `
      test('real assertion', () => {
        const events = [];
        events.push('step1');
        assert.deepEqual(events, ['step1']);
      });
    `;
    assert.deepEqual(checkTestQuality('tests/synthetic.test.mjs', goodPush, prodClassMethods), []);

    const badOverrides = `
      test('mocks sibling method', (t) => {
        const svc = new BackupService();
        svc.restore = async () => {};
        svc['inspect'] = async () => null;
        Object.assign(svc, { exportBackup: async () => '' });
        Object.defineProperty(svc, 'lastExport', { value: async () => null });
        t.mock.method(svc, 'markExported', async () => {});
        BackupService.prototype.restore = async () => {};
      });
    `;
    const overrideErrs = checkTestQuality('tests/synthetic.test.mjs', badOverrides, prodClassMethods);
    assert.equal(overrideErrs.length, 6);

    assert.equal(countForbiddenSourceSlicing("import { runInNewContext } from 'node:vm'; new Function('1')(); eval('1'); import('data:text/javascript,export{}');"), 4);
    assert.equal(countForbiddenSourceSlicing("import assert from 'node:assert/strict'; assert.equal(1, 1);"), 0);

    const badGuard = "test.only('x', () => { Math.random(); }); test('y', { skip: true }, () => {});";
    assert.equal(collectTestGuardViolationsAst('tests/synthetic.test.mjs', badGuard).length, 3);
  });
}
