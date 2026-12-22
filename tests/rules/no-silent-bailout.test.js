import rule from '../../lib/rules/no-silent-bailout.js';
import { tester, tsTester } from '../tester.js';

const errors = [{ messageId: 'bailout' }];
const bad = (code) => ({ code: `test("x", async (t) => { ${code} })`, errors });
const ok = (code) => `test("x", async (t) => { ${code} })`;

tester.run('no-silent-bailout', rule, {
  valid: [
    ok('const user = load(); expect(user).toBeDefined(); if (!user) return; expect(user.id).toBe(1)'),
    ok('assert.ok(user); if (!user.admin) return; assert.equal(user.role, "admin")'),
    ok('if (!ready) return false; expect(a).toBe(1)'),
    ok('if (!ready) return run(); expect(a).toBe(1)'),
    ok('if (!ready) return t.skip(); expect(a).toBe(1)'),
    ok('if (!ready) { t.skip(); return } expect(a).toBe(1)'),
    ok('if (!ready) { this.skip(); return } expect(a).toBe(1)'),
    ok('if (!ready) { test.skip(); return } expect(a).toBe(1)'),
    ok('if (!ready) { skip(); return } expect(a).toBe(1)'),
    ok('if (!ready) { pending(); return } expect(a).toBe(1)'),
    ok('if (error) { expect(error.code).toBe(1); return } expect(a).toBe(1)'),
    ok('if (check(() => expect(a).toBe(2))) return; expect(a).toBe(1)'),
    ok('t.plan(1); if (!ready) return; t.assert.ok(a)'),
    ok('expect.assertions(1); if (!ready) return; expect(a).toBe(1)'),
    ok('expect.hasAssertions(); if (!ready) return; expect(a).toBe(1)'),
    ok('await expectValid(input); if (!ready) return; expect(a).toBe(1)'),
    ok('if (!ready) return; run()'),
    ok('expect(a).toBe(1); if (!ready) return;'),
    ok('for (const item of items) { if (!item) return; expect(item).toBe(1) }'),
    ok('items.forEach((item) => { if (!item) return; expect(item).toBe(1) })'),
    ok('if (!ready) { await start(); return } expect(a).toBe(1)'),
    ok('if (ready) { run() } else { return } expect(a).toBe(1)'),
    'function helper(x) { if (!x) return; expect(x).toBe(1) }',
    'beforeEach(() => { if (!ready) return; expect(a).toBe(1) })',
    'test.skip("x", () => { if (!ready) return; expect(a).toBe(1) })',
  ],
  invalid: [
    bad('if (!ready) return; expect(a).toBe(1)'),
    bad('if (!ready) { return } expect(a).toBe(1)'),
    bad('if (!ready) { console.warn("not ready"); return; } expect(a).toBe(1)'),
    bad('if (process.platform === "win32") return; expect(path).toBe("/a")'),
    bad('const user = await load(); if (!user) return; expect(user.id).toBe(1)'),
    bad('if (!ready) return undefined; assert.equal(a, 1)'),
    bad('if (!ready) return void 0; t.assert.equal(a, 1)'),
    bad('if (!ready) return; if (other) { expect(a).toBe(1) }'),
    { code: 'it.only("x", () => { if (!ready) return; expect(a).toBe(1) })', errors },
    { code: 'it.each([1])("case %s", (n) => { if (n) return; expect(n).toBe(0) })', errors },
    { code: 'it("x", function () { if (!ready) return; expect(a).toBe(1) })', errors },
    { code: ok('if (!a) return; if (!b) return; expect(a).toBe(b)'), errors: [...errors, ...errors] },
  ],
});

tsTester.run('no-silent-bailout (TypeScript)', rule, {
  valid: [ok('const r = parse() as Result; expect(r.ok).toBe(true); if (!r.ok) return; expect(r.value!).toBe(1)')],
  invalid: [bad('const r = parse() as Result; if (!r.ok) return; expect(r.value).toBe(1)')],
});
