# no-unfinished-assertion

Disallows assertions that are never carried out. `expect(value)` on its own checks nothing, a matcher without parentheses is never called, and an async assertion that nobody waits for may finish after the test has already passed. This rule checks all code, not only tests, because helpers can have the same mistake.

## Fails

```js
expect(result);
expect(result).toBeTruthy;
expect(result).not;

test('saves', async () => {
  expect(save()).resolves.toBe(true);
  expect.poll(() => count()).toBe(1);
});
```

## Passes

```js
expect(result).toBe(3);
expect(result).toBeTruthy();
expect(result).to.be.true;

test('saves', async () => {
  await expect(save()).resolves.toBe(true);
  await expect.poll(() => count()).toBe(1);
});

test('fails to save', () => {
  return expect(save()).rejects.toThrow();
});
```

## What it ignores

* Chai property assertions, such as `expect(x).to.exist` and `expect(x).to.be.empty`.
* `expect()` with no argument.
* A missing matcher when `expect` comes from a library the rule does not know. It knows `vitest`, `@jest/globals`, `@playwright/test`, `bun:test`, `chai`, `expect`, `@storybook/test`, relative paths and the global.
* An `expect` that is defined in the same file.
* Expressions that are stored, returned, passed to a function, put in an array, or followed by `.then`, `.catch` or `.finally`.

The rule offers to add `await` when the surrounding function is already `async`. It does not fix anything else.

## When to turn it off

Turn it off if you use a custom `expect` where a call with no matcher performs a check.
