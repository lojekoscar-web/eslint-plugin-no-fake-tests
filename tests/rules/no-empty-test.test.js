import rule from '../../lib/rules/no-empty-test.js';
import { tester, tsTester } from '../tester.js';

const errors = [{ messageId: 'empty' }];
const bad = (code) => ({ code, errors });

tester.run('no-empty-test', rule, {
  valid: [
    'test("adds", () => { expect(add(1, 2)).toBe(3) })',
    'test("renders", () => { render(App) })',
    'test("boots", async () => { await server.start() })',
    'test("constructs", () => { new Parser() })',
    'test("has config", () => { config.port })',
    'test("throws", () => { throw new Error("not implemented") })',
    'test("loads", () => { const user = loadUser(); })',
    'test("destructures", () => { const { a } = result })',
    'test("spreads", () => { const all = [...items] })',
    'test("logs a result", () => { console.log(add(1, 2)) })',
    'test("reads a global", () => { window })',
    'test("concise", () => add(1, 2))',
    'test.todo("later")',
    'test.todo("later", () => {})',
    'test.skip("later", () => {})',
    'it.skip.each([1])("case %s", () => {})',
    'test.fixme("broken", async () => {})',
    'xit("off", () => {})',
    'xtest("off", () => {})',
    'xspecify("off", () => {})',
    'describe.skip("suite", () => { it("a", () => {}) })',
    'xdescribe("suite", () => { it("a", () => {}) })',
    'test("off", { skip: true }, () => {})',
    'test("off", { todo: "soon" }, () => {})',
    'test.fails("fails on purpose", () => {})',
    'it("waits for done", (done) => {})',
    'test("shared body", sharedBody)',
    'beforeEach(() => {})',
    'describe("empty suite", () => {})',
    'function test(name, fn) {} test("x", () => {})',
    '/x/.test("abc")',
  ],
  invalid: [
    bad('test("x", () => {})'),
    bad('it("works", async () => { /* TODO */ })'),
    bad('it("works", function () {\n  // nothing yet\n})'),
    bad('test("logs", () => { console.log("ok") })'),
    bad('test("concise log", () => console.log("ok"))'),
    bad('test("concise literal", () => true)'),
    bad('test("data only", () => { const input = { a: 1, b: [2, "c"] }; const n = -1 })'),
    bad('test("unused function", () => { function helper() { expect(1).toBe(2) } const other = () => run() })'),
    bad('test("logs data", () => { const a = 1; console.log(a, `v ${a}`); return; })'),
    bad('test.only("x", () => {})'),
    bad('it.each([1, 2])("case %s", (n) => {})'),
    bad('test.concurrent("x", async () => {})'),
    bad('test("x", { timeout: 5 }, () => {})'),
    bad('test("x", { skip: false }, () => {})'),
    bad('import { test } from "node:test"; test("x", (t) => {})'),
    bad('describe("suite", () => { specify("x", () => {}) })'),
  ],
});

tsTester.run('no-empty-test (TypeScript)', rule, {
  valid: [
    'test("types", () => { const user: User = { name: "a" } })',
    'test("types", () => { const user = { name: "a" } satisfies User })',
    'test("types", () => { type Check = Expect<Equal<A, B>> })',
    'test("types", () => {\n  // @ts-expect-error wrong type\n  const a = 1\n})',
  ],
  invalid: [bad('test("x", async (): Promise<void> => {})')],
});
