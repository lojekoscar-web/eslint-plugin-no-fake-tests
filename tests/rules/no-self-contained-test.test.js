import rule from '../../lib/rules/no-self-contained-test.js';
import { tester, tsTester } from '../tester.js';

const errors = [{ messageId: 'selfContained' }];
const real = 'import { add } from "./add.js";\n';

tester.run('no-self-contained-test', rule, {
  valid: [
    real + 'test("adds", () => { expect(add(1, 2)).toBe(3) })',
    'const { add } = require("./add"); test("adds", () => { expect(add(1, 2)).toBe(3) })',
    // Reached through a helper, a hook, or a dynamic import.
    real + 'const run = () => add(1, 2); test("x", () => { expect(run()).toBe(3) })',
    real + 'let result; beforeEach(() => { result = add(1, 2) }); test("x", () => { expect(result).toBe(3) })',
    real + 'const logs = []; beforeEach(() => { add(1, 2, (l) => logs.push(l)) }); test("x", () => { expect(logs.length).toBe(0) })',
    'test("x", async () => { const { add } = await import("./add.js"); expect(add(1, 2)).toBe(3) })',
    'test("x", async () => { const real = await vi.importActual("./add.js"); expect(real).toBeDefined() })',
    // Fixtures and shared suites.
    'test("x", async ({ page }) => { expect(await page.title()).toBe("Home") })',
    'export function suite(router) { describe("x", () => { it("y", () => { expect(router.match("/")).toBe(1) }) }) }',
    'describe.each(tables)("$kind", ({ setup }) => { test("x", () => { expect(setup()).toBe(1) }) })',
    real + 'for (const fn of [add]) { test("x", () => { expect(fn(1, 2)).toBe(3) }) }',
    real + 'describe("x", () => { for (const [fn, out] of [[add, 3]]) { test("y", () => { expect(fn(1, 2)).toBe(out) }) } })',
    // Unknown globals may be the subject.
    'test("x", () => { expect(document.title).toBe("Home") })',
    'test("x", async () => { expect(await fetch("http://localhost")).toBeDefined() })',
    'test("x", () => { expect(<App />).toBeDefined() })'.replace('<App />', 'this.app'),
    // A polyfill changes what built-ins do.
    'import "./polyfill.js"; test("x", () => { expect([1, 2].at(-1)).toBe(2) })',
    // Checking a helper that real tests rely on.
    real + 'const isEven = (n) => n % 2 === 0; test("helper", () => { expect(isEven(2)).toBe(true) }); test("real", () => { expect(isEven(add(1, 1))).toBe(true) })',
    // No assertion, only literals, or not running: other rules cover these.
    'test("x", () => { const a = 1 })',
    'test("x", () => { expect(true).toBe(true) })',
    'test.skip("x", () => { const a = 1; expect(a).toBe(1) })',
    'test("x", { skip: true }, () => { const a = 1; expect(a).toBe(1) })',
    // The framework itself is the subject.
    'import * as mocha from "mocha"; test("x", () => { expect(mocha.Context).toBeDefined() })',
    // Recursion between helpers ends.
    real + 'const a = () => b(); const b = () => (add(1, 2) ? 1 : a()); test("x", () => { expect(a()).toBe(1) })',
  ],
  invalid: [
    { code: 'test("math", () => { const total = 1 + 2; expect(total).toBe(3) })', errors },
    { code: real + 'test("adds", () => { const sum = 1 + 2; expect(sum).toBe(3) })', errors },
    // A copy of the function instead of the function.
    { code: 'import { it, expect } from "vitest"; function clamp(n) { return Math.min(n, 10) } it("clamps", () => { expect(clamp(20)).toBe(10) })', errors },
    { code: 'it("clamps", () => { const clamp = (n) => Math.min(n, 10); expect(clamp(20)).toBe(10) })', errors },
    // Sharing the test framework's own functions with a real test means nothing.
    { code: 'import { it, expect } from "vitest"; import { add } from "./add.js"; it("real", () => { expect(add(1, 2)).toBe(3) }); it("fake", () => { const n = 1 + 2; expect(n).toBe(3) })', errors },
    // Mocks all the way down.
    { code: 'test("x", async () => { const getUser = vi.fn().mockResolvedValue({ id: 1 }); expect(await getUser()).toEqual({ id: 1 }) })', errors },
    { code: 'const api = { get: jest.fn() }; beforeEach(() => { api.get.mockReturnValue(1) }); test("x", () => { expect(api.get()).toBe(1) })', errors },
    { code: 'jest.mock("./db.js", () => ({ get: mockGet })); const mockGet = jest.fn(() => 1); test("x", () => { expect(mockGet()).toBe(1) })', errors },
    { code: 'test("hooks", () => { const hooks = new Map(); hooks.set("a", 1); expect(hooks.has("a")).toBe(true) })', errors },
    { code: 'let config; beforeEach(() => { config = { port: 80 } }); test("x", () => { expect(config.port).toBe(80) })', errors },
    { code: real + 'const mockLog = jest.fn(); test("real", () => { add(1, 2, mockLog); expect(mockLog).toHaveBeenCalled() }); test("fake", () => { mockLog(1); expect(mockLog).toHaveBeenCalledWith(1) })', errors },
    { code: 'import test from "node:test"; import assert from "node:assert/strict"; test("x", (t) => { const parts = "1.2".split("."); assert.equal(parts.length, 2) })', errors },
    { code: 'describe("x", () => { const LIMIT = 100; it("has a limit", () => { expect(LIMIT).toBeGreaterThan(0) }) })', errors },
  ],
});

tsTester.run('no-self-contained-test (TypeScript)', rule, {
  valid: [
    'import type { User } from "./user"; test("shape", () => { const user: User = { id: 1 }; expect(user.id).toBe(1) })',
    'import type { Status } from "./user"; test("values", () => { const all: Status["a"][] = ["x"]; expect(all).toHaveLength(1) })',
    'test("x", () => { const a = {} as import("./user").User; expect(a).toBeDefined() })',
  ],
  invalid: [
    { code: 'interface User { id: number } test("shape", () => { const user: User = { id: 1 }; expect(user.id).toBe(1) })', errors },
    { code: 'test("x", () => { const headers: any = { a: "b" }; const got: string | undefined = headers["a"]; expect(got).toBe("b") })', errors },
  ],
});
