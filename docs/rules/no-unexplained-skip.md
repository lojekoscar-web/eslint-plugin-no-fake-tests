# no-unexplained-skip

A skipped test is easy to forget. Without a reason, nobody knows whether it is safe to turn back on. This rule asks for a short reason wherever a test or suite is switched off.

A reason is a comment of at least 10 characters directly above the statement (no blank line), on the same line, or at the start of the callback. A text value for the `skip` option also counts.

## Fails

```js
test.skip('uploads a file', async () => {});

xdescribe('billing', () => {});

test('syncs', { skip: true }, () => {});
```

## Passes

```js
// Flaky since the storage upgrade. Restore when issue 42 is fixed.
test.skip('uploads a file', async () => {});

xdescribe('billing', () => {
  // The sandbox account has expired.
});

test('syncs', { skip: 'needs network access' }, () => {});
```

## What it ignores

- Conditional skips: `test.skipIf(...)`, `test.runIf(...)`, `test.skip(condition, 'reason')`, `test.skip()`, `(cond ? test : test.skip)(...)` and `const maybe = cond ? it : it.skip`.
- `test.todo`.
- Calls where the first argument is not a written title.
- Names defined in your own file, such as a local `it` variable.
- Comments that only configure a tool, such as `eslint-disable`, do not count as a reason.

## When to turn it off

Turn it off if you track skipped tests somewhere else, such as a dashboard or an issue list, and do not want the reason in the code.
