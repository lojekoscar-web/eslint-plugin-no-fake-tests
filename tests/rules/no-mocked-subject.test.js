import rule from '../../lib/rules/no-mocked-subject.js';
import { tester, tsTester } from '../tester.js';

const errors = [{ messageId: 'mocked' }];
const at = (code, filename = 'src/user.test.js') => ({ code, filename });
const bad = (code, filename = 'src/user.test.js') => ({ code, filename, errors });
const imp = "import { getUser } from './user';\n";

tester.run('no-mocked-subject', rule, {
  valid: [
    // Mocking a dependency.
    at(`${imp}vi.mock('./db');`),
    // Packages and aliases.
    at("import u from 'user'; vi.mock('user');"),
    at("import u from '@/user'; vi.mock('@/user');"),
    // Same base name, different module.
    at("import u from '../db/user'; vi.mock('../db/user');", 'src/api/user.test.js'),
    at("import u from './db/user'; jest.mock('./db/user');"),
    at("import u from '../../db/user'; jest.mock('../../db/user');", 'src/api/__tests__/user.test.js'),
    // Not a test file, or no file name.
    at(`${imp}vi.mock('./user');`, 'src/setup.js'),
    { code: `${imp}vi.mock('./user');` },
    // Never imported: may be a same-named dependency.
    at("vi.mock('./user');"),
    at("vi.mock(import('./user'));"),
    // Partial mocks.
    at(`${imp}vi.mock('./user', async () => ({ ...(await vi.importActual('./user')), load: vi.fn() }));`),
    at(`${imp}jest.mock('./user', () => ({ ...jest.requireActual('./user'), load: jest.fn() }));`),
    at(`${imp}vi.mock('./user', async (importOriginal) => ({ ...(await importOriginal()), load: vi.fn() }));`),
    at(`${imp}vi.mock('./user', { spy: true });`),
    at(`${imp}jest.mock('./user'); const real = jest.requireActual('./user.js');`),
    at(`${imp}vi.mock('./user'); vi.unmock('./user');`),
    at(`${imp}vi.mock('./user', factory);`),
    at("import { mock } from 'node:test'; const real = await import('./user.js'); mock.module('./user.js', { namedExports: { ...real, a: 1 } });"),
    // A dynamic path, and unrelated objects with the same method names.
    at(`${imp}vi.mock(path);`),
    at(`${imp}const vi = makeThing(); vi.mock('./user');`),
    at(`${imp}mock.module('./user');`),
  ],
  invalid: [
    bad(`${imp}vi.mock('./user');`),
    bad(`${imp}vi.doMock('./user', () => ({ getUser: vi.fn() }));`),
    bad("const u = require('./user'); jest.mock('./user');"),
    bad("import u from '../src/user'; jest.mock('../src/user.js', () => ({ getUser: jest.fn() }));", 'test/user.test.js'),
    bad("import u from '../user'; jest.mock('../user');", 'src/__tests__/user.js'),
    bad("import u from '../../lib/api/user'; vi.mock('../../lib/api/user');", 'tests/api/user.spec.js'),
    bad(`${imp}vi.mock(import('./user'));`),
    bad("vi.mock('./user'); const u = await import('./user');"),
    bad("import u from './index'; vi.mock('./index');", 'src/foo/index.test.js'),
    bad("import u from '.'; vi.mock('.');", 'src/foo/index.test.js'),
    bad("import u from '..'; vi.mock('..');", 'src/foo/__tests__/index.test.js'),
    bad("await jest.unstable_mockModule('./user.js', () => ({})); await import('./user.js');", 'src/user_test.mjs'),
    bad("import { mock } from 'node:test'; mock.module('./user.js', { namedExports: {} }); await import('./user.js');"),
    bad("import test from 'node:test'; test('a', async (t) => { t.mock.module('./user.js'); await import('./user.js'); });"),
    bad(`import { vi } from 'vitest'; ${imp}vi.mock('./user');`, 'src/user.unit.test.js'),
    bad(`${imp}vi.mock('./user'); vi.importActual('./db');`),
  ],
});

tsTester.run('no-mocked-subject (TypeScript)', rule, {
  valid: [at("import type { User } from './user'; vi.mock('./user');", 'src/user.test.ts')],
  invalid: [bad(`${imp}vi.mock<typeof import('./user')>('./user');`, 'src/user.test.ts')],
});
