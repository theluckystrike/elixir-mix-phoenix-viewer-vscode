'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseElixirConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryCsv,
  buildInventoryMarkdown,
} = require('../src/elixirview');
const { ElixirViewModel } = require('../src/view');
const { editorHtml, csp } = require('../src/html');

const sampleMix = fs.readFileSync(path.join(__dirname, '..', 'samples', 'mix.exs'), 'utf8');
const sampleRuntime = fs.readFileSync(path.join(__dirname, '..', 'samples', 'runtime.exs'), 'utf8');

test('parses mix.exs dependencies, aliases, OTP apps and hygiene findings', () => {
  const parsed = parseElixirConfig(sampleMix, 'mix.exs');
  assert.equal(parsed.meta.format, 'Mix Project');
  assert.ok(parsed.stats.packageCount >= 8);
  assert.ok(parsed.stats.aliasCount >= 4);
  assert.ok(parsed.findings.some((f) => f.rule === 'mix.http-git-source'));
  assert.ok(parsed.findings.some((f) => f.rule === 'mix.unpinned-git-dep'));
  assert.ok(parsed.findings.some((f) => f.rule === 'mix.dep-override'));
});

test('parses mix.lock Hex and git entries', () => {
  const lock = `%{
  "phoenix": {:hex, :phoenix, "1.7.14", "abcdef1234567890abcdef", [:mix], [], "hexpm", "123456"},
  "legacy_dep": {:git, "http://git.example.com/legacy.git", "deadbeef1234567890", []}
}`;
  const parsed = parseElixirConfig(lock, 'mix.lock');
  assert.equal(parsed.meta.format, 'Mix Lockfile');
  assert.equal(parsed.stats.packageCount, 2);
  assert.ok(parsed.findings.some((f) => f.rule === 'mixlock.http-git'));
});

test('parses prod.exs and flags hardcoded secrets, check_origin: false and debug_errors: true', () => {
  const prod = `import Config
config :my_app, MyAppWeb.Endpoint,
  secret_key_base: "super_long_hardcoded_secret_key_base_value_123456",
  check_origin: false,
  debug_errors: true
config :my_app, MyApp.Repo,
  ssl: false
`;
  const parsed = parseElixirConfig(prod, 'prod.exs');
  assert.equal(parsed.meta.format, 'Phoenix / OTP Config');
  assert.ok(parsed.findings.some((f) => f.rule === 'phoenix.hardcoded-secret'));
  assert.ok(parsed.findings.some((f) => f.rule === 'phoenix.check-origin-disabled'));
  assert.ok(parsed.findings.some((f) => f.rule === 'phoenix.prod-debug-errors'));
  assert.ok(parsed.findings.some((f) => f.rule === 'ecto.ssl-disabled'));
});

test('parses runtime.exs cleanly with zero findings', () => {
  const parsed = parseElixirConfig(sampleRuntime, 'runtime.exs');
  assert.equal(parsed.meta.format, 'Phoenix / OTP Config');
  assert.equal(parsed.stats.findingErrors, 0);
  assert.equal(parsed.stats.findingWarnings, 0);
});

test('view model filters by kind, text, and findings', () => {
  const parsed = parseElixirConfig(sampleMix, 'mix.exs');
  const vm = new ElixirViewModel(parsed, 'mix.exs', sampleMix.length);
  assert.equal(vm.totalCount(), parsed.rows.length);
  assert.ok(vm.setFilter({ kind: 'findings' }) >= 2);
  assert.ok(vm.setFilter({ text: 'phoenix' }) >= 2);
  assert.ok(vm.detail(1).name);
});

test('builds audit, diff, CSV and Markdown inventories', () => {
  const p1 = parseElixirConfig(sampleMix, 'mix.exs');
  const p2 = parseElixirConfig(sampleRuntime, 'runtime.exs');
  const audit = buildAuditMarkdown([{ fileName: 'mix.exs', parsed: p1 }]);
  const diff = buildDiffMarkdown('mix.exs', p1, 'runtime.exs', p2);
  const csv = buildInventoryCsv(p1);
  const md = buildInventoryMarkdown(p1, 'mix.exs');
  assert.ok(audit.includes('Elixir & Phoenix Security Hygiene Audit'));
  assert.ok(diff.includes('Package Differences'));
  assert.ok(csv.includes('line,kind,scope,name,value,status'));
  assert.ok(md.includes('Elixir Config Inventory: mix.exs'));
});

test('editorHtml emits strict CSP with nonce', () => {
  const html = editorHtml({ cspSource: 'vscode-webview://x', script: 'a.js', styleUri: 'a.css', title: 'mix.exs', nonce: 'abc123' });
  assert.ok(html.includes(csp('vscode-webview://x', 'abc123')));
  assert.ok(html.includes('nonce="abc123"'));
});
