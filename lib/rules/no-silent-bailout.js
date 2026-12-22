import { calleeChain, containsAssertion, docsUrl, isGlobalOrImported, parseTest, propertyName, unwrap, walk } from '../ast.js';

// Tests that either do not run or are expected to fail.
const IGNORED_MODIFIERS = new Set(['skip', 'todo', 'fixme', 'fail', 'fails', 'failing']);
const IGNORED_NAMES = new Set(['xit', 'xtest', 'xspecify']);
// Helpers such as `expectError()` or `verifyOutput()` probably assert.
const ASSERTING_NAME = /^(?:expect|assert|verify)/i;

/** `return;`, `return undefined;` or `return void 0;`. */
function isBareReturn(node) {
  if (node?.type !== 'ReturnStatement') return false;
  const value = unwrap(node.argument);
  if (!value) return true;
  if (value.type === 'Identifier') return value.name === 'undefined';
  return value.type === 'UnaryExpression' && value.operator === 'void' && value.argument.type === 'Literal';
}

function isConsoleStatement(sourceCode, statement) {
  if (statement.type !== 'ExpressionStatement') return false;
  const call = unwrap(statement.expression);
  if (call.type !== 'CallExpression') return false;
  const chain = calleeChain(call.callee);
  return chain?.root.name === 'console' && isGlobalOrImported(sourceCode, chain.root);
}

/** The return of `if (x) return;`, also inside braces with only console calls before it. */
function bailoutReturn(sourceCode, branch) {
  if (branch.type !== 'BlockStatement') return isBareReturn(branch) ? branch : null;
  const last = branch.body.at(-1);
  if (!isBareReturn(last)) return null;
  return branch.body.slice(0, -1).every((s) => isConsoleStatement(sourceCode, s)) ? last : null;
}

/** True when the code may already have checked something, or would make an early return fail. */
function mayHaveChecked(sourceCode, node) {
  if (containsAssertion(sourceCode, node)) return true;
  let found = false;
  walk(sourceCode, node, (current) => {
    if (current.type === 'MemberExpression') {
      const name = propertyName(current);
      // `value.should.equal(1)`
      if (name === 'should') found = true;
    } else if (current.type === 'CallExpression') {
      const chain = calleeChain(current.callee);
      if (chain) {
        const last = chain.names.at(-1) ?? chain.root.name;
        // Covers `t.plan(2)`, `expect.assertions(1)` and `expect.hasAssertions()`.
        if (last === 'plan' || ASSERTING_NAME.test(last) || ASSERTING_NAME.test(chain.root.name)) found = true;
      }
    }
    return !found;
  });
  return found;
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow early returns that let a test pass without checking anything',
      url: docsUrl('no-silent-bailout'),
      recommended: true,
    },
    schema: [],
    messages: {
      bailout: 'This return makes the test pass without checking anything. Assert the precondition, or skip visibly with test.skipIf or ctx.skip().',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      CallExpression(node) {
        const test = parseTest(sourceCode, node);
        const body = test?.callback?.body;
        if (body?.type !== 'BlockStatement') return;
        if (IGNORED_NAMES.has(test.name) || test.modifiers.some((name) => IGNORED_MODIFIERS.has(name))) return;

        const statements = body.body;
        for (let i = 0; i < statements.length; i += 1) {
          const statement = statements[i];
          if (statement.type === 'IfStatement' && !statement.alternate) {
            const bailout = bailoutReturn(sourceCode, statement.consequent);
            if (
              bailout &&
              !mayHaveChecked(sourceCode, statement) &&
              statements.slice(i + 1).some((later) => containsAssertion(sourceCode, later))
            ) {
              context.report({ node: bailout, messageId: 'bailout' });
            }
          }
          // Once something was checked, later returns are not silent.
          if (mayHaveChecked(sourceCode, statement)) return;
        }
      },
    };
  },
};
