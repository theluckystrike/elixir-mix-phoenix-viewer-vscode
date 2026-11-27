# Elixir Mix & Phoenix Viewer for VS Code

Inspect `mix.exs`, `mix.lock`, `config.exs`, `runtime.exs`, `prod.exs`, `dev.exs` and `.credo.exs` files in VS Code without running `elixir`, `mix` or `iex`. Elixir and Phoenix codebases often accumulate unpinned `branch:` git dependencies, `override: true` Hex conflicts, insecure `http://` git URLs, `check_origin: false` on Phoenix endpoints, `ssl: false` on Ecto repos, or hardcoded `secret_key_base` and database passwords in config files. This extension parses those manifests statically in plain JavaScript with zero network or subprocess calls.

![Elixir Mix & Phoenix Viewer showing Hex dependencies, Mix aliases and security hygiene findings](images/screenshot.png)

## What it opens

- `mix.exs`: OTP app name, version, Elixir version requirement, `deps/0` (Hex packages, git/github/path sources, `only:` env scopes, `override: true`, `runtime: false`), `aliases/0`, `application/0` extra applications, and release definitions.
- `mix.lock`: locked Hex and git packages, exact versions, SHA256 checksums, build tools (`mix`, `rebar3`, `make`), and transitive counts.
- `config.exs`, `runtime.exs`, `prod.exs`, and `dev.exs`: Phoenix Endpoint settings (`secret_key_base`, `check_origin`, `force_ssl`, `debug_errors`), Ecto Repo settings (`url`, `pool_size`, `ssl`), and Logger levels.
- `.credo.exs`: Credo strict mode, enabled and disabled check rules, and max line length.
- Any matching file via the Command Palette or Explorer context menu, with nothing to install and zero cloud or CLI calls.

## The free part

- Summary bar: shows format (`Mix Project`, `Mix Lockfile`, `Phoenix / OTP Config`, or `Credo Config`), line count, total entries, Hex packages, aliases and OTP entries, hygiene checks, and static findings.
- Entries table: lists every Hex dependency, Mix alias, OTP setting, Phoenix config block, or Credo rule with scope, value, and finding status.
- Packages view: compares `deps/0` constraints, `only:` environments, git/path sources, and locked SHA256 checksums on one screen.
- Aliases & OTP view: lists `aliases/0`, `extra_applications`, Phoenix endpoints, and Ecto repos side by side.
- Security Hygiene view: flags hardcoded `secret_key_base` or passwords, `check_origin: false`, `debug_errors: true` in prod, `ssl: false` on Ecto repos, `http://` git sources, unpinned `branch:` deps, and `override: true` entries.

## The Pro tools, with 1 free try

Pro adds the audit, diff and export steps: generate a Markdown security and dependency hygiene audit for one file or a folder, compare two Elixir or Phoenix config files in Markdown, or export Markdown and CSV inventories locally. Your first try of each Pro tool is free. Zovo Pro is USD 19 once, and the team licence is USD 59.

## Why not plain text

Production Phoenix umbrella apps spread dependencies, Mix aliases and endpoint settings across `mix.exs`, `mix.lock`, `config.exs` and `runtime.exs`, making it easy to miss an unpinned git branch, `check_origin: false`, or a real `secret_key_base` committed to `prod.exs`. A local inspector puts the packages, OTP config and static findings in one table.

## More tools by Zovo

See full docs and install options at [vscode.zovo.one/extensions/zovo-elixir-mix-phoenix-viewer/](https://vscode.zovo.one/extensions/zovo-elixir-mix-phoenix-viewer/), browse all Zovo VS Code extensions at [vscode.zovo.one](https://vscode.zovo.one/), or explore [Zovo Pro](https://vscode.zovo.one/pro/).
