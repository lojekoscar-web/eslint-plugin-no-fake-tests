# no-tautological-assertion

Disallows assertions that pass whatever the code under test does, such as comparing a value with itself.

## Fails

```js
it('renders', async () => {
  await render();
  expect(true).toBe(true);
});

expect(user.name).toBe(user.name);

expect(result.ok || true).toBe(true);
```

## Passes

```js
it('renders', async () => {
  const page = await render();
  expect(page.title).toBe('Home');
});

expect(user.name).toBe('Ada');
```

If you only want to check that something does not throw, say so:

```js
it('renders', async () => {
  await expect(render()).resolves.not.toThrow();
});
```

## What it ignores

- `expect(true).toBe(true)` and `assert.ok(true)` inside a callback, next to real assertions, or in a `try` whose `catch` fails the test. There they mark that a line was reached.
- Calls on both sides, such as `expect(getInstance()).toBe(getInstance())`, which check caching.
- Assertions that always fail, such as `expect(true).toBe(false)`.
- Literals with a type, such as `expect('HS256' as Algorithm).toBe('HS256')`.

## When to turn it off

A getter that must return the same value twice, such as `expect(timer.elapsed).toBe(timer.elapsed)`, is reported. Use a disable comment on that line.
