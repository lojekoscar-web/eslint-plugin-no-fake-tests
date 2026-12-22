import rule from '../../lib/rules/no-tautological-assertion.js';
import { tester, tsTester } from '../tester.js';

const errors = (messageId) => [{ messageId }];

tester.run('no-tautological-assertion', rule, {
  valid: [
    'expect(add(1, 2)).toBe(3)',
    'expect(result).toBe(expected)',
    'expect(a.b).toEqual(a.c)',
    // Calling twice checks caching or determinism.
    'expect(getInstance()).toBe(getInstance())',
    // `.not` with the same value fails, so it is not a fake pass.
    'expect(x).not.toBe(x)',
    // Always fails: a common way to mark unreachable code.
    'expect(true).toBe(false)',
    'assert(false)',
    'assert.ok(value)',
    'assert.equal(actual, expected)',
    'expect(value || fallback).toBeTruthy()',
    // Markers that show a line was reached, next to a plan, a callback or real assertions.
    'test("x", (t, done) => { on("open", () => { t.assert.ok(true); done() }) })',
    'test("x", (t) => { t.plan(1); run(); t.assert.ok("called") })',
    'test("x", () => { expect(run()).toBe(2); expect(true).toBe(true) })',
    'test("x", async () => { try { await load(); assert.ok(true) } catch { assert.fail() } })',
    'test("x", () => { expectVisible(page); expect(true).toBe(true) })',
    'expect(true).toBe(true)',
    // A local helper that happens to be called expect.
    'function expect() { return { toBe() {} } } expect(1).toBe(1)',
  ],
  invalid: [
    { code: 'test("x", () => { expect(true).toBe(true) })', errors: errors('constant') },
    { code: 'test("x", () => { expect(1).toEqual(1) })', errors: errors('constant') },
    { code: 'test("x", () => { expect(true).toBeTruthy() })', errors: errors('constant') },
    { code: 'test("x", () => { expect(false).toBeFalsy() })', errors: errors('constant') },
    { code: 'test("x", async () => { await render(); expect(true).toBe(true) })', errors: errors('constant') },
    { code: 'test("x", () => { expect(true).toBe(true); expect(1).toBe(1) })', errors: [{ messageId: 'constant' }, { messageId: 'constant' }] },
    { code: 'expect(result).toBe(result)', errors: errors('same') },
    { code: 'expect(user.name).toEqual(user.name)', errors: errors('same') },
    { code: 'expect(result.ok || true).toBe(true)', errors: errors('constant') },
    { code: 'expect(result || true).toBeTruthy()', errors: errors('constant') },
    { code: 'import { expect } from "vitest"; expect.soft(x).toBe(x)', errors: errors('same') },
    { code: 'import assert from "node:assert"; test("x", () => { run(); assert(true) })', errors: errors('constant') },
    { code: 'test("x", () => { assert.ok(true, "works") })', errors: errors('constant') },
    { code: 'assert.strictEqual(value, value)', errors: errors('same') },
    { code: 'test("x", () => { assert.strict.equal(1, 1) })', errors: errors('constant') },
    { code: 'test("x", (t) => { t.assert.equal(value, value) })', errors: errors('same') },
  ],
});

tsTester.run('no-tautological-assertion (TypeScript)', rule, {
  valid: ['expect(result as User).toEqual(expected)', 'test("x", () => { expect("HS256" as Algorithm).toBe("HS256") })'],
  invalid: [{ code: 'expect(result as User).toEqual(result!)', errors: errors('same') }],
});
