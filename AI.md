# AI usage guide for @wawjs/waw-code

Context for Codex, Claude Code, Cursor and other coding agents that install, start or script `@wawjs/waw-code`
(wawCode, the `waw-code` command).

## What it is

A coding agent CLI for the Web Art Work and IT Kamianets frameworks, built on the IT Kamianets AI Framework
(`@wawjs/ai-core`, `ai-anthropic`, `ai-ollama`, `ai-workspace`). It works in the folder it is started in, reads each
repository's `AGENTS.md` before it edits, and asks before it writes, deletes or runs a command. Node.js 24 or newer.
It has no importable API: use the command.

## Agent instructions

Copy these notes into the project's `AGENTS.md` or `CLAUDE.md`:

```md
- `@wawjs/waw-code` installs the `waw-code` command (`npm install -g @wawjs/waw-code`). Start it from the
  repository or workspace folder it should work in; it never leaves that folder.
- `waw-code` chats, `waw-code "<task>"` runs one task, `waw-code --serve` starts the HTTP API for the wawCode app
  (port 53012, this computer only, bearer token in `<home>/token`), `--sessions` and `--projects` list what is
  kept, `--setup` checks the model provider, `--new-token` replaces the API token, `--help` lists every flag.
- Flags for services (the same as every agent from the CLI Agent starter, so `ai-server` can start it):
  `--port`, `--home <folder>` (default `~/.waw-code`), `--workspaces <folder>` (a folder per project),
  `--cors <origins>`, `--token-file`, `--resume <id>`, `--project <id|name>`, `--no-setup`.
- Environment: `WAW_CODE_PROVIDER` (`anthropic`, the default, or `ollama`), `WAW_CODE_MODEL`, `WAW_CODE_PORT`,
  `WAW_CODE_HOME`, `WAW_CODE_WORKSPACES`, `WAW_CODE_CORS_ORIGINS`, `WAW_CODE_TOKEN`, `WAW_CODE_THINK=on` and
  `WAW_CODE_TOOLS=github` (local models), `GITHUB_TOKEN` or `WAW_CODE_GITHUB_TOKEN` (GitHub tools).
  Claude needs `ANTHROPIC_API_KEY` or the Anthropic CLI login.
- Reading and searching run freely; writing, editing, deleting and commands wait for approval.
- Never print or commit the API token or a provider key.
```

## Tools the model gets

Files and commands from `ai-workspace` (list, read, search, write, edit, delete, run), `files.glob`, `web.fetch`
(http(s) pages as text, local and private addresses refused), `projects.status` (branch, changes, ahead or behind of
every git repository in a folder, no fetch), `git.status`, `git.diff`, `git.log`, `git.commit` (refuses
Co-Authored-By and the em dash), `git.branch`, `git.push` (never forces), `github.clone`, and read-only GitHub tools
(`github.repos`, `file`, `commits`, `issues`, `branches`, `compare`, `prs`, `runs`, `releases`). A local Ollama model
gets the files, commands, git and projects tools, `github.clone` and only `github.repos`, `github.file` and
`github.commits`, because every tool costs tokens on every request.

## Knowledge it carries

`prompts/system.md`, `rules/` (writing, git and releases, safety) and `skills/<name>/SKILL.md` (workspace map, Angular
`ngx`, WAW backend, Unity 3D engine, AI framework, chain framework, project management) ship in the package and are
read by the agent at run time (`skill.read`). Change its behavior by editing those Markdown files, not the source.

## Traps

- It works only inside the folder it was started in. On a server pass `--workspaces <folder>` so each project gets
  its own folder.
- `--serve` listens on this computer only. A browser app needs its origin in `--cors` or `WAW_CODE_CORS_ORIGINS`
  (`http://localhost:4200` and `https://code.webart.work` are allowed by default).
- Sessions and projects live in `--home`; the terminal and the apps share them, so two agents on one home see
  the same sessions.
- Mode flags do not combine (`--serve --sessions` is an error) and take no task text.
- A local model does not think before it answers unless `WAW_CODE_THINK=on`.
- The version printed by `--version` is read from `package.json`; Changesets raises it on release, never by hand.

## Boundaries

- Models and providers: `@wawjs/ai-anthropic`, `@wawjs/ai-ollama`. The agent loop, sessions and tools:
  `@wawjs/ai-core`. Files and commands: `@wawjs/ai-workspace`.
- The web client is the wawCode app; this package is the agent and the CLI only.
