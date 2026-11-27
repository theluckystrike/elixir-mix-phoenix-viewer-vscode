'use strict';
// Offline static parser for mix.exs, mix.lock, config.exs, runtime.exs, prod.exs, dev.exs and .credo.exs.

function detectFormat(fileName, text) {
  const base = String(fileName || '').toLowerCase();
  if (base === 'mix.exs') return 'Mix Project';
  if (base === 'mix.lock') return 'Mix Lockfile';
  if (base === '.credo.exs') return 'Credo Config';
  if (/^(config|runtime|prod|dev|test)\.exs$/.test(base)) return 'Phoenix / OTP Config';
  if (/defmodule\s+\S+\.MixProject\b/.test(text) || /def\s+project\b/.test(text)) return 'Mix Project';
  if (/^\s*%\{\s*\n?\s*"[^"]+":\s*\{:(hex|git)\b/m.test(text)) return 'Mix Lockfile';
  if (/import\s+Config\b|use\s+Mix\.Config\b|config\s+:/.test(text)) return 'Phoenix / OTP Config';
  return 'Elixir Config';
}

function lineOfOffset(text, idx) {
  let n = 1;
  for (let i = 0; i < idx && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) n += 1;
  }
  return n;
}

function addFinding(findings, targetRow, { line, severity, rule, target, message }) {
  const f = { line: line || 1, severity, rule, target, message };
  findings.push(f);
  if (targetRow) {
    targetRow.findings.push(f);
    if (severity === 'error') targetRow.errorCount += 1;
    else targetRow.warningCount += 1;
    targetRow.risk = targetRow.errorCount > 0 ? 'error' : 'warning';
    targetRow.security = targetRow.errorCount > 0 ? 'error' : 'warning';
  }
}

