/**
 * Shared helpers for recognising tests and assertions.
 *
 * Design rule: when a helper is unsure, it answers in the way that makes a
 * rule stay quiet. A missed fake test is better than a false alarm.
 */

const TEST_NAMES = new Set(['test', 'it', 'specify', 'fit', 'xit', 'xtest', 'xspecify']);
const HOOK_NAMES = new Set(['beforeEach', 'beforeAll', 'afterEach', 'afterAll', 'before', 'after']);
const TEST_MODIFIERS = new Set([
  'only', 'skip', 'todo', 'concurrent', 'sequential', 'failing', 'fails', 'fail',
  'each', 'for', 'skipIf', 'runIf', 'serial', 'fixme', 'slow', 'if', 'todoIf',
]);
const EXPECT_MODIFIERS = new Set(['not', 'resolves', 'rejects']);
const EXPECT_ENTRY_MODIFIERS = new Set(['soft', 'poll']);

/** Remove parentheses-like and TypeScript-only wrappers: `x as T`, `x!`, `x satisfies T`, `a?.b`. */
export function unwrap(node) {
  let current = node;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'ChainExpression' ||
      current.type === 'ParenthesizedExpression')
  ) {
    current = current.expression;
  }
  return current;
}

export function isFunction(node) {
  return (
    node?.type === 'ArrowFunctionExpression' ||
    node?.type === 'FunctionExpression' ||
    node?.type === 'FunctionDeclaration'
  );
}

/** Name of a member access: `a.b` and `a['b']` give `b`, anything dynamic gives null. */
export function propertyName(member) {
  if (member?.type !== 'MemberExpression') return null;
  if (!member.computed) return member.property.type === 'Identifier' ? member.property.name : null;
  const property = unwrap(member.property);
  return property.type === 'Literal' && typeof property.value === 'string' ? property.value : null;
}

/** String value of a literal or an expression-free template, otherwise null. */
export function staticString(node) {
  const value = unwrap(node);
  if (value?.type === 'Literal' && typeof value.value === 'string') return value.value;
  if (value?.type === 'TemplateLiteral' && value.expressions.length === 0) {
    return value.quasis[0].value.cooked;
  }
  return null;
}

/** Find the scope-manager variable an identifier refers to, or null for undeclared globals. */
export function findVariable(sourceCode, identifier) {
  let scope = sourceCode.getScope(identifier);
  while (scope) {
    const variable = scope.set.get(identifier.name);
    if (variable) return variable;
    scope = scope.upper;
  }
  return null;
}

/** True when the identifier is a global or an import, so not something defined in this file. */
export function isGlobalOrImported(sourceCode, identifier) {
  const variable = findVariable(sourceCode, identifier);
  if (!variable || variable.defs.length === 0) return true;
  return variable.defs.every((def) => {
    if (def.type === 'ImportBinding') return true;
    // const { test } = require('node:test')
    if (def.type !== 'Variable') return false;
    const init = unwrap(def.node.init);
    return init?.type === 'CallExpression' && init.callee.type === 'Identifier' && init.callee.name === 'require';
  });
}

/**
 * Break a callee into its root identifier and property names.
 * `test.concurrent.each(table)` gives { root: test, names: ['concurrent', 'each'] }.
 */
export function calleeChain(callee) {
  const names = [];
  let current = unwrap(callee);
  while (current) {
    if (current.type === 'Identifier') return { root: current, names: names.reverse() };
    if (current.type === 'MemberExpression') {
      const name = propertyName(current);
      if (name === null) return null;
      names.push(name);
      current = unwrap(current.object);
    } else if (current.type === 'CallExpression') {
      current = unwrap(current.callee);
    } else if (current.type === 'TaggedTemplateExpression') {
      current = unwrap(current.tag);
    } else {
      return null;
    }
  }
  return null;
}

/**
 * Describe a call that defines a test, or return null.
 * Handles `test()`, `it.skip()`, `test.each(table)(name, fn)` and `test.each`...`(name, fn)`.
 * `callback` is null for `test.todo('x')` or when the callback is not written inline.
 */
export function parseTest(sourceCode, node) {
  if (node?.type !== 'CallExpression') return null;
  const chain = calleeChain(node.callee);
  if (!chain || !TEST_NAMES.has(chain.root.name)) return null;
  if (!chain.names.every((name) => TEST_MODIFIERS.has(name))) return null;
  // `test.each(table)` on its own only builds the function that defines the tests.
  const last = chain.names.at(-1);
  const calleeIsCall = ['CallExpression', 'TaggedTemplateExpression'].includes(unwrap(node.callee).type);
  if (['each', 'for', 'skipIf', 'runIf', 'if', 'todoIf'].includes(last) && !calleeIsCall) return null;
  if (!isGlobalOrImported(sourceCode, chain.root)) return null;
  const callback = node.arguments.map(unwrap).findLast(isFunction) ?? null;
  const title = node.arguments.length > 0 ? staticString(node.arguments[0]) : null;
  if (!callback && title === null) return null;
  return { node, name: chain.root.name, modifiers: chain.names, title, callback };
}

