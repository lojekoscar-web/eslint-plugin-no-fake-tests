# no-empty-test

A test with an empty body passes. So does a test that only logs a message or sets up some data. It shows up as green in the report, but it checks nothing. This rule reports tests whose body does nothing that could fail.

## Fails

```js
test('adds two numbers', () => {});

it('saves the user', async () => {
  // TODO
});

test('parses input', () => {
  const input = { id: 1 };
  console.log('ok');
});
```

## Passes

```js
test('adds two numbers', () => {
  expect(add(1, 2)).toBe(3);
});

// A smoke test: it fails if the call throws.
test('starts the server', async () => {
  await server.start();
});

test.todo('saves the user');
```

## What it ignores

- Any body that calls something (other than `console`), uses `await` or `new`, reads a property, or throws.
- Skipped, todo and fixme tests, including `xit`, `xtest`, `xspecify`, `{ skip: true }` and tests inside a skipped suite.
- Tests marked as expected to fail, such as `test.fails`.
- Tests that take a `done`, `cb` or `callback` argument, because they time out if it is never called.
- TypeScript type checks, such as a typed variable, `satisfies`, a type alias or `@ts-expect-error`.
- Tests whose body is a function defined somewhere else.

## When to turn it off

Turn it off if your project uses empty tests as placeholders and you accept that they count as passing. `test.todo` is usually a better choice.