function parseMixExs(text) {
  const rows = [];
  const packageItems = [];
  const aliasItems = [];
  const hygieneItems = [];
  const findings = [];
  const lines = text.split(/\r?\n/);

  const pushRow = (r) => {
    const row = {
      index: rows.length + 1,
      line: r.line || 1,
      name: r.name || '',
      scope: r.scope || 'project',
      kind: r.kind || 'setting',
      value: r.value || '',
      badge: r.badge || 'SET',
      security: 'ok',
      risk: 'ok',
      errorCount: 0,
      warningCount: 0,
      raw: r.raw || '',
      findings: [],
      attrs: r.attrs || {},
    };
    rows.push(row);
    return row;
  };

  // App, version, elixir requirement
  const appM = /\bapp:\s*:([a-zA-Z0-9_]+)/.exec(text);
  if (appM) {
    const ln = lineOfOffset(text, appM.index);
    pushRow({ line: ln, name: 'app', scope: 'project', kind: 'setting', badge: 'APP', value: `:${appM[1]}`, raw: lines[ln - 1] || appM[0], attrs: { app: appM[1] } });
  }
  const verM = /\bversion:\s*"([^"]+)"/.exec(text);
  if (verM) {
    const ln = lineOfOffset(text, verM.index);
    pushRow({ line: ln, name: 'version', scope: 'project', kind: 'setting', badge: 'VER', value: verM[1], raw: lines[ln - 1] || verM[0], attrs: { version: verM[1] } });
  }
  const elixM = /\belixir:\s*"([^"]+)"/.exec(text);
  if (elixM) {
    const ln = lineOfOffset(text, elixM.index);
    const row = pushRow({ line: ln, name: 'elixir', scope: 'project', kind: 'setting', badge: 'ELIXIR', value: elixM[1], raw: lines[ln - 1] || elixM[0], attrs: { requirement: elixM[1] } });
    const oldM = /1\.(\d+)/.exec(elixM[1]);
    if (oldM && Number(oldM[1]) < 14) {
      addFinding(findings, row, { line: ln, severity: 'warning', rule: 'elixir.old-version', target: 'elixir', message: `Elixir constraint "${elixM[1]}" targets an older runtime (< 1.14).` });
    }
    hygieneItems.push({ line: ln, check: 'elixir-version', target: elixM[1], status: row.risk, detail: row.findings[0] ? row.findings[0].message : 'Modern Elixir version constraint.' });
  } else {
    const row = pushRow({ line: 1, name: 'elixir', scope: 'project', kind: 'hygiene', badge: 'HYGIENE', value: 'missing', raw: 'elixir: not set', attrs: {} });
    addFinding(findings, row, { line: 1, severity: 'warning', rule: 'elixir.missing-version', target: 'mix.exs', message: 'Missing elixir version constraint in project/0.' });
    hygieneItems.push({ line: 1, check: 'elixir-version', target: 'mix.exs', status: 'warning', detail: 'No elixir: version requirement specified.' });
  }

  // extra_applications
  const extraM = /extra_applications:\s*\[([^\]]+)\]/s.exec(text);
  if (extraM) {
    const ln = lineOfOffset(text, extraM.index);
    const apps = extraM[1].match(/:[a-zA-Z0-9_]+/g) || [];
    for (const a of apps) {
      pushRow({ line: ln, name: a, scope: 'application', kind: 'alias', badge: 'OTP', value: 'extra_application', raw: lines[ln - 1] || extraM[0], attrs: { otpApp: a } });
      aliasItems.push({ line: ln, group: 'extra_applications', name: a, target: 'OTP runtime', status: 'ok', detail: 'Included in extra_applications.' });
    }
  }

  // deps/0 entries: {:name, "~> 1.7", ...} or {:name, git: "...", ...}
  const depRe = /\{\s*:([a-zA-Z0-9_]+)\s*,\s*([^}\n]+)\}/g;
  let dm;
  while ((dm = depRe.exec(text)) !== null) {
    const depName = dm[1];
    const specRaw = dm[2].trim();
    // Skip non-dependency tuples like {:ok, ...} or {:error, ...}
    if (/^(ok|error|noreply|reply|stop|halt)$/.test(depName)) continue;
    const isDep = /^"[^"]*"/.test(specRaw) || /\b(git|github|path|hex|only|runtime|override|optional|branch|tag|ref):/.test(specRaw);
    if (!isDep) continue;
    const ln = lineOfOffset(text, dm.index);
    const verMatch = /^"([^"]+)"/.exec(specRaw);
    const version = verMatch ? verMatch[1] : (/\bpath:\s*"([^"]+)"/.exec(specRaw) ? 'path' : (/\b(git|github):/.test(specRaw) ? 'git' : 'custom'));
    const onlyM = /\bonly:\s*(\[[^\]]+\]|:[a-zA-Z0-9_]+)/.exec(specRaw);
    const scope = onlyM ? onlyM[1].replace(/\s+/g, '') : 'all';
    const gitUrlM = /\bgit:\s*"([^"]+)"/.exec(specRaw);
    const githubM = /\bgithub:\s*"([^"]+)"/.exec(specRaw);
    const branchM = /\bbranch:\s*"([^"]+)"/.exec(specRaw);
    const hasRefOrTag = /\b(ref|tag):\s*"[^"]+"/.test(specRaw);
    const hasOverride = /\boverride:\s*true\b/.test(specRaw);
    const pathM = /\bpath:\s*"([^"]+)"/.exec(specRaw);
    const source = gitUrlM ? gitUrlM[1] : (githubM ? `github:${githubM[1]}` : (pathM ? `path:${pathM[1]}` : 'hex'));

    const row = pushRow({
      line: ln,
      name: depName,
      scope,
      kind: 'package',
      badge: 'HEX',
      value: `${version}${source !== 'hex' ? ` (${source})` : ''}`,
      raw: lines[ln - 1] || dm[0],
      attrs: { package: depName, version, scope, source, override: hasOverride },
    });

    if (gitUrlM && /^http:\/\//i.test(gitUrlM[1])) {
      addFinding(findings, row, { line: ln, severity: 'error', rule: 'mix.http-git-source', target: depName, message: `Dependency "${depName}" uses insecure http:// git URL (${gitUrlM[1]}).` });
      hygieneItems.push({ line: ln, check: 'http-git-source', target: depName, status: 'error', detail: `Insecure git URL: ${gitUrlM[1]}` });
    }
    if ((gitUrlM || githubM) && !hasRefOrTag) {
      const br = branchM ? branchM[1] : 'default branch';
      addFinding(findings, row, { line: ln, severity: 'warning', rule: 'mix.unpinned-git-dep', target: depName, message: `Git dependency "${depName}" tracks "${br}" without a pinned tag: or ref:.` });
      hygieneItems.push({ line: ln, check: 'unpinned-git-dep', target: depName, status: 'warning', detail: `Tracks ${br} without ref:/tag:.` });
    }
    if (verMatch && /^>=\s*0\.0\.0$/.test(verMatch[1].trim())) {
      addFinding(findings, row, { line: ln, severity: 'warning', rule: 'mix.wildcard-version', target: depName, message: `Dependency "${depName}" uses unpinned constraint "${verMatch[1]}".` });
    }
    if (hasOverride) {
      addFinding(findings, row, { line: ln, severity: 'warning', rule: 'mix.dep-override', target: depName, message: `Dependency "${depName}" sets override: true; verify transitive version compatibility.` });
      hygieneItems.push({ line: ln, check: 'dep-override', target: depName, status: 'warning', detail: 'Uses override: true.' });
    }
    if (pathM) {
      addFinding(findings, row, { line: ln, severity: 'warning', rule: 'mix.local-path-dep', target: depName, message: `Dependency "${depName}" points to local path "${pathM[1]}".` });
    }

    packageItems.push({
      line: ln,
      scope,
      name: depName,
      version,
      source,
      status: row.risk,
      detail: row.findings.length ? row.findings.map((f) => f.message).join(' ') : 'Pinned Hex dependency.',
    });
  }

  // Mix aliases
  const aliasBlockM = /defp?\s+aliases\b[\s\S]*?\[([\s\S]*?)\]\s*end/.exec(text);
  if (aliasBlockM) {
    const blockStart = aliasBlockM.index + aliasBlockM[0].indexOf('[');
    const body = aliasBlockM[1];
    const aliasRe = /(?:"([^"]+)"|([a-zA-Z0-9_.]+))\s*:\s*(\[[^\]]+\]|"[^"]+")/g;
    let am;
    while ((am = aliasRe.exec(body)) !== null) {
      const aName = am[1] || am[2];
      const aTarget = am[3].replace(/\s+/g, ' ').trim();
      const ln = lineOfOffset(text, blockStart + am.index);
      pushRow({ line: ln, name: aName, scope: 'aliases', kind: 'alias', badge: 'ALIAS', value: aTarget, raw: lines[ln - 1] || am[0], attrs: { alias: aName, commands: aTarget } });
      aliasItems.push({ line: ln, group: 'mix alias', name: aName, target: aTarget, status: 'ok', detail: 'Mix task alias.' });
    }
  }

  return { rows, packageItems, aliasItems, hygieneItems, findings };
}

