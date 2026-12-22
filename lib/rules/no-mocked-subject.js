import { posix } from 'node:path';
import {
  calleeChain, docsUrl, enclosingTest, findVariable, isFunction, isGlobalOrImported, isHookCallback,
  propertyName, staticString, unwrap, walk,
} from '../ast.js';

const MOCK_METHODS = { vi: new Set(['mock', 'doMock']), jest: new Set(['mock', 'doMock', 'unstable_mockModule']) };
const UNMOCK_METHODS = new Set(['unmock', 'doUnmock', 'dontMock']);
const ACTUAL_METHODS = new Set(['importActual', 'requireActual']);
const TEST_DIRS = new Set(['__tests__', '__test__', 'test', 'tests', 'spec']);
const SOURCE_ROOTS = ['src', 'lib'];
const EXTENSION = /\.[cm]?[jt]sx?$/;
const TEST_SUFFIX = /[._-](test|tests|spec|unit|integration|int|e2e)$/i;

/** The module name and candidate directories that a test file is about, or null. */
function subjectOf(filename) {
  if (!filename || filename.startsWith('<')) return null;
  const path = filename.replaceAll('\\', '/');
  if (!EXTENSION.test(path)) return null;
  const directory = posix.dirname(path);
  const segments = directory.split('/');
  if (segments.includes('__mocks__')) return null;

  let name = posix.basename(path).replace(EXTENSION, '');
  let marked = false;
  while (TEST_SUFFIX.test(name)) {
    marked ||= /(test|tests|spec)$/i.test(name);
    name = name.replace(TEST_SUFFIX, '');
  }
  if (!name || (!marked && !segments.some((segment) => TEST_DIRS.has(segment)))) return null;

  const directories = new Set([posix.normalize(directory)]);
  segments.forEach((segment, index) => {
    if (!TEST_DIRS.has(segment)) return;
    const parent = segments.slice(0, index).join('/') || (path.startsWith('/') ? '/' : '.');
    const rest = segments.slice(index + 1);
    directories.add(posix.join(parent, ...rest));
    for (const root of SOURCE_ROOTS) directories.add(posix.join(parent, root, ...rest));
  });
  return { name, directory, directories };
}

function isRelative(specifier) {
  return specifier !== null && /^\.\.?(\/|$)/.test(specifier);
}

/** Where a relative specifier points, without extension or trailing slash. */
function resolvePath(directory, specifier) {
  return posix.join(directory, specifier).replace(/(.)\/$/, '$1').replace(EXTENSION, '');
}

/** A comparable key, so that `./a`, `./a.js` and `./a/index` match. */
function moduleKey(directory, specifier) {
  return resolvePath(directory, specifier).replace(/(^|\/)index$/, '') || '.';
}

function isSubject(subject, specifier) {
  const target = resolvePath(subject.directory, specifier);
  for (const directory of subject.directories) {
    if (target === posix.join(directory, subject.name)) return true;
    if (subject.name === 'index' && target.replace(/\/$/, '') === directory) return true;
  }
  return false;
}

/** The path in `'./a'` or `import('./a')`. */
function specifierOf(node) {
  const value = unwrap(node);
  if (value?.type === 'ImportExpression') return staticString(value.source);
  return value ? staticString(value) : null;
}

/** `vi` or `jest` when the call is `vi.x(...)` or `jest.x(...)`, with the method name. */
function frameworkCall(sourceCode, node) {
  const callee = unwrap(node.callee);
  if (callee.type !== 'MemberExpression') return null;
  const object = unwrap(callee.object);
  // jest allows chaining: jest.unmock('a').mock('b')
  const root = object.type === 'CallExpression' ? calleeChain(object.callee)?.root : object;
  if (root?.type !== 'Identifier' || (root.name !== 'vi' && root.name !== 'jest')) return null;
  if (!isGlobalOrImported(sourceCode, root)) return null;
  return { framework: root.name, method: propertyName(callee) };
}

/** True for node:test's `mock.module(...)` and `t.mock.module(...)`. */
function isNodeMockModule(sourceCode, node) {
  const chain = calleeChain(node.callee);
  if (!chain || chain.names.at(-1) !== 'module') return false;
  const definition = findVariable(sourceCode, chain.root)?.defs[0];
  if (!definition) return false;
  if (chain.root.name === 'mock' && chain.names.length === 1) {
    if (definition.type === 'ImportBinding') return /^(node:)?test$/.test(definition.parent.source.value);
    const init = unwrap(definition.node.init);
    return init?.type === 'CallExpression' && init.callee.name === 'require' &&
      /^(node:)?test$/.test(staticString(init.arguments[0]) ?? '');
  }
  if (chain.names.length !== 2 || chain.names[0] !== 'mock' || definition.type !== 'Parameter') return false;
  const fn = definition.name.parent;
  return isHookCallback(sourceCode, fn) || enclosingTest(sourceCode, node) !== null;
}

