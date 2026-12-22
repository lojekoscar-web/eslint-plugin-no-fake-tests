import js from '@eslint/js';
import noFakeTests from './lib/index.js';

export default [
  { ignores: ['tests/fixtures/'] },
  js.configs.recommended,
  noFakeTests.configs.recommended,
  { languageOptions: { globals: { process: 'readonly', URL: 'readonly' } } },
];