function parseMixLock(text) {
  const rows = [];
  const packageItems = [];
  const aliasItems = [];
  const hygieneItems = [];
  const findings = [];
  const lines = text.split(/\r?\n/);

  const hexRe = /"([^"]+)":\s*\{:hex,\s*:([a-zA-Z0-9_]+),\s*"([^"]+)",\s*"([a-f0-9]+)"\s*,\s*\[([^\]]*)\]/g;
  let m;
  while ((m = hexRe.exec(text)) !== null) {
    const ln = lineOfOffset(text, m.index);
    const [, pkg, hexName, ver, sha, builders] = m;
    const row = {
      index: rows.length + 1,
      line: ln,
      name: pkg,
      scope: 'hex.lock',
      kind: 'package',
      badge: 'LOCK',
      value: `${ver} (${sha.slice(0, 12)})`,
      security: 'ok',
      risk: 'ok',
      errorCount: 0,
      warningCount: 0,
      raw: lines[ln - 1] || m[0],
      findings: [],
      attrs: { hexName, version: ver, checksum: sha, builders: builders.trim() },
    };
    rows.push(row);
    packageItems.push({ line: ln, scope: 'hex.lock', name: pkg, version: ver, source: `sha256:${sha.slice(0, 10)}`, status: 'ok', detail: `Build tools: ${builders.trim() || 'mix'}` });
  }

  const gitRe = /"([^"]+)":\s*\{:git,\s*"([^"]+)",\s*"([a-f0-9]+)"/g;
  while ((m = gitRe.exec(text)) !== null) {
    const ln = lineOfOffset(text, m.index);
    const [, pkg, url, rev] = m;
    const row = {
      index: rows.length + 1,
      line: ln,
      name: pkg,
      scope: 'git.lock',
      kind: 'package',
      badge: 'GIT',
      value: `${rev.slice(0, 10)} (${url})`,
      security: 'ok',
      risk: 'ok',
      errorCount: 0,
      warningCount: 0,
      raw: lines[ln - 1] || m[0],
      findings: [],
      attrs: { url, revision: rev },
    };
    if (/^http:\/\//i.test(url)) {
      addFinding(findings, row, { line: ln, severity: 'error', rule: 'mixlock.http-git', target: pkg, message: `Locked git dependency "${pkg}" uses insecure http:// URL.` });
      hygieneItems.push({ line: ln, check: 'http-git', target: pkg, status: 'error', detail: url });
    }
    rows.push(row);
    packageItems.push({ line: ln, scope: 'git.lock', name: pkg, version: rev.slice(0, 10), source: url, status: row.risk, detail: row.findings[0] ? row.findings[0].message : 'Locked git revision.' });
  }

  hygieneItems.push({ line: 1, check: 'lockfile-checksums', target: `${packageItems.length} packages`, status: findings.some((f) => f.severity === 'error') ? 'error' : 'ok', detail: `Parsed ${packageItems.length} locked Elixir packages.` });
  return { rows, packageItems, aliasItems, hygieneItems, findings };
}

function parseConfigExs(text, fileName) {
  const rows = [];
  const packageItems = [];
  const aliasItems = [];
  const hygieneItems = [];
  const findings = [];
  const lines = text.split(/\r?\n/);
  const isProd = /prod\.exs$/i.test(String(fileName || ''));

  const pushRow = (r) => {
    const row = {
      index: rows.length + 1,
      line: r.line || 1,
      name: r.name || '',
      scope: r.scope || 'config',
      kind: r.kind || 'setting',
      value: r.value || '',
      badge: r.badge || 'CFG',
      security: 'ok',
      risk: 'ok',
      errorCount: 0,
      warningCount: 0,
      raw: r.raw || '',
      findings: [],
      attrs: r.attrs || {},
    };
    rows.push(row);
    return row;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const ln = i + 1;

    const cfgM = /^config\s+:([a-zA-Z0-9_]+)(?:\s*,\s*([A-Z][a-zA-Z0-9_.]+))?/.exec(trimmed);
    if (cfgM) {
      const target = cfgM[2] ? `:${cfgM[1]}, ${cfgM[2]}` : `:${cfgM[1]}`;
      pushRow({ line: ln, name: target, scope: cfgM[1], kind: 'alias', badge: 'CFG', value: trimmed.slice(0, 96), raw, attrs: { app: cfgM[1], module: cfgM[2] || '' } });
      aliasItems.push({ line: ln, group: 'config', name: target, target: fileName || 'config.exs', status: 'ok', detail: 'OTP application configuration block.' });
    }

    // Secret key base / password / api_key hardcoded
    const secM = /\b(secret_key_base|password|signing_salt|api_key|token)\s*:\s*"([^"]{8,})"/.exec(trimmed);
    if (secM && !/System\.get_env|System\.fetch_env|PLACEHOLDER|CHANGE_ME|example/i.test(trimmed)) {
      const row = pushRow({ line: ln, name: secM[1], scope: 'security', kind: 'hygiene', badge: 'SECRET', value: '[redacted literal]', raw, attrs: { key: secM[1] } });
      addFinding(findings, row, { line: ln, severity: 'error', rule: 'phoenix.hardcoded-secret', target: secM[1], message: `Hardcoded "${secM[1]}" literal found; use System.fetch_env!/1 in runtime.exs instead.` });
      hygieneItems.push({ line: ln, check: 'hardcoded-secret', target: secM[1], status: 'error', detail: 'Hardcoded credential or signing secret.' });
    }

    if (/\bcheck_origin:\s*false\b/.test(trimmed)) {
      const row = pushRow({ line: ln, name: 'check_origin', scope: 'endpoint', kind: 'hygiene', badge: 'SEC', value: 'false', raw, attrs: { check_origin: false } });
      addFinding(findings, row, { line: ln, severity: isProd ? 'error' : 'warning', rule: 'phoenix.check-origin-disabled', target: 'check_origin', message: 'Phoenix Endpoint sets check_origin: false, weakening WebSocket CSRF protection.' });
      hygieneItems.push({ line: ln, check: 'check_origin', target: 'Endpoint', status: row.risk, detail: 'check_origin is disabled.' });
    }

    if (/\bdebug_errors:\s*true\b/.test(trimmed) && isProd) {
      const row = pushRow({ line: ln, name: 'debug_errors', scope: 'endpoint', kind: 'hygiene', badge: 'SEC', value: 'true', raw, attrs: { debug_errors: true } });
      addFinding(findings, row, { line: ln, severity: 'error', rule: 'phoenix.prod-debug-errors', target: 'debug_errors', message: 'debug_errors: true is enabled in prod.exs and leaks stack traces.' });
      hygieneItems.push({ line: ln, check: 'debug_errors', target: 'prod.exs', status: 'error', detail: 'debug_errors enabled in production.' });
    }

    if (/\bssl:\s*false\b/.test(trimmed)) {
      const row = pushRow({ line: ln, name: 'ssl', scope: 'repo', kind: 'hygiene', badge: 'TLS', value: 'false', raw, attrs: { ssl: false } });
      addFinding(findings, row, { line: ln, severity: 'warning', rule: 'ecto.ssl-disabled', target: 'ssl', message: 'Ecto Repo disables TLS with ssl: false.' });
      hygieneItems.push({ line: ln, check: 'ecto-ssl', target: 'Repo', status: 'warning', detail: 'TLS disabled on database connection.' });
    }

    const envM = /System\.(?:get_env|fetch_env!?)\(\s*"([^"]+)"/.exec(trimmed);
    if (envM) {
      pushRow({ line: ln, name: envM[1], scope: 'env', kind: 'setting', badge: 'ENV', value: trimmed.slice(0, 96), raw, attrs: { envVar: envM[1] } });
    }

    const strictM = /\bstrict:\s*(true|false)\b/.exec(trimmed);
    if (strictM) {
      pushRow({ line: ln, name: 'strict', scope: 'credo', kind: 'setting', badge: 'CREDO', value: strictM[1], raw, attrs: { strict: strictM[1] === 'true' } });
    }
  }

  return { rows, packageItems, aliasItems, hygieneItems, findings };
}

