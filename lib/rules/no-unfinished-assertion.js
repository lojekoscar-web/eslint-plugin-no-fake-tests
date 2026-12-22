import { docsUrl, findVariable, isFunction, parseExpect, propertyName, staticString, unwrap } from '../ast.js';

// Libraries whose bare `expect(x)` is known to check nothing.
const EXPECT_SOURCES = new Set([
  'vitest', '@jest/globals', '@playwright/test', 'bun:test', 'chai', 'expect', '@storybook/test',
]);
const UNFINISHED_ENDINGS = new Set(['not', 'resolves', 'rejects']);
const PROMISE_METHODS = new Set(['then', 'catch', 'finally']);

/** True when `expect` is a global or comes from a library we know. */
function isKnownExpect(sourceCode, expectCall) {
  let root = unwrap(expectCall.callee);
  while (root.type === 'MemberExpression') root = unwrap(root.object);
  const definitions = findVariable(sourceCode, root)?.defs ?? [];
  return definitions.every((def) => {
    let source = null;
    if (def.type === 'ImportBinding') source = def.parent.source?.value;
    else if (def.type === 'Variable') source = staticString(unwrap(def.node.init)?.arguments?.[0]);
    return typeof source === 'string' && (source.startsWith('.') || EXPECT_SOURCES.has(source));
  });
}

/** Follow `.a.b()` outwards from a node, stopping before `.then`, `.catch` and `.finally`. */
function outerChain(node) {
  let current = node;
  let called = false;
  while (current.parent) {
    const { parent } = current;
    if (parent !== unwrap(parent)) current = parent;
    else if (parent.type === 'MemberExpression' && parent.object === current && !PROMISE_METHODS.has(propertyName(parent))) {
      current = parent;
    } else if (parent.type === 'CallExpression' && parent.callee === current) {
      current = parent;
      called = true;
    } else break;
  }
  return { node: current, called };
}

/** True when nothing receives the value of the expression. */
function isDiscarded(node) {
  const { parent } = node;
  if (!parent) return false;
  if (parent.type === 'ExpressionStatement') return true;
  if (parent !== unwrap(parent)) return isDiscarded(parent);
  switch (parent.type) {
    case 'UnaryExpression':
      return parent.operator === 'void' && isDiscarded(parent);
    case 'LogicalExpression':
      return parent.right === node && isDiscarded(parent);
    case 'ConditionalExpression':
      return parent.test !== node && isDiscarded(parent);
    case 'SequenceExpression':
      return parent.expressions.at(-1) !== node || isDiscarded(parent);
    default:
      return false;
  }
}

/** `expect(x)` written as its own statement, possibly behind `await` or `void`. */
function isStatement(node) {
  let current = node;
  while (current.parent.type === 'AwaitExpression' || current.parent.type === 'UnaryExpression') current = current.parent;
  return isDiscarded(current);
}

/** `expect(assertSelected(x))`: the helper inside does the checking. */
function wrapsAssertionHelper(node) {
  let subject = unwrap(node.arguments[0]);
  if (subject?.type === 'AwaitExpression') subject = unwrap(subject.argument);
  if (subject?.type !== 'CallExpression') return false;
  const callee = unwrap(subject.callee);
  const name = callee.type === 'Identifier' ? callee.name : propertyName(callee);
  return /^(assert|expect|verify)/i.test(name ?? '');
}

function inAsyncFunction(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (isFunction(current)) return current.async;
    if (current.type === 'StaticBlock' || current.type === 'PropertyDefinition') return false;
  }
  return false;
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow assertions that are never carried out',
      url: docsUrl('no-unfinished-assertion'),
      recommended: true,
    },
    hasSuggestions: true,
    schema: [],
    messages: {
      noMatcher: 'This expect() has no matcher, so it checks nothing. Add one, such as .toBe(expected).',
      notCalled: 'The matcher is never called, so nothing is checked. Call it with parentheses, such as .toBeTruthy().',
      notAwaited: 'This async assertion is not awaited, so the test can finish before it checks anything. Put await or return in front of it.',
      addAwait: 'Add await.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    function reportNotAwaited(node) {
      const suggest = [];
      if (inAsyncFunction(node)) {
        const { parent } = node;
        const isVoid = parent.type === 'UnaryExpression' && parent.operator === 'void';
        suggest.push({
          messageId: 'addAwait',
          fix: (fixer) =>
            isVoid
              ? fixer.replaceText(parent, `await ${sourceCode.getText(node)}`)
              : fixer.insertTextBefore(node, 'await '),
        });
      }
      context.report({ node, messageId: 'notAwaited', suggest });
    }

    return {
      CallExpression(node) {
        const expectation = parseExpect(sourceCode, node);
        if (!expectation) return;
        const { entry, modifiers, matcher, called, end } = expectation;
        const outer = outerChain(end);

        if (matcher === null && modifiers.length === 0) {
          if (node.arguments.length > 0 && outer.node === end && isStatement(end) &&
            isKnownExpect(sourceCode, node) && !wrapsAssertionHelper(node)) {
            context.report({ node: end, messageId: 'noMatcher' });
          }
          return;
        }

        if (!outer.called && !called) {
          const last = unwrap(outer.node);
          const lastName = last.type === 'MemberExpression' ? propertyName(last) : null;
          const uncalledMatcher = outer.node === end && /^to[A-Z]/.test(matcher ?? '');
          if ((uncalledMatcher || UNFINISHED_ENDINGS.has(lastName)) && isStatement(outer.node)) {
            context.report({ node: outer.node, messageId: 'notCalled' });
          }
          return;
        }

        const isAsync = entry === 'poll' || modifiers.includes('resolves') || modifiers.includes('rejects');
        // `outer` covers Chai style chains such as `.resolves.to.equal(1)`.
        const full = called ? end : outer.node;
        if (isAsync && isDiscarded(full)) reportNotAwaited(full);
      },
    };
  },
};
