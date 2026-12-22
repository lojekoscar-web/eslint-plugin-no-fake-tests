import {
  containsAssertion, docsUrl, enclosingTest, isFunction, isSamePureExpression, parseAssert, parseExpect, unwrap, walk,
} from '../ast.js';

const EQUALITY_MATCHERS = new Set(['toBe', 'toEqual', 'toStrictEqual']);
const ASSERT_EQUALITY = new Set(['equal', 'strictEqual', 'deepEqual', 'deepStrictEqual']);

/** The known truthiness of an expression, or null when it depends on the code under test. */
function constantTruth(node) {
  const value = unwrap(node);
  if (!value) return null;
  switch (value.type) {
    case 'Literal':
      return value.regex || value.bigint ? null : Boolean(value.value);
    case 'UnaryExpression': {
      if (value.operator !== '!') return null;
      const inner = constantTruth(value.argument);
      return inner === null ? null : !inner;
    }
    case 'LogicalExpression': {
      const left = constantTruth(value.left);
      const right = constantTruth(value.right);
      if (value.operator === '||') return left === true || right === true ? true : left === false ? right : null;
      if (value.operator === '&&') return left === false || right === false ? false : left === true ? right : null;
      return null;
    }
    default:
      return null;
  }
}

function isLiteral(node) {
  const value = unwrap(node);
  return (
    value?.type === 'Literal' ||
    (value?.type === 'Identifier' && value.name === 'undefined') ||
    (value?.type === 'UnaryExpression' && value.argument.type === 'Literal')
  );
}

/**
 * `expect(true).toBe(true)` is only a fake check when the test relies on it. In a callback, or next
 * to real assertions, it marks that a line was reached, and a plan or a timeout does the checking.
 */
function isOnlyCheck(sourceCode, node) {
  const test = enclosingTest(sourceCode, node);
  if (!test) return false;
  for (let current = node.parent; current !== test.callback; current = current.parent) {
    if (isFunction(current)) return false;
    if (current.type === 'TryStatement' && current.handler && canThrowOrAssert(sourceCode, current.handler)) return false;
  }
  let otherCheck = false;
  walk(sourceCode, test.callback.body, (current) => {
    if (otherCheck) return false;
    if (current.type !== 'CallExpression') return true;
    if (isMarker(sourceCode, current)) return false;
    const callee = unwrap(current.callee);
    const name = callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' ? callee.property.name : '';
    if (containsOwnAssertion(sourceCode, current) || /^(assert|expect|verify|check|plan|should)/i.test(name ?? '')) {
      // The chain of a marker ends in its matcher call, so look at the expect() inside it.
      otherCheck = !isMarkerChain(sourceCode, current);
    }
    return !otherCheck;
  });
  return !otherCheck;
}

function canThrowOrAssert(sourceCode, node) {
  let found = containsAssertion(sourceCode, node);
  walk(sourceCode, node, (current) => {
    if (current.type === 'ThrowStatement') found = true;
    return !found;
  });
  return found;
}

function containsOwnAssertion(sourceCode, node) {
  return parseExpect(sourceCode, node) !== null || parseAssert(sourceCode, node) !== null;
}

/** An assertion made only of literals: `expect(true).toBe(true)`, `assert.ok('called')`. */
function isMarker(sourceCode, node) {
  const expectation = parseExpect(sourceCode, node);
  if (expectation) return Boolean(expectation.subject) && isLiteral(expectation.subject) && expectation.args.every(isLiteral);
  const assertion = parseAssert(sourceCode, node);
  return Boolean(assertion) && assertion.args.length > 0 && isLiteral(assertion.args[0]) &&
    (assertion.method === null || assertion.method === 'ok' || isLiteral(assertion.args[1]));
}

/** `expect(true).toBe(true)` seen from its outer matcher call. */
function isMarkerChain(sourceCode, node) {
  let current = unwrap(node.callee);
  while (current?.type === 'MemberExpression') current = unwrap(current.object);
  return current?.type === 'CallExpression' && isMarker(sourceCode, current);
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow assertions that pass whatever the code under test does',
      url: docsUrl('no-tautological-assertion'),
      recommended: true,
    },
    schema: [],
    messages: {
      same: 'This compares a value with itself, so it always passes. Compare the result with a separately written expected value.',
      constant: 'This assertion always passes, whatever the code does. Assert on a value produced by the code under test.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    function reportMarker(node, call) {
      if (isOnlyCheck(sourceCode, call)) context.report({ node, messageId: 'constant' });
    }

    return {
      CallExpression(node) {
        const expectation = parseExpect(sourceCode, node);
        if (expectation?.called) {
          const { subject, matcher, args, modifiers, end } = expectation;
          if (!subject || modifiers.length > 0) return;
          // `expect('HS256' as Algorithm)` checks a type at compile time.
          if (isLiteral(subject) && subject !== unwrap(subject)) return;
          if (EQUALITY_MATCHERS.has(matcher) && args.length === 1) {
            if (isLiteral(subject) && isLiteral(args[0])) {
              if (isSamePureExpression(sourceCode, subject, args[0])) reportMarker(end, node);
            } else if (isSamePureExpression(sourceCode, subject, args[0])) {
              context.report({ node: end, messageId: 'same' });
            } else if (constantTruth(subject) === true && unwrap(args[0]).value === true) {
              context.report({ node: end, messageId: 'constant' });
            }
          } else if (matcher === 'toBeTruthy' && constantTruth(subject) === true) {
            if (isLiteral(subject)) reportMarker(end, node);
            else context.report({ node: end, messageId: 'constant' });
          } else if (matcher === 'toBeFalsy' && constantTruth(subject) === false) {
            if (isLiteral(subject)) reportMarker(end, node);
            else context.report({ node: end, messageId: 'constant' });
          }
          return;
        }

        const assertion = parseAssert(sourceCode, node);
        if (!assertion) return;
        const { method, args } = assertion;
        if ((method === null || method === 'ok') && args.length > 0 && constantTruth(args[0]) === true) {
          if (isLiteral(args[0])) reportMarker(node, node);
          else context.report({ node, messageId: 'constant' });
        } else if (ASSERT_EQUALITY.has(method) && args.length >= 2 && isSamePureExpression(sourceCode, args[0], args[1])) {
          if (isLiteral(args[0])) reportMarker(node, node);
          else context.report({ node, messageId: 'same' });
        }
      },
    };
  },
};
