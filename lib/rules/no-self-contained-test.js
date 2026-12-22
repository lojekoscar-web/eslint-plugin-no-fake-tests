import { calleeChain, containsAssertion, docsUrl, enclosingTest, findVariable, isFunction, parseTest, unwrap, walk } from '../ast.js';

const FRAMEWORKS = /^(vitest|@jest\/globals|node:test|bun:test|mocha|chai|expect|sinon|node:assert|assert|node:assert\/strict|assert\/strict)$/;
const FRAMEWORK_GLOBALS = new Set(['describe', 'suite', 'context', 'test', 'it', 'specify', 'expect', 'assert', 'vi', 'jest', 'mock', 'sinon',
  'beforeEach', 'beforeAll', 'afterEach', 'afterAll', 'before', 'after']);
// Plain language built-ins. Anything else that is global, such as fetch or document, may be project code or a fixture.
const BUILT_INS = new Set(['Array', 'ArrayBuffer', 'BigInt', 'Boolean', 'Date', 'Error', 'Infinity', 'JSON', 'Map', 'Math', 'NaN', 'Number',
  'Object', 'Promise', 'RangeError', 'RegExp', 'Set', 'String', 'Symbol', 'SyntaxError', 'TypeError', 'URL', 'URLSearchParams', 'Uint8Array',
  'WeakMap', 'WeakSet', 'clearInterval', 'clearTimeout', 'console', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'performance',
  'queueMicrotask', 'setImmediate', 'setInterval', 'setTimeout', 'structuredClone', 'undefined']);
const INACTIVE = new Set(['skip', 'todo', 'fixme', 'fails', 'failing', 'fail', 'skipIf', 'runIf', 'if']);
// Methods that load or replace a module, so real code can be involved without an import in sight.
const MODULE_METHODS = new Set(['importActual', 'importMock', 'requireActual', 'requireMock', 'spyOn', 'stubGlobal', 'mocked', 'hoisted', 'isolateModules', 'module', 'method', 'getter', 'setter', 'stub', 'replace']);
const MOCK_OWNERS = new Set(['vi', 'vitest', 'jest', 'mock', 'sinon', 't']);

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow tests that never use any code from the project',
      url: docsUrl('no-self-contained-test'),
      recommended: true,
    },
    schema: [],
    messages: {
      selfContained: 'This test only checks values and mocks it creates itself, so it passes even if the project is broken. Import the real code and assert on what it returns.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const program = sourceCode.ast;

    // `import './polyfill'` changes globals, so any built-in may be the subject.
    const hasSideEffectImport = program.body.some(
      (node) =>
        (node.type === 'ImportDeclaration' && node.specifiers.length === 0) ||
        (node.type === 'ExpressionStatement' && node.expression.type === 'CallExpression' && node.expression.callee.name === 'require'),
    );
    if (hasSideEffectImport) return {};

    let currentTest = null;
    let checkedFunctions = new Set();

    /** True when running the node may reach code outside this file. Unknown means true. */
    function reachesOutside(node, seen) {
      let outside = false;
      walk(sourceCode, node, (current) => {
        if (outside) return false;
        switch (current.type) {
          case 'ImportExpression':
          case 'ThisExpression':
          case 'MetaProperty':
          case 'JSXOpeningElement':
          case 'JSXOpeningFragment':
            outside = true;
            break;
          case 'TSTypeQuery':
          case 'TSImportType':
            outside = true;
            break;
          case 'TSTypeReference':
            // `const user: User = {...}` checks the project's types at compile time.
            outside = isProjectType(current.typeName);
            break;
          case 'CallExpression': {
            const callee = unwrap(current.callee);
            if (callee.type === 'MemberExpression' && MODULE_METHODS.has(callee.property.name)) {
              const object = unwrap(callee.object);
              const owner = object.type === 'MemberExpression' ? object.property.name : object.name;
              outside = MOCK_OWNERS.has(owner);
            }
            break;
          }
          case 'Identifier':
            if (isReference(current)) outside = leadsOutside(current, seen);
            break;
          default:
        }
        return !outside;
      });
      return outside;
    }

    function leadsOutside(identifier, seen) {
      const { name } = identifier;
      const variable = findVariable(sourceCode, identifier);
      if (!variable || variable.defs.length === 0) return !(BUILT_INS.has(name) || FRAMEWORK_GLOBALS.has(name));
      if (seen.has(variable)) return false;
      seen.add(variable);
      // A parameter of a function around the test, such as a shared suite or describe.each.
      if (variable.defs.some((def) => def.type === 'Parameter' && contains(def.node, currentTest))) return true;
      for (const def of variable.defs) {
        if (def.type === 'ImportBinding') {
          if (!FRAMEWORKS.test(def.parent.source.value)) return true;
          // `import * as mocha` is used by code that wraps or tests the framework itself.
          if (def.parent.source.value === 'mocha' && def.node.type !== 'ImportSpecifier') return true;
          return false;
        } else if (def.type === 'Variable') {
          if (def.node.init && reachesOutside(def.node.init, seen)) return true;
        } else if (def.type === 'FunctionName' || def.type === 'ClassName') {
          if (reachesOutside(def.node, seen)) return true;
        }
        // Parameters get their values from callers in this file, which are walked separately.
      }
      // Values assigned elsewhere, for example in a beforeEach.
      return variable.references.some((reference) => {
        if (reference.writeExpr && reachesOutside(reference.writeExpr, seen)) return true;
        // `logs` can be filled by project code that a hook or helper runs.
        const user = outerFunction(reference.identifier);
        // A check on a helper that real tests also use is a check of the test tools, which is fine.
        const otherTest = enclosingTest(sourceCode, reference.identifier)?.callback;
        if (otherTest && otherTest !== currentTest) return !isMock(variable) && usesProject(otherTest);
        if (!user || checkedFunctions.has(user) || contains(user, currentTest) || user === currentTest) return false;
        checkedFunctions.add(user);
        return reachesOutside(user, seen);
      });
    }

    const projectTests = new Map();

    /** True when another test in the file reaches project code directly or through what it uses. */
    function usesProject(callback) {
      if (!projectTests.has(callback)) {
        projectTests.set(callback, false);
        const saved = [currentTest, checkedFunctions];
        currentTest = callback;
        checkedFunctions = new Set();
        projectTests.set(callback, reachesOutside(callback.body, new Set()));
        [currentTest, checkedFunctions] = saved;
      }
      return projectTests.get(callback);
    }

    /** Mocks are shared between real and fake tests, so sharing one says nothing about a test. */
    function isMock(variable) {
      return variable.defs.some((def) => {
        let mock = false;
        if (def.type === 'Variable') {
          walk(sourceCode, def.node.init, (current) => {
            if (current.type === 'MemberExpression' && current.property.name === 'fn') mock = true;
            return !mock;
          });
        }
        return mock || /^(mock|fake|stub)/i.test(variable.name);
      });
    }

    /** The hook or helper a node sits in, ignoring describe callbacks. Null inside other tests. */
    function outerFunction(node) {
      let result = null;
      for (let current = node.parent; current; current = current.parent) {
        if (!isFunction(current)) continue;
        if (parseTest(sourceCode, current.parent)?.callback === current) return null;
        if (isSuiteCallback(current)) break;
        result = current;
      }
      return result;
    }

    function isProjectType(typeName) {
      let root = typeName;
      while (root.type === 'TSQualifiedName') root = root.left;
      if (root.type !== 'Identifier') return true;
      const variable = findVariable(sourceCode, root);
      return Boolean(variable?.defs.some((def) => def.type === 'ImportBinding' && !FRAMEWORKS.test(def.parent.source.value)));
    }

    return {
      CallExpression(node) {
        const test = parseTest(sourceCode, node);
        if (!test?.callback || test.modifiers.some((name) => INACTIVE.has(name)) || test.name.startsWith('x') || hasSkipOption(node)) return;
        // Fixtures and table rows arrive as parameters.
        const { params, body } = test.callback;
        if (params.length > 0 && !(params.length === 1 && params[0].type === 'Identifier' && /^(done|t|_\w*)$/.test(params[0].name))) return;
        if (!containsAssertion(sourceCode, body)) return;
        if (onlyLiteralAssertions(body)) return;
        currentTest = test.callback;
        checkedFunctions = new Set();
        if (reachesOutside(body, new Set())) return;
        context.report({ node: node.callee, messageId: 'selfContained' });
      },
    };

    /** `expect(true).toBe(true)` alone belongs to no-tautological-assertion. */
    function onlyLiteralAssertions(body) {
      let hasReference = false;
      walk(sourceCode, body, (current) => {
        if (current.type === 'Identifier' && isReference(current) && !FRAMEWORK_GLOBALS.has(current.name) && current.name !== 'undefined') hasReference = true;
        return !hasReference;
      });
      return !hasReference;
    }
  },
};

