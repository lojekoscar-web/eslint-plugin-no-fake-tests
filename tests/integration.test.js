import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import plugin from '../lib/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = join(root, 'tests/fixtures/user.test.js');
const rules = Object.keys(plugin.rules);

async function runEslint() {
  const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: [plugin.configs.recommended] });
  const [result] = await eslint.lintFiles([fixture]);
  return result.messages.map((message) => `${message.line} ${message.ruleId.split('/')[1]}`).sort();
}

function runOxlint() {
  const directory = mkdtempSync(join(tmpdir(), 'no-fake-tests-'));
  try {
    const config = join(directory, 'oxlintrc.json');
    writeFileSync(config, JSON.stringify({
      categories: { correctness: 'off' },
      jsPlugins: [{ name: 'no-fake-tests', specifier: join(root, 'lib/index.js') }],
      rules: plugin.configs.recommended.rules,
    }));
    const oxlint = join(root, 'node_modules/oxlint/bin/oxlint');
    const { stdout, stderr } = spawnSync(process.execPath, [oxlint, '-c', config, '--format', 'json', fixture], { encoding: 'utf8' });
    assert.ok(stdout.trim().startsWith('{'), stdout + stderr);
    return JSON.parse(stdout).diagnostics
      .map((entry) => `${entry.labels[0].span.line} ${entry.code.match(/\((.+)\)/)[1]}`).sort();
  } finally {
    rmSync(directory, { recursive: true });
  }
}

test('the fixture triggers every rule in ESLint', async () => {
  const found = new Set((await runEslint()).map((entry) => entry.split(' ')[1]));
  assert.deepEqual([...found].sort(), rules.toSorted());
});

test('Oxlint gives the same reports as ESLint', async () => {
  assert.deepEqual(runOxlint(), await runEslint());
});

test('every rule is documented and listed in the README', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const docs = readdirSync(join(root, 'docs/rules')).map((file) => file.replace('.md', '')).sort();
  assert.deepEqual(docs, rules.toSorted());
  for (const rule of rules) {
    assert.ok(readme.includes(`docs/rules/${rule}.md`), `${rule} is missing from the README`);
    assert.ok(plugin.rules[rule].meta.docs.url.endsWith(`/docs/rules/${rule}.md`));
  }
});

test('the npm package holds the code, docs and nothing else', () => {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  const files = [JSON.parse(output)].flat()[0].files.map((file) => file.path);
  assert.ok(files.includes('lib/index.js') && files.includes('lib/index.d.ts') && files.includes('LICENSE'));
  assert.ok(files.every((path) => /^(lib|docs)\/|^(package\.json|README\.md|LICENSE)$/.test(path)), files.join('\n'));
});
