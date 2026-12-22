import rule from '../../lib/rules/no-unfinished-assertion.js';
import { tester, tsTester } from '../tester.js';

const errors = (messageId) => [{ messageId, suggestions: [] }];
const plain = (messageId) => [{ messageId }];
const awaited = (output) => [{ messageId: 'notAwaited', suggestions: [{ messageId: 'addAwait', output }] }];

tester.run('no-unfinished-assertion', rule, {
  valid: [
    'expect(assertSelectedElements(element))',
    'expect(a).toBe(1)',
    'expect(a).not.toBeNull()',
    'expect(a).to.be.true',
    'expect(a).to.exist',
    'expect(a).to.be.empty',
    'expect(a).not.to.be.ok',
    'expect(a).to.equal(1)',
    // No argument, or not a statement.
    'expect()',
    'const e = expect(a); e.toBe(1)',
    'const check = (v) => expect(v)',
    'function check(v) { return expect(v) }',
    'const m = expect(a).toBeTruthy',
    'run(expect(a).not)',
    // Another library's expect.
    'import { expect } from "supertest-lite"; expect(a)',
    'const expect = require("some-lib"); expect(a)',
    'function expect() {} expect(a)',
    'expect.assertions(1)',
    // Handled async assertions.
    'async () => { await expect(p).resolves.toBe(1) }',
    'async () => { await expect.poll(() => n).toBe(1) }',
    '() => { return expect(p).rejects.toThrow() }',
    '() => expect(p).resolves.toBe(1)',
    'const done = expect(p).rejects.toThrow()',
    'async () => { await Promise.all([expect(p).resolves.toBe(1), expect(q).rejects.toThrow()]) }',
    'queue.push(expect(p).resolves.toBe(1))',
    'expect(p).resolves.toBe(1).then(done)',
    'expect(p).rejects.toThrow().catch(done.fail)',
    'expect(p).resolves.toBe(1).finally(done)',
    'const all = { a: expect(p).resolves.toBe(1) }',
    'async () => { await (ok && expect(p).resolves.toBe(1)) }',
  ],
  invalid: [
    { code: 'expect(a)', errors: plain('noMatcher') },
    { code: 'test("x", () => { expect(add(1, 2)); })', errors: plain('noMatcher') },
    { code: 'function check(v) { expect(v) }', errors: plain('noMatcher') },
    { code: 'import { expect } from "vitest"; expect.soft(a)', errors: plain('noMatcher') },
    { code: 'import { expect } from "../setup.js"; expect(a)', errors: plain('noMatcher') },
    { code: 'const { expect } = require("chai"); expect(a)', errors: plain('noMatcher') },
    { code: 'async () => { await expect(a) }', errors: plain('noMatcher') },
    { code: 'expect(a).toBeTruthy', errors: plain('notCalled') },
    { code: 'expect(a).not.toBeNull', errors: plain('notCalled') },
    { code: 'expect(a).not', errors: plain('notCalled') },
    { code: 'expect(p).resolves', errors: plain('notCalled') },
    { code: 'expect(a).to.not', errors: plain('notCalled') },
    {
      code: 'test("x", async () => { expect(p).resolves.toBe(1) })',
      errors: awaited('test("x", async () => { await expect(p).resolves.toBe(1) })'),
    },
    {
      code: 'async () => { expect(p).rejects.toThrow(); }',
      errors: awaited('async () => { await expect(p).rejects.toThrow(); }'),
    },
    {
      code: 'async () => { expect.poll(() => n).toBe(1) }',
      errors: awaited('async () => { await expect.poll(() => n).toBe(1) }'),
    },
    {
      code: 'async () => { void expect(p).resolves.toBe(1) }',
      errors: awaited('async () => { await expect(p).resolves.toBe(1) }'),
    },
    {
      code: 'async () => { ok && expect(p).resolves.not.toBe(1) }',
      errors: awaited('async () => { ok && await expect(p).resolves.not.toBe(1) }'),
    },
    {
      code: 'async () => { expect(p).resolves.to.equal(1) }',
      errors: awaited('async () => { await expect(p).resolves.to.equal(1) }'),
    },
    // No suggestion where `await` would be a syntax error.
    { code: 'test("x", () => { expect(p).resolves.toBe(1) })', errors: errors('notAwaited') },
    { code: 'async () => { list.forEach((p) => { expect(p).resolves.toBe(1) }) }', errors: errors('notAwaited') },
  ],
});

tsTester.run('no-unfinished-assertion (TypeScript)', rule, {
  valid: ['async () => { await (expect(p).resolves.toBe(1) as Promise<void>) }'],
  invalid: [{ code: 'expect(a!)', errors: plain('noMatcher') }],
});