/** True when the second argument keeps, or may keep, parts of the real module. */
function mayBePartial(sourceCode, argument, realBindings) {
  if (!argument) return false;
  const value = unwrap(argument);
  if (value.type === 'ObjectExpression') {
    const keepsReal = value.properties.some((property) => {
      if (property.type === 'SpreadElement') return true;
      const key = property.key.name ?? property.key.value;
      return key === 'spy' && unwrap(property.value).value !== false;
    });
    if (keepsReal) return true;
  } else if (!isFunction(value)) {
    return true; // A factory written elsewhere: we cannot see what it does.
  }

  const parameters = new Set();
  if (isFunction(value)) {
    for (const parameter of value.params) {
      if (parameter.type !== 'Identifier') return true;
      parameters.add(parameter.name);
    }
  }
  let partial = false;
  walk(sourceCode, value, (current) => {
    if (current.type === 'MemberExpression' && ACTUAL_METHODS.has(propertyName(current))) partial = true;
    if (current.type === 'Identifier' && current !== value.params?.[0] && parameters.has(current.name)) partial = true;
    if (current.type === 'SpreadElement') {
      let spread = unwrap(current.argument);
      while (spread.type === 'MemberExpression') spread = unwrap(spread.object);
      if (spread.type === 'Identifier' && realBindings.has(findVariable(sourceCode, spread))) partial = true;
    }
    return !partial;
  });
  return partial;
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow mocking the module that the test file is meant to test',
      url: docsUrl('no-mocked-subject'),
      recommended: true,
    },
    schema: [],
    messages: {
      mocked: "This mocks '{{path}}', the module this file tests, so the real code never runs. Remove this mock and mock only the module's dependencies.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const subject = subjectOf(context.filename);
    if (!subject) return {};

    const mocks = [];
    const imports = []; // { key, declaration }
    const exempt = new Set();
    let unknownExemption = false;
    const key = (specifier) => moduleKey(subject.directory, specifier);
    const addImport = (specifier, node) => {
      if (isRelative(specifier)) imports.push({ key: key(specifier), node });
    };

    return {
      ImportDeclaration(node) {
        const typeOnly = node.importKind === 'type' ||
          (node.specifiers.length > 0 && node.specifiers.every((specifier) => specifier.importKind === 'type'));
        if (!typeOnly) addImport(node.source.value, node);
      },
      TSImportEqualsDeclaration(node) {
        if (node.importKind !== 'type' && node.moduleReference.type === 'TSExternalModuleReference') {
          addImport(node.moduleReference.expression.value, node);
        }
      },
      ImportExpression(node) {
        // `vi.mock(import('./a'))` names the module without loading it for the test.
        const call = node.parent;
        if (call.type === 'CallExpression' && call.arguments[0] === node && frameworkCall(sourceCode, call)) return;
        addImport(staticString(node.source), node);
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require') {
          addImport(node.arguments.length === 1 ? staticString(node.arguments[0]) : null, node);
          return;
        }
        const call = frameworkCall(sourceCode, node);
        const specifier = specifierOf(node.arguments[0]);
        if (call && (ACTUAL_METHODS.has(call.method) || UNMOCK_METHODS.has(call.method))) {
          if (specifier === null) unknownExemption = true;
          else if (isRelative(specifier)) exempt.add(key(specifier));
          return;
        }
        const isMock = call ? MOCK_METHODS[call.framework].has(call.method) : isNodeMockModule(sourceCode, node);
        if (isMock && isRelative(specifier) && isSubject(subject, specifier)) mocks.push({ node, specifier });
      },
      'Program:exit'() {
        if (unknownExemption) return;
        for (const { node, specifier } of mocks) {
          const target = key(specifier);
          if (exempt.has(target)) continue;
          const matching = imports.filter((entry) => entry.key === target);
          if (matching.length === 0) continue;

          // Variables that hold the real module, such as `const actual = await import('./a')`.
          const realBindings = new Set();
          for (const entry of matching) {
            let declaration = entry.node;
            while (declaration.parent?.type === 'AwaitExpression') declaration = declaration.parent;
            if (declaration.parent?.type === 'VariableDeclarator') declaration = declaration.parent;
            const bindings = declaration.type === 'ImportDeclaration'
              ? declaration.specifiers.map((specifier) => specifier.local)
              : declaration.type === 'VariableDeclarator' && declaration.id.type === 'Identifier' ? [declaration.id] : [];
            for (const binding of bindings) realBindings.add(findVariable(sourceCode, binding));
          }
          if (mayBePartial(sourceCode, node.arguments[1], realBindings)) continue;
          context.report({ node, messageId: 'mocked', data: { path: specifier } });
        }
      },
    };
  },
};