function parseElixirConfig(input, fileName = 'mix.exs') {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
  if (!text.trim()) throw new Error(`File "${fileName}" is empty.`);
  const format = detectFormat(fileName, text);
  const totalLines = text.split(/\r?\n/).length;

  let res;
  if (format === 'Mix Project') res = parseMixExs(text);
  else if (format === 'Mix Lockfile') res = parseMixLock(text);
  else res = parseConfigExs(text, fileName);

  const findingErrors = res.findings.filter((f) => f.severity === 'error').length;
  const findingWarnings = res.findings.filter((f) => f.severity === 'warning').length;

  return {
    meta: { format, fileName },
    totalLines,
    rows: res.rows,
    packageItems: res.packageItems,
    aliasItems: res.aliasItems,
    hygieneItems: res.hygieneItems,
    findings: res.findings,
    stats: {
      rowCount: res.rows.length,
      packageCount: res.packageItems.length,
      aliasCount: res.aliasItems.length,
      hygieneCount: res.hygieneItems.length,
      findingErrors,
      findingWarnings,
    },
  };
}

function buildAuditMarkdown(entries) {
  const out = ['# Elixir & Phoenix Security Hygiene Audit', ''];
  let totalErrors = 0;
  let totalWarnings = 0;
  for (const e of entries) {
    totalErrors += e.parsed.stats.findingErrors;
    totalWarnings += e.parsed.stats.findingWarnings;
  }
  out.push(`- **Files scanned:** ${entries.length}`);
  out.push(`- **Errors:** ${totalErrors}`);
  out.push(`- **Warnings:** ${totalWarnings}`, '');
  for (const e of entries) {
    const p = e.parsed;
    out.push(`## ${e.fileName} (${p.meta.format})`, '');
    out.push(`- Entries: ${p.stats.rowCount} | Packages: ${p.stats.packageCount} | Aliases & OTP: ${p.stats.aliasCount} | Errors: ${p.stats.findingErrors} | Warnings: ${p.stats.findingWarnings}`, '');
    if (p.findings.length) {
      out.push('| Line | Severity | Rule | Target | Message |', '| ---: | --- | --- | --- | --- |');
      for (const f of p.findings) {
        out.push(`| ${f.line} | ${f.severity.toUpperCase()} | \`${f.rule}\` | \`${f.target}\` | ${f.message.replace(/\|/g, '\\|')} |`);
      }
      out.push('');
    } else {
      out.push('No static findings.', '');
    }
  }
  return out.join('\n');
}