function contains(outer, inner) {
  for (let current = inner?.parent; current; current = current.parent) if (current === outer) return true;
  return false;
}

/** `test('x', { skip: true }, fn)` */
function hasSkipOption(node) {
  return node.arguments.some((argument) => {
    const value = unwrap(argument);
    return value.type === 'ObjectExpression' &&
      value.properties.some((property) => ['skip', 'todo', 'fails'].includes(property.key?.name));
  });
}

function isSuiteCallback(fn) {
  const call = fn.parent;
  if (call?.type !== 'CallExpression' || !call.arguments.includes(fn)) return false;
  const chain = calleeChain(call.callee);
  return Boolean(chain) && /^(f|x)?(describe|suite|context)$/.test(chain.root.name === 'test' ? chain.names[0] : chain.root.name);
}

/** False for names that are not variable reads: `a.name`, `{ name: 1 }`, labels and types. */
function isReference(node) {
  const { parent } = node;
  switch (parent.type) {
    case 'MemberExpression':
      return parent.object === node || parent.computed;
    case 'Property':
    case 'PropertyDefinition':
    case 'MethodDefinition':
      return parent.value === node || parent.computed;
    case 'LabeledStatement':
    case 'BreakStatement':
    case 'ContinueStatement':
      return false;
    default:
      if (isFunction(parent) || parent.type === 'ClassDeclaration') return parent.id !== node;
      return !isInType(node);
  }
}

function isInType(node) {
  for (let current = node.parent; current?.type.startsWith('TS') || current?.type === 'Identifier'; current = current.parent) {
    if (current.type === 'TSTypeAnnotation' || current.type === 'TSTypeReference' || current.type === 'TSQualifiedName' ||
      current.type === 'TSPropertySignature' || current.type === 'TSInterfaceDeclaration' || current.type === 'TSTypeAliasDeclaration' ||
      current.type === 'TSTypeParameter') return true;
  }
  return false;
}
