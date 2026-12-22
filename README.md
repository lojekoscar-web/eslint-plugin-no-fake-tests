# eslint-plugin-no-fake-tests

[![CI](https://github.com/lojekoscar-web/eslint-plugin-no-fake-tests/actions/workflows/ci.yml/badge.svg)](https://github.com/lojekoscar-web/eslint-plugin-no-fake-tests/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Lint rules that catch tests that cannot fail. Works in ESLint and Oxlint, with no dependencies.

Ask an AI coding agent for passing tests and you will get passing tests. Some of them mock the code they should check, test a copy of it, or swallow the error. The run is green and the bug ships. These rules find those tests and tell the agent what to do instead.

![ESLint output listing eight fake tests in one file](assets/demo.svg)

## What it catches

```js
// Tests a copy of the function. Delete the real one and this still passes.
it('clamps the page size', () => {
  const clamp = (size) => Math.min(size, 100);
  expect(clamp(500)).toBe(100);
});

// Missing (), so nothing is checked.
expect(user.name).toBeTruthy;

// The failure is caught and dropped.
try {
  expect(await loadUser(1)).toEqual(ada);
} catch (error) {
  console.log(error);
}
```

| Rule | Catches | Preset |
| --- | --- | --- |
| [no-self-contained-test](docs/rules/no-self-contained-test.md) | Tests that never use any code from your project | error |
| [no-mocked-subject](docs/rules/no-mocked-subject.md) | Mocking the module the file is meant to test | error |
| [no-tautological-assertion](docs/rules/no-tautological-assertion.md) | `expect(true).toBe(true)`, `expect(x).toBe(x)` | error |
| [no-unfinished-assertion](docs/rules/no-unfinished-assertion.md) | `expect(x)` with no matcher, a matcher that is never called, a missing `await` | error |
| [no-swallowed-assertion](docs/rules/no-swallowed-assertion.md) | A `catch` that hides a failed assertion | error |
| [no-empty-test](docs/rules/no-empty-test.md) | Tests with nothing in them that could fail | error |
| [no-silent-bailout](docs/rules/no-silent-bailout.md) | `if (!ready) return;` before any check | warn |
| [no-unexplained-skip](docs/rules/no-unexplained-skip.md) | Skipped tests with no reason given | warn |

They understand Vitest, Jest, Mocha, Playwright, Bun and `node:test`.

## Install

Not on npm yet. Until then, install it from GitHub:

```sh
npm install --save-dev github:lojekoscar-web/eslint-plugin-no-fake-tests
```

### ESLint 9 or later

```js
// eslint.config.js
import noFakeTests from 'eslint-plugin-no-fake-tests';

export default [
  {
    files: ['**/*.{test,spec}.{js,jsx,ts,tsx}'],
    ...noFakeTests.configs.recommended,
  },
];
```

For TypeScript files you also need [typescript-eslint](https://typescript-eslint.io/getting-started/), as with any ESLint rule.

### Oxlint

```json
{
  "jsPlugins": ["eslint-plugin-no-fake-tests"],
  "rules": {
    "no-fake-tests/no-self-contained-test": "error",
    "no-fake-tests/no-mocked-subject": "error",
    "no-fake-tests/no-tautological-assertion": "error",
    "no-fake-tests/no-unfinished-assertion": "error",
    "no-fake-tests/no-swallowed-assertion": "error",
    "no-fake-tests/no-empty-test": "error",
    "no-fake-tests/no-silent-bailout": "warn",
    "no-fake-tests/no-unexplained-skip": "warn"
  }
}
```

## Few false alarms

A linter that cries wolf gets switched off, so every rule stays quiet when it is unsure. The rules were tuned on 11,811 test files from 24 open source projects. They gave 680 reports, and 5 of the 24 projects had none at all. One well-known library turned out to have 36 assertions that never ran, because the brackets after `toBeNull` were missing.

It will still miss some fake tests, and it cannot tell whether a real assertion checks the right thing. If it reports a test that is fine, please [open an issue](https://github.com/lojekoscar-web/eslint-plugin-no-fake-tests/issues) with the code.

## Use it with an AI agent

Add this to your `CLAUDE.md` or `AGENTS.md`:

```md
Run `npx eslint .` after writing tests. Fix every `no-fake-tests` report by testing the real code. Do not disable the rule.
```

## Contributing

`npm install`, then `npm test`. Each rule is one file in `lib/rules`, with its tests in `tests/rules` and its docs in `docs/rules`. A false alarm is best reported as a new `valid` case in the tests.

## License

[MIT](LICENSE)