function buildDiffMarkdown(leftName, left, rightName, right) {
  const out = [`# Elixir Config Diff: ${leftName} vs ${rightName}`, ''];
  out.push('| Metric | ' + leftName + ' | ' + rightName + ' |', '| --- | ---: | ---: |');
  out.push(`| Format | ${left.meta.format} | ${right.meta.format} |`);
  out.push(`| Entries | ${left.stats.rowCount} | ${right.stats.rowCount} |`);
  out.push(`| Packages | ${left.stats.packageCount} | ${right.stats.packageCount} |`);
  out.push(`| Errors | ${left.stats.findingErrors} | ${right.stats.findingErrors} |`);
  out.push(`| Warnings | ${left.stats.findingWarnings} | ${right.stats.findingWarnings} |`, '');

  const lMap = new Map(left.packageItems.map((p) => [p.name, p.version]));
  const rMap = new Map(right.packageItems.map((p) => [p.name, p.version]));
  const allNames = Array.from(new Set([...lMap.keys(), ...rMap.keys()])).sort();
  out.push('## Package Differences', '', '| Package | Left | Right | Status |', '| --- | --- | --- | --- |');
  let changes = 0;
  for (const n of allNames) {
    const lv = lMap.get(n) || '-';
    const rv = rMap.get(n) || '-';
    if (lv !== rv) {
      const st = lv === '-' ? 'added' : rv === '-' ? 'removed' : 'changed';
      out.push(`| \`${n}\` | \`${lv}\` | \`${rv}\` | ${st} |`);
      changes += 1;
    }
  }
  if (!changes) out.push('| (none) | - | - | identical |');
  return out.join('\n') + '\n';
}

