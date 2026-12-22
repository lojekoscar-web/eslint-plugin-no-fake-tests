import { readFileSync } from 'node:fs';
import noEmptyTest from './rules/no-empty-test.js';
import noSelfContainedTest from './rules/no-self-contained-test.js';
import noMockedSubject from './rules/no-mocked-subject.js';
import noSilentBailout from './rules/no-silent-bailout.js';
import noSwallowedAssertion from './rules/no-swallowed-assertion.js';
import noTautologicalAssertion from './rules/no-tautological-assertion.js';
import noUnexplainedSkip from './rules/no-unexplained-skip.js';
import noUnfinishedAssertion from './rules/no-unfinished-assertion.js';

const { name, version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const plugin = {
  meta: { name, version, namespace: 'no-fake-tests' },
  rules: {
    'no-empty-test': noEmptyTest,
    'no-self-contained-test': noSelfContainedTest,
    'no-mocked-subject': noMockedSubject,
    'no-silent-bailout': noSilentBailout,
    'no-swallowed-assertion': noSwallowedAssertion,
    'no-tautological-assertion': noTautologicalAssertion,
    'no-unexplained-skip': noUnexplainedSkip,
    'no-unfinished-assertion': noUnfinishedAssertion,
  },
  configs: {},
};

// These two point at tests that may be fine but hide that they did not run.
const WARN = new Set(['no-silent-bailout', 'no-unexplained-skip']);

plugin.configs.recommended = {
  name: 'no-fake-tests/recommended',
  plugins: { 'no-fake-tests': plugin },
  rules: Object.fromEntries(Object.keys(plugin.rules).map((rule) => [`no-fake-tests/${rule}`, WARN.has(rule) ? 'warn' : 'error'])),
};

export default plugin;
