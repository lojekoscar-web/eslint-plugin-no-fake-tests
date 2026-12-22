import { calleeChain, docsUrl, findVariable, isFunction, isGlobalOrImported, parseTest, unwrap, walk } from '../ast.js';

// Modifiers under which an empty body does not show up as a pass.
const NOT_A_PASS = new Set(['skip', 'todo', 'fixme', 'todoIf', 'fail', 'fails', 'failing']);
const SKIPPED_NAMES = new Set(['xit', 'xtest', 'xspecify', 'xdescribe']);
// A test that declares one of these and never calls it times out, so it can fail.
const DONE_NAMES = new Set(['done', 'cb', 'callback']);
const CONSTANT_GLOBALS = new Set(['undefined', 'NaN', 'Infinity']);
const UNARY = new Set(['-', '+', '!', 'typeof', 'void', '~']);

/** True for an options object such as `{ skip: true }` or `{ todo: 'later' }`. */
function hasSkipOption(call) {
  return call.arguments.some(
    (arg) =>
      arg.type === 'ObjectExpression' &&
      arg.properties.some(
        (property) =>
          property.type === 'Property' &&
          ['skip', 'todo'].includes(property.key.name ?? property.key.value) &&
          !(property.value.type === 'Literal' && !property.value.value),
      ),
  );
}

/** True when the test, or a suite around it, is switched off. */
function isSwitchedOff(node) {
  for (let current = node; current; current = current.parent) {
    if (current.type !== 'CallExpression') continue;
    const chain = calleeChain(current.callee);
    if (!chain) continue;
    if (SKIPPED_NAMES.has(chain.root.name) || hasSkipOption(current)) return true;
    if (chain.names.some((name) => name === 'skip' || name === 'fixme' || name === 'todo')) return true;
  }
  return false;
}

/** True when evaluating the expression cannot throw or run any code. */
function isInert(sourceCode, node) {
  if (!node) return true;
  if (isFunction(node)) return true;
  switch (node.type) {
    case 'Literal':
      return true;
    case 'Identifier':
      return CONSTANT_GLOBALS.has(node.name) || (findVariable(sourceCode, node)?.defs.length ?? 0) > 0;
    case 'TemplateLiteral':
      return node.expressions.every((part) => isInert(sourceCode, part));
    case 'UnaryExpression':
      return UNARY.has(node.operator) && isInert(sourceCode, node.argument);
    case 'ArrayExpression':
      return node.elements.every((element) => isInert(sourceCode, element));
    case 'ObjectExpression':
      return node.properties.every(
        (property) =>
          property.type === 'Property' &&
          (!property.computed || isInert(sourceCode, property.key)) &&
          isInert(sourceCode, property.value),
      );
    default:
      return false;
  }
}

function isConsoleCall(sourceCode, node) {
  const call = unwrap(node);
  if (call?.type !== 'CallExpression') return false;
  const chain = calleeChain(call.callee);
  return (
    chain?.root.name === 'console' &&
    chain.names.length === 1 &&
    isGlobalOrImported(sourceCode, chain.root) &&
    call.arguments.every((arg) => isInert(sourceCode, arg))
  );
}

function doesNothing(sourceCode, statement) {
  switch (statement.type) {
    case 'EmptyStatement':
    case 'FunctionDeclaration':
      return true;
    case 'ExpressionStatement':
      return isConsoleCall(sourceCode, statement.expression) || isInert(sourceCode, statement.expression);
    case 'ReturnStatement':
      return isInert(sourceCode, statement.argument);
    case 'VariableDeclaration':
      return (
        ['const', 'let', 'var'].includes(statement.kind) &&
        statement.declarations.every((d) => d.id.type === 'Identifier' && isInert(sourceCode, d.init))
      );
    default:
      return false;
  }
}

/** True when the body holds type-level checks, which can fail at type check time. */
function checksTypes(sourceCode, body) {
  let found = sourceCode.getCommentsInside(body).some((comment) => comment.value.includes('@ts-expect-error'));
  walk(sourceCode, body, (current) => {
    if (current.type.startsWith('TS')) found = true;
    return !found;
  });
  return found;
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow tests whose body does nothing that could fail',
      url: docsUrl('no-empty-test'),
      recommended: true,
    },
    schema: [],
    messages: {
      empty: 'This test does nothing that could fail, so it always passes. Call the code under test and assert on the result, or use test.todo if it is not written yet.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      CallExpression(node) {
        const test = parseTest(sourceCode, node);
        const callback = test?.callback;
        if (!callback || node.arguments.length < 2 || isFunction(node.arguments[0])) return;
        if (test.modifiers.some((name) => NOT_A_PASS.has(name)) || isSwitchedOff(node)) return;
        if (callback.generator) return;
        const params = callback.params;
        if (params.some((p) => p.type === 'AssignmentPattern' || DONE_NAMES.has(p.name))) return;

        const { body } = callback;
        if (checksTypes(sourceCode, body)) return;
        const empty =
          body.type === 'BlockStatement'
            ? body.body.every((statement) => doesNothing(sourceCode, statement))
            : isConsoleCall(sourceCode, body) || isInert(sourceCode, body);
        if (empty) context.report({ node: node.callee, messageId: 'empty' });
      },
    };
  },
};
