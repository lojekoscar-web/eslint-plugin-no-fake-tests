import rule from '../../lib/rules/no-swallowed-assertion.js';
import { tester, tsTester } from '../tester.js';

const inTest = (body) => `test('x', async () => { ${body} })`;
const tryError = [{ messageId: 'tryCatch' }];
const promiseError = [{ messageId: 'promiseCatch' }];

tester.run('no-swallowed-assertion', rule, {
  valid: [
    'test("x", async () => { try { await run(); assert.fail("no abort") } catch {} finally { assert.equal(code, "ERR") } })',
    // The catch can fail the test.
    inTest('try { expect(load()).toBe(1) } catch (e) { console.log(e); throw e }'),
    inTest('try { expect(load()).toBe(1) } catch (e) { expect(e).toBeUndefined() }'),
    "test('x', (done) => { try { expect(a).toBe(1); done() } catch (e) { done(e) } })",
    inTest('try { assert.ok(a) } catch { assert.fail("bad") }'),
    "test('x', (t) => { try { t.assert.ok(a) } catch (e) { t.fail(e.message) } })",
    inTest('try { expect(a).toBe(1) } catch (e) { report(e) }'),
    inTest('try { expect(a).toBe(1) } catch (e) { errors.push(e.message) }'),
    inTest('try { expect(a).toBe(1) } catch { process.exit(1) }'),
    inTest('try { expect(a).toBe(1) } catch { process.exitCode = 1 }'),
    // The result of the catch is looked at later.
    inTest('let error; try { expect(a).toBe(1) } catch (e) { error = e } expect(error).toBeUndefined()'),
    inTest('let failed = false; try { expect(a).toBe(1) } catch { failed = true } if (failed) { throw new Error("x") }'),
    inTest('const bad = []; try { expect(a).toBe(1) } catch { bad.push("a") } expect(bad).toEqual([])'),
    inTest('let ok = false; try { expect(a).toBe(1); ok = true } catch {} expect(ok).toBe(true)'),
    inTest('let error; try { expect(a).toBe(1) } catch (e) { error = e } finally { expect(error).toBeUndefined() }'),
    'let failures = 0; test("x", () => { try { expect(a).toBe(1) } catch { failures++ } }); afterAll(() => expect(failures).toBe(0))',
    // Retry and polling loops.
    inTest('for (let i = 0; i < 5; i++) { try { expect(await get()).toBe(1); break } catch { await sleep(10) } }'),
    inTest('while (Date.now() < end) { try { expect(a).toBe(1); return } catch {} }'),
    inTest('do { try { expect(a).toBe(1); done = true } catch {} } while (!done)'),
    inTest('await waitFor(() => { try { expect(a).toBe(1); return true } catch { return false } })'),
    // Only finally.
    inTest('try { expect(a).toBe(1) } finally { await server.close() }'),
    // Unreachable marker with an assertion on the error.
    inTest('try { run(); expect.fail() } catch (e) { expect(e.message).toBe("no") }'),
    inTest('try { run(); expect(true).toBe(false) } catch (e) { assert.equal(e.code, 1) }'),
    // No assertion in the try.
    inTest('try { await server.close() } catch {} expect(a).toBe(1)'),
    inTest('try { const f = () => expect(a).toBe(1); run(f) } catch {}'),
    // Soft assertions do not throw.
    inTest('try { expect.soft(a).toBe(1) } catch {}'),
    // The inner catch rethrows, the outer one too.
    inTest('try { try { expect(a).toBe(1) } finally { x() } } catch (e) { throw e }'),
    // Outside a test.
    'function helper() { try { expect(a).toBe(1) } catch {} }',
    'promise.then((v) => expect(v).toBe(1)).catch(() => {})',
    // Promise chains that can still fail.
    inTest('await load().then((v) => expect(v).toBe(1)).catch((e) => { throw e })'),
    "test('x', (done) => { load().then((v) => { expect(v).toBe(1); done() }).catch(done) })",
    "test('x', (done) => { load().then((v) => expect(v).toBe(1)).catch((e) => done(e)) })",
    inTest('await load().catch(() => {}).then((v) => expect(v).toBe(1))'),
    inTest('await load().then((v) => v).catch(() => {}); expect(a).toBe(1)'),
    inTest('const r = await load().then((v) => { expect(v).toBe(1); return v }).catch(() => null); expect(r).toBe(1)'),
    inTest('let err; await load().then((v) => expect(v).toBe(1)).catch((e) => { err = e }); expect(err).toBeUndefined()'),
    inTest('await expect(load()).rejects.toThrow().catch((e) => { throw e })'),
    inTest('await load().then(check).catch(() => {})'),
  ],
  invalid: [
    { code: inTest('try { expect(load()).toBe(1) } catch (e) { console.log(e) }'), errors: tryError },
    { code: inTest('try { expect(a).toBe(1) } catch {}'), errors: tryError },
    { code: inTest('try { assert.equal(a, 1) } catch (e) { logger.error("failed", e) }'), errors: tryError },
    { code: inTest('try { assert(a) } catch (e) { this.log.warn(String(e)) }'), errors: tryError },
    { code: inTest('try { run(); expect.fail() } catch {}'), errors: tryError },
    { code: inTest('try { run(); assert.fail() } catch (e) { console.log(e) }'), errors: tryError },
    { code: inTest('try { expect(a).toBe(1) } catch { return }'), errors: tryError },
    { code: inTest('if (a) { try { await expect(p).resolves.toBe(1) } catch {} }'), errors: tryError },
    { code: inTest('let error; try { expect(a).toBe(1) } catch (e) { error = e; console.log(error) }'), errors: tryError },
    { code: inTest('try { expect(a).toBe(1) } catch {} expect(b).toBe(2)'), errors: tryError },
    { code: inTest('try { try { expect(a).toBe(1) } catch (e) { throw e } } catch {}'), errors: tryError },
    // Only the inner catch is reported.
    { code: inTest('try { try { expect(a).toBe(1) } catch {} } catch {}'), errors: tryError },
    { code: inTest('await load().then((v) => expect(v).toBe(1)).catch(() => {})'), errors: promiseError },
    { code: "it('x', () => load().then((v) => { expect(v).toBe(1) }).catch((e) => console.error(e)))", errors: promiseError },
    { code: inTest('return load().then((v) => expect(v).toBe(1)).then(next).catch(() => null)'), errors: promiseError },
    { code: inTest('await expect(load()).resolves.toBe(1).catch(() => {})'), errors: promiseError },
    { code: inTest('await expect(load()).rejects.not.toThrow().catch(function () {})'), errors: promiseError },
    { code: inTest('await load().then((v) => expect(v).toBe(1)).catch(() => {}).catch(() => {})'), errors: promiseError },
  ],
});

tsTester.run('no-swallowed-assertion (TypeScript)', rule, {
  valid: [inTest('try { expect(a).toBe(1) } catch (e: unknown) { throw e as Error }')],
  invalid: [{ code: inTest('try { expect(a!).toBe(1) } catch (e: unknown) { console.log(e as Error) }'), errors: tryError }],
});
