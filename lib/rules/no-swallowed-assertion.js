import { containsAssertion,
  calleeChain, docsUrl, enclosingTest, findVariable, isAssertion, isFunction, parseAssert, parseExpect,
  propertyName, unwrap, walk,
} from '../ast.js';

const LOOPS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement']);
// Calls that fail or skip the test, or are probably assertion helpers.
const FAILING_NAME = /^(fail|done|reject|unreachable|skip)$|^(assert|expect|verify)/;
const LOGGER_NAME = /^(console|log|logging|debug)$|^log[A-Z_]|[Ll]ogger$|Log$|_log$/;
const COLLECTING_METHODS = new Set(['push', 'unshift', 'add', 'set', 'append']);

const contains = (outer, inner) => inner.range[0] >= outer.range[0] && inner.range[1] <= outer.range[1];

/** Names along a callee, including `this`: `this.logger.error` gives ['this', 'logger', 'error']. */
function calleeNames(callee) {
  const names = [];
  let current = unwrap(callee);
  while (current?.type === 'MemberExpression') {
    names.unshift(propertyName(current) ?? '');
    current = unwrap(current.object);
    if (current?.type === 'CallExpression') current = unwrap(current.callee);
  }
  if (current?.type === 'Identifier') names.unshift(current.name);
  if (current?.type === 'ThisExpression') names.unshift('this');
  return names;
}

function isLogCall(node) {
  if (node.type !== 'CallExpression') return false;
  const names = calleeNames(node.callee);
  if (names[0] === 'process' && (names[1] === 'stdout' || names[1] === 'stderr')) return true;
  return names.some((name) => LOGGER_NAME.test(name));
}

/** `expect.fail()` and `expect.unreachable()`, which parseExpect does not cover. */
function isExpectFail(node) {
  if (node.type !== 'CallExpression') return false;
  const chain = calleeChain(node.callee);
  return chain?.root.name === 'expect' && chain.names.length === 1 && /^(fail|unreachable)$/.test(chain.names[0]);
}