/** The test that encloses a node, or null. Nodes in helpers defined outside tests give null. */
export function enclosingTest(sourceCode, node) {
  for (let current = node.parent; current; current = current.parent) {
    if (!isFunction(current)) continue;
    let call = current.parent;
    while (call && call !== unwrap(call)) call = call.parent;
    const test = parseTest(sourceCode, call);
    if (test?.callback === current) return test;
  }
  return null;
}

/** True when the function is passed to beforeEach, afterAll and similar. */
export function isHookCallback(sourceCode, fn) {
  const call = fn?.parent;
  if (call?.type !== 'CallExpression' || !call.arguments.includes(fn)) return false;
  const chain = calleeChain(call.callee);
  if (!chain) return false;
  const name = chain.names.at(-1) ?? chain.root.name;
  return HOOK_NAMES.has(name) && isGlobalOrImported(sourceCode, chain.root);
}

/**
 * Describe an expect chain from its `expect(...)` call, or return null.
 *
 * `expect(a).not.toBe(b)` gives:
 *   subject: a, modifiers: ['not'], matcher: 'toBe', args: [b], called: true,
 *   end: the outermost node of the chain.
 * `expect(a)` gives matcher null. `expect(a).toBe` gives matcher 'toBe', called false.
 */
export function parseExpect(sourceCode, node) {
  if (node?.type !== 'CallExpression') return null;
  const chain = calleeChain(node.callee);
  if (!chain || chain.root.name !== 'expect') return null;
  if (unwrap(node.callee).type === 'CallExpression') return null;
  if (!chain.names.every((name) => EXPECT_ENTRY_MODIFIERS.has(name))) return null;
  if (!isGlobalOrImported(sourceCode, chain.root)) return null;

  const modifiers = [];
  let matcher = null;
  let args = [];
  let called = false;
  let end = node;
  while (end.parent) {
    const parent = end.parent;
    if (parent !== unwrap(parent)) {
      end = parent;
      continue;
    }
    if (parent.type === 'MemberExpression' && parent.object === end && matcher === null) {
      const name = propertyName(parent);
      end = parent;
      if (name !== null && EXPECT_MODIFIERS.has(name)) modifiers.push(name);
      else matcher = name ?? '<computed>';
      continue;
    }
    if (parent.type === 'CallExpression' && parent.callee === end && matcher !== null && !called) {
      args = parent.arguments;
      called = true;
      end = parent;
      continue;
    }
    break;
  }
  return { entry: chain.names[0] ?? null, subject: node.arguments[0] ?? null, modifiers, matcher, args, called, end, node };
}

/**
 * Describe an assert call: `assert(x)`, `assert.equal(a, b)`, `t.assert.ok(x)`.
 * `method` is null for a bare `assert(x)`.
 */
export function parseAssert(sourceCode, node) {
  if (node?.type !== 'CallExpression') return null;
  const chain = calleeChain(node.callee);
  if (!chain) return null;
  if (chain.root.name === 'assert') {
    if (!isGlobalOrImported(sourceCode, chain.root)) return null;
    const names = chain.names.filter((name) => name !== 'strict');
    if (names.length > 1) return null;
    return { node, method: names[0] ?? null, args: node.arguments };
  }
  if (chain.names[0] === 'assert' && chain.names.length === 2) {
    return { node, method: chain.names[1], args: node.arguments };
  }
  return null;
}

/** Visit every descendant of a node, including itself. Return false from visit to skip children. */
export function walk(sourceCode, node, visit) {
  if (!node || visit(node) === false) return;
  for (const key of sourceCode.visitorKeys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) for (const item of child) walk(sourceCode, item, visit);
    else if (child) walk(sourceCode, child, visit);
  }
}

/** True for a direct assertion: expect(...), assert(...), t.assert.x(...), expect.fail/unreachable. */
export function isAssertion(sourceCode, node) {
  return parseExpect(sourceCode, node) !== null || parseAssert(sourceCode, node) !== null;
}

/** True when any assertion appears inside the node. */
export function containsAssertion(sourceCode, node) {
  let found = false;
  walk(sourceCode, node, (current) => {
    if (found) return false;
    if (isAssertion(sourceCode, current)) found = true;
    return !found;
  });
  return found;
}

/** True when two expressions are the same code and evaluating them has no side effects. */
export function isSamePureExpression(sourceCode, left, right) {
  const a = unwrap(left);
  const b = unwrap(right);
  if (!a || !b || a.type !== b.type) return false;
  if (!isPure(sourceCode, a) || !isPure(sourceCode, b)) return false;
  const text = (node) => sourceCode.getTokens(node).map((token) => token.value).join(' ');
  return text(a) === text(b);
}

/** True when an expression cannot give a different value each time it is evaluated. */
export function isPure(sourceCode, node) {
  let pure = true;
  walk(sourceCode, node, (current) => {
    if (
      ['CallExpression', 'NewExpression', 'AwaitExpression', 'YieldExpression', 'AssignmentExpression',
        'UpdateExpression', 'TaggedTemplateExpression', 'ImportExpression'].includes(current.type) ||
      isFunction(current)
    ) pure = false;
    return pure;
  });
  return pure;
}

export function docsUrl(rule) {
  return `https://github.com/lojekoscar-web/eslint-plugin-no-fake-tests/blob/main/docs/rules/${rule}.md`;
}
