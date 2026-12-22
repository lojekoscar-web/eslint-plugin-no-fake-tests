# no-self-contained-test

Disallows tests that never use any code from the project. Such a test builds its own values, mocks or a copy of the function, then checks those. It passes even if the real code is deleted.

AI agents write these when the real code is hard to import or set up.

## Fails

```js
// A copy of the function, not the function.
it('clamps the page size', () => {
  const clamp = (size) => Math.min(size, 100);
  expect(clamp(500)).toBe(100);
});

// The mock is the only thing being tested.
it('loads a user', async () => {
  const loadUser = vi.fn().mockResolvedValue({ id: 1 });
  expect(await loadUser()).toEqual({ id: 1 });
});

// This tests Map.
it('registers a hook', () => {
  const hooks = new Map();
  hooks.set('save', () => {});
  expect(hooks.has('save')).toBe(true);
});
```

## Passes

```js
import { clamp } from './clamp.js';

it('clamps the page size', () => {
  expect(clamp(500)).toBe(100);
});
```

## How it decides

The rule follows every name the test uses, through helpers, hooks and variables in the same file. If any of them leads to an import, a `require`, a dynamic `import()`, or a global that is not part of the language (such as `document` or `fetch`), the test is fine. Imports from the test framework do not count.

## What it ignores

- Tests that receive fixtures or table rows as parameters.
- Tests inside a function that takes parameters, such as a shared suite or `describe.each`.
- Files with an import that has no names, such as `import './polyfill.js'`, because it can change what built-ins do.
- Tests that use one of the project's types, since the compiler checks those.
- Checks on a helper that a real test in the same file also uses.
- Skipped tests, and tests with no assertion.

## When to turn it off

Turn it off for files that test the JavaScript language or the runtime itself.