/** An assertion that throws when it fails, so a surrounding catch receives it. */
function isThrowingAssertion(sourceCode, node) {
  const expectation = parseExpect(sourceCode, node);
  // `expect.soft` records the failure without throwing.
  if (expectation) return expectation.matcher !== null && expectation.entry !== 'soft';
  return parseAssert(sourceCode, node) !== null || isExpectFail(node);
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow catching and dropping the failure of an assertion',
      url: docsUrl('no-swallowed-assertion'),
      recommended: true,
    },
    schema: [],
    messages: {
      tryCatch: 'This catch drops the failure of an assertion in the try block, so the test still passes. Remove the try/catch, or rethrow the error.',
      promiseCatch: 'This .catch() drops the failure of an assertion, so the test still passes. Remove the .catch() and await or return the promise.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    /** True when the catch clause or handler function can still make the test fail. */
    function canFail(owner) {
      const isCaughtError = (node) =>
        node.type === 'Identifier' &&
        findVariable(sourceCode, node)?.defs.some((def) => def.node === owner && def.type !== 'FunctionName');
      const usesError = (node) => {
        let used = false;
        walk(sourceCode, node, (current) => {
          if (isCaughtError(current)) used = true;
          return !used;
        });
        return used;
      };

      let result = false;
      walk(sourceCode, owner.body, (node) => {
        if (result || isLogCall(node)) return false;
        if (node.type === 'ThrowStatement' || isAssertion(sourceCode, node)) {
          result = true;
        } else if (node.type === 'CallExpression' || node.type === 'NewExpression') {
          const names = calleeNames(node.callee);
          if (
            FAILING_NAME.test(names.at(-1) ?? '') ||
            names[0] === 'expect' ||
            (names[0] === 'process' && names[1] === 'exit') ||
            node.arguments.some(usesError)
          ) result = true;
        } else if (node.type === 'AssignmentExpression') {
          const names = calleeNames(node.left);
          if (names[0] === 'process' && names[1] === 'exitCode') result = true;
        }
        return !result;
      });
      return result;
    }

    /** Variables changed inside `node`. `null` stands for something we cannot follow. */
    function changedVariables(node, flagsOnly) {
      const variables = new Set();
      const add = (target) => {
        const value = unwrap(target);
        if (!value) return;
        if (value.type === 'Identifier') variables.add(findVariable(sourceCode, value));
        else if (value.type === 'MemberExpression') add(value.object);
        else if (value.type === 'ThisExpression') variables.add(null);
        else if (value.type === 'ArrayPattern') value.elements.forEach(add);
        else if (value.type === 'ObjectPattern') value.properties.forEach((p) => add(p.value ?? p.argument));
        else if (value.type === 'AssignmentPattern') add(value.left);
        else if (value.type === 'RestElement') add(value.argument);
      };
      walk(sourceCode, node, (current) => {
        if (current.type === 'UpdateExpression') add(current.argument);
        else if (current.type === 'AssignmentExpression') {
          // In a try block only flags and counters count, such as `passed = true`.
          if (!flagsOnly || unwrap(current.right).type === 'Literal') add(current.left);
        } else if (!flagsOnly && current.type === 'CallExpression') {
          const callee = unwrap(current.callee);
          if (callee.type === 'MemberExpression' && COLLECTING_METHODS.has(propertyName(callee))) add(callee.object);
        }
      });
      return variables;
    }

    function isLogged(node) {
      for (let current = node.parent; current; current = current.parent) {
        if (isLogCall(current)) return true;
      }
      return false;
    }

    /** True when something changed by the handler is looked at later, or outside the test. */
    function readLater(variables, handler, after, test) {
      return [...variables].some(
        (variable) =>
          !variable ||
          variable.references.some(
            ({ identifier }) =>
              !contains(handler, identifier) &&
              isReadReference(identifier) &&
              (identifier.range[0] >= after.range[1] || !contains(test.callback, identifier)) &&
              !isLogged(identifier),
          ),
      );
    }

    /** True unless the identifier is only being written to, as in `x = 1`. */
    function isReadReference(identifier) {
      const { parent } = identifier;
      if (parent.type === 'AssignmentExpression' && parent.left === identifier) return false;
      return !(parent.type === 'VariableDeclarator' && parent.id === identifier);
    }

    /** True when the node holds an assertion whose failure would reach a surrounding catch. */
    function assertsDirectly(root) {
      let found = false;
      const visit = (node) => {
        if (found || (node !== root && (isFunction(node) || node.type === 'ClassBody'))) return false;
        if (node.type === 'TryStatement' && node.handler && !canFail(node.handler)) {
          // The inner catch takes the failures of the inner block.
          walk(sourceCode, node.handler, visit);
          walk(sourceCode, node.finalizer, visit);
          return false;
        }
        if (isThrowingAssertion(sourceCode, node)) found = true;
        return !found;
      };
      walk(sourceCode, root, visit);
      return found;
    }

    function inLoop(node, test) {
      for (let current = node.parent; current && current !== test.callback; current = current.parent) {
        if (LOOPS.has(current.type)) return true;
      }
      return false;
    }

    /** `catch { return false }` in a helper or predicate reports the failure to its caller. */
    function returnsStatus(handler, test) {
      let fn = handler.parent;
      while (fn && !isFunction(fn)) fn = fn.parent;
      if (fn === test.callback) return false;
      return returnsValue(handler);
    }

    function returnsValue(node) {
      let found = false;
      walk(sourceCode, node, (current) => {
        if (found || isFunction(current)) return false;
        if (current.type === 'ReturnStatement' && current.argument && !isLogCall(unwrap(current.argument))) found = true;
        return !found;
      });
      return found;
    }

    /** `expect(p).resolves.toBe(1)` and similar. */
    function isAsyncExpect(node) {
      let current = node;
      while (current?.type === 'CallExpression' || current?.type === 'MemberExpression') {
        if (current.type === 'MemberExpression') {
          current = unwrap(current.object);
          continue;
        }
        const expectation = parseExpect(sourceCode, current);
        if (expectation) {
          return (
            expectation.end === node &&
            expectation.entry !== 'soft' &&
            expectation.modifiers.some((name) => name !== 'not')
          );
        }
        current = unwrap(current.callee);
      }
      return false;
    }

    /** True when the promise chain can reject because of a failed assertion. */
    function chainAsserts(node) {
      let current = unwrap(node);
      while (current?.type === 'CallExpression') {
        if (isAsyncExpect(current)) return true;
        const callee = unwrap(current.callee);
        if (callee.type !== 'MemberExpression') return false;
        const method = propertyName(callee);
        const handlers = current.arguments.map(unwrap);
        if (method === 'then') {
          if (handlers.some((fn) => isFunction(fn) && assertsDirectly(fn))) return true;
          if (handlers.length > 1) return false;
        } else if (method === 'catch') {
          // An earlier catch already took the failure, unless it passes it on.
          if (!isFunction(handlers[0]) || !canFail(handlers[0])) return false;
        } else if (method !== 'finally') {
          return false;
        }
        current = unwrap(callee.object);
      }
      return false;
    }

    /** True when the value produced by the chain goes somewhere. */
    function resultIsUsed(node) {
      let current = node;
      while (current.parent.type === 'AwaitExpression' || current.parent !== unwrap(current.parent)) {
        current = current.parent;
      }
      const { parent } = current;
      if (parent.type === 'ExpressionStatement' || parent.type === 'ReturnStatement') return false;
      return !(isFunction(parent) && parent.body === current);
    }

    return {
      TryStatement(node) {
        const { handler, finalizer } = node;
        if (!handler) return;
        // Assertions in `finally` still check the outcome.
        if (finalizer && containsAssertion(sourceCode, finalizer)) return;
        const test = enclosingTest(sourceCode, node);
        if (!test || inLoop(node, test)) return;
        if (!assertsDirectly(node.block) || canFail(handler) || returnsStatus(handler, test)) return;
        if (readLater(changedVariables(handler, false), handler, handler, test)) return;
        if (readLater(changedVariables(node.block, true), node.block, node.block, test)) return;
        context.report({ node: handler, messageId: 'tryCatch' });
      },
      CallExpression(node) {
        const callee = unwrap(node.callee);
        if (callee.type !== 'MemberExpression' || propertyName(callee) !== 'catch' || node.arguments.length !== 1) return;
        const handler = unwrap(node.arguments[0]);
        if (!isFunction(handler)) return;
        const test = enclosingTest(sourceCode, node);
        if (!test || !chainAsserts(callee.object) || canFail(handler)) return;
        const returns =
          handler.body.type === 'BlockStatement' ? returnsValue(handler.body) : !isLogCall(unwrap(handler.body));
        if (returns && resultIsUsed(node)) return;
        if (readLater(changedVariables(handler, false), handler, handler, test)) return;
        context.report({ node: callee.property, messageId: 'promiseCatch' });
      },
    };
  },
};
