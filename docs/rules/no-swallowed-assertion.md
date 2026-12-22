# no-swallowed-assertion

Disallows catching and dropping the failure of an assertion. An assertion fails by throwing an error. If a `catch` block or a `.catch()` handler takes that error and does nothing that can fail the test, the test passes even though the check failed.

## Fails

```js
test('loads the user', async () => {
  try {
    expect(await load()).toBe(1);
  } catch (e) {
    console.log(e);
  }
});

test('loads the user', async () => {
  await load().then((v) => expect(v).toBe(1)).catch(() => {});
});

test('rejects bad input', () => {
  try {
    run('bad');
    expect.fail();
  } catch {}
});
```

## Passes

```js
test('loads the user', async () => {
  expect(await load()).toBe(1);
});

test('loads the user', async () => {
  try {
    expect(await load()).toBe(1);
  } catch (e) {
    console.log(e);
    throw e;
  }
});

test('rejects bad input', () => {
  try {
    run('bad');
    expect.fail();
  } catch (e) {
    expect(e.message).toBe('bad input');
  }
});
```

## What it ignores

* Code outside a test, including helpers and hooks.
* A `try` inside a loop, which is usually a retry.
* A `try` with only `finally`.
* Assertions inside a nested function in the `try` block.
* `expect.soft`, which does not throw.
* A catch that throws, asserts, calls `fail`, `done`, `reject`, `skip` or a function whose name starts with `assert`, `expect` or `verify`, passes the error to anything other than a logger, or ends the process.
* A catch that changes a variable which is read later, such as `error = e` followed by `expect(error)`.
* A `try` that sets a flag or counter which is read later, such as `passed = true`.
* A catch that returns a value from a helper function, such as `return false` in a polling check.
* A `.catch()` whose handler is not written inline, or whose returned value is used.

## When to turn it off

Turn it off if your tests often catch assertion errors on purpose, for example when you are testing an assertion library.
