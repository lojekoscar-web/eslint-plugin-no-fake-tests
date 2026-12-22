# no-silent-bailout

A test that returns early counts as passed, even though nothing was checked. If the setup breaks, the test stays green. This rule reports an `if (...) return;` in a test body when no check ran before it and a check comes after it.

## Fails

```js
test('loads the user', async () => {
  const user = await loadUser();
  if (!user) return;
  expect(user.name).toBe('Ada');
});

test('uses forward slashes', () => {
  if (process.platform === 'win32') return;
  expect(joinPath('a', 'b')).toBe('a/b');
});
```

## Passes

```js
test('loads the user', async () => {
  const user = await loadUser();
  expect(user).toBeDefined();
  expect(user.name).toBe('Ada');
});

test.skipIf(process.platform === 'win32')('uses forward slashes', () => {
  expect(joinPath('a', 'b')).toBe('a/b');
});
```

## What it ignores

- Returns that give back a value, such as `return false` or `return t.skip()`.
- Branches that do more than log before returning, such as `ctx.skip(); return;`.
- Returns after a check has already run, or after `expect.assertions`, `expect.hasAssertions` or `t.plan`.
- Calls whose names start with `expect`, `assert` or `verify` are treated as checks.
- Returns inside loops, nested functions or deeper blocks.
- `if` statements that have an `else`.

## When to turn it off

Turn it off if your test runner fails tests that make no assertions, for example with Vitest's `expect.requireAssertions`. Then an early return is already reported.
