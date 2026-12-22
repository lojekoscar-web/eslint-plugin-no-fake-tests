import rule from '../../lib/rules/no-unexplained-skip.js';
import { tester, tsTester } from '../tester.js';

const errors = [{ messageId: 'unexplained' }];
const bad = (code) => ({ code, errors });

tester.run('no-unexplained-skip', rule, {
  valid: [
    'if (supported) { test("zstd", () => { run() }) } else { test.skip("zstd is not supported", () => {}) }',
    'test("runs", () => {})',
    '// Flaky on CI, see issue 42\ntest.skip("x", () => {})',
    '// waiting for\n// the fix\n\ttest.skip("x", () => {})',
    '/**\n * Broken until the API ships.\n */\ndescribe.skip("x", () => {})',
    'it.skip("x", () => {}) // needs a real database',
    'it.skip("x", () => {\n  run()\n}) // needs a real database',
    'xit("x", () => {\n  // the server is not mocked yet\n  run()\n})',
    'xit("x", () => {\n  // the server is not mocked yet\n})',
    'test("x", { skip: "needs network" }, () => {})',
    'test("x", { skip: `needs ${thing}` }, () => {})',
    'test.skip("x", { skip: "needs network" }, () => {})',
    'test("x", {\n  // only works with a GPU\n  skip: true,\n}, () => {})',
    'test("x", { skip: process.platform === "win32" }, () => {})',
    'test("x", { skip: false }, () => {})',
    'test("x", { skip: true, ...options }, () => {})',
    'test.skipIf(isWindows)("x", () => {})',
    'test.runIf(isLinux)("x", () => {})',
    'test.skip(isWebkit, "not supported in webkit")',
    'test.skip()',
    'test("x", () => { test.skip() })',
    'test.skip(({ browserName }) => browserName === "webkit", "no support")',
    'test("x", async ({ browserName }) => { test.skip(browserName === "firefox", "no support") })',
    'test.fixme(isMobile, "layout bug")',
    '(isCI ? test : test.skip)("x", () => {})',
    'const maybe = cond ? it : it.skip; maybe("x", () => {})',
    'test.todo("write this")',
    'it("x", (context) => { context.skip("not ready") })',
    'const it = makeIterator(); it.skip("x")',
    'iterator.skip("abc")',
    'test.skip.each([1, 2])',
  ],
  invalid: [
    bad('test.skip("x", () => {})'),
    bad('it.skip("x", () => {})'),
    bad('xit("x", () => {})'),
    bad('xtest("x", () => {})'),
    bad('xspecify("x", () => {})'),
    bad('describe.skip("x", () => {})'),
    bad('context.skip("x", () => {})'),
    bad('suite.skip("x", () => {})'),
    bad('xdescribe("x", () => {})'),
    bad('test.fixme("x", async ({ page }) => {})'),
    bad('test.describe.skip("x", () => {})'),
    bad('test.skip(`handles ${name}`, () => {})'),
    bad('test.skip.each([1, 2])("case %s", () => {})'),
    bad('describe.skip.each`\n  a\n  ${1}\n`("case $a", () => {})'),
    bad('test("x", { skip: true }, () => {})'),
    bad('import { describe } from "node:test"; describe("x", { skip: true }, () => {})'),
    bad('// TODO\ntest.skip("x", () => {})'),
    bad('// this comment is far away\n\ntest.skip("x", () => {})'),
    bad('// eslint-disable-next-line no-console\ntest.skip("x", () => {})'),
    bad('setup(); // prepares the database\ntest.skip("x", () => {})'),
    bad('test.skip("x", () => {\n  run()\n  // this comes too late to explain\n})'),
  ],
});

tsTester.run('no-unexplained-skip (TypeScript)', rule, {
  valid: ['// blocked by upstream bug\nit.skip("x", (): void => {})'],
  invalid: [bad('it.skip("x", (): void => {})')],
});
