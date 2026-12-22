# no-mocked-subject

Reports a test file that mocks the module it is meant to test. If `user.test.js` mocks `./user`, the test talks to the stand-in and the real code never runs, so a bug in `user.js` cannot make the test fail. The rule works out the module under test from the file name, and only reports when the file also imports that module.

## Fails

```js
// src/user.test.js
import { getUser } from './user';

vi.mock('./user');
```

```js
// test/user.test.js
const { getUser } = require('../src/user');

jest.mock('../src/user', () => ({ getUser: jest.fn() }));
```

## Passes

```js
// src/user.test.js
import { getUser } from './user';

vi.mock('./database'); // a dependency
```

```js
// src/user.test.js: only one export is replaced
vi.mock('./user', async (importOriginal) => ({
  ...(await importOriginal()),
  sendEmail: vi.fn(),
}));
```

## What it ignores

- Packages and path aliases. Only relative paths are checked.
- A module with the same name in another folder, such as `../db/user` from `src/api/user.test.js`.
- Partial mocks: factories that use `importActual`, `requireActual` or `importOriginal`, `{ spy: true }`, and objects that spread the real module.
- Paths that the file also passes to `importActual`, `requireActual` or `unmock`.
- Factories defined somewhere else, which the rule cannot read.
- Files that never import the mocked module.
- Files that do not look like tests.

## When to turn it off

Turn it off for a file whose name matches a module on purpose but tests something else, for example a test of how other code behaves when that module is replaced.