function csvEsc(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildInventoryCsv(parsed) {
  const lines = ['line,kind,scope,name,value,status'];
  for (const r of parsed.rows) {
    lines.push([r.line, r.kind, r.scope, r.name, r.value, r.risk].map(csvEsc).join(','));
  }
  return lines.join('\n') + '\n';
}

function buildInventoryMarkdown(parsed, fileName) {
  const out = [`# Elixir Config Inventory: ${fileName}`, ''];
  out.push(`- **Format:** ${parsed.meta.format}`);
  out.push(`- **Total entries:** ${parsed.stats.rowCount}`);
  out.push(`- **Packages:** ${parsed.stats.packageCount}`);
  out.push(`- **Errors / Warnings:** ${parsed.stats.findingErrors} / ${parsed.stats.findingWarnings}`, '');
  out.push('| Line | Kind | Scope | Name | Value | Status |', '| ---: | --- | --- | --- | --- | --- |');
  for (const r of parsed.rows) {
    out.push(`| ${r.line} | ${r.kind} | \`${r.scope}\` | \`${r.name}\` | \`${String(r.value).replace(/\|/g, '\\|')}\` | ${r.risk} |`);
  }
  return out.join('\n') + '\n';
}

module.exports = {
  parseElixirConfig,
  detectFormat,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryCsv,
  buildInventoryMarkdown,
};
