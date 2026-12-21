# wawCode

A coding agent that knows the Web Art Work and IT Kamianets frameworks: the Angular 22 `@wawjs/ngx-*`
packages and templates, the WAW backend, the IT Kamianets 3D Engine for Unity, the AI framework and the
chain framework. It works in your checkout from the terminal, reads each repository's `AGENTS.md` before
it edits, and asks before it changes a file or runs a command.

Built on the [IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP): `ai-core`,
`ai-anthropic` (Claude, the default), `ai-ollama` (local models) and `ai-workspace` (files and commands).

> Status: **0.2.0**. Works end to end with a scripted model in the tests. Not yet tried with a real model
> on real tasks. On npm as `@wawjs/waw-code`.

## Install

Node.js 24 or newer:

```bash
npm install -g @wawjs/waw-code
```

On a server, [wawServer](https://github.com/WebArtWork/waw-server) installs it for you: `ai-server add waw-code`.

Claude needs credentials on this computer: `ANTHROPIC_API_KEY`, or the Anthropic CLI's `ant auth login`.

## Use it

```text
cd path/to/a/repository-or-workspace
waw-code                     chat (/help lists the chat commands: sessions, projects, resume, move)
waw-code "fix the failing build in ngx-horeca"   one task
waw-code --sessions          list sessions; --projects lists projects
waw-code --serve             the HTTP API for the wawCode app (port 53012, this computer only)
waw-code --setup             check the model provider
waw-code --help              every flag
```

- It works only inside the folder you start it in.
- Reading and searching run freely; writing, editing, deleting and commands ask first (answer `a` to allow
  a tool for the rest of the session).
- Sessions and projects are kept in `~/.waw-code` (`--home` picks another folder). The terminal and the
  apps see the same ones.
- On a server, `--workspaces <folder>` gives every project its own folder under that root, and its sessions
  work there. The flags are the same as for every agent from the CLI Agent starter, so `ai-server` starts
  wawCode like the others.
- The [wawCode app](https://github.com/WebArtWork/waw-code-app) is a web client for `waw-code --serve`:
  paste the address and token it prints. The API allows `http://localhost:4200` (the app in
  development); add other app origins with `WAW_CODE_CORS_ORIGINS=https://example.com,...`.
- `WAW_CODE_MODEL=claude-sonnet-5-5` picks another Claude model; `WAW_CODE_PROVIDER=ollama` runs a local
  coding model through Ollama instead (`WAW_CODE_MODEL` then names the Ollama model). A local model
  does not think before it answers (`WAW_CODE_THINK=on` turns it on; a few models, such as qwen3:4b, think anyway). The context is 12288 tokens (`WAW_CODE_CTX` changes it): a bigger one slows a model on a small video card. A large task is split into small steps with `plan.set` and `plan.done`, done one at a time; a step with a check closes only after that command passed
  and gets the files, commands and projects tools only, because every tool costs tokens on every request;
  `WAW_CODE_TOOLS=github` adds the GitHub tools.

## What it knows

| Skill | Covers |
|---|---|
| `workspace-map` | The five framework families, where each guide and roadmap is, shared conventions. |
| `ngx-angular` | Angular 22 style, ownership between apps and packages, the package fix workflow, validation per repo. |
| `waw-backend` | How WAW loads modules, collections, CRUD routes, the it.webart.work modules, secrets. |
| `unity-3d-engine` | Engine layers and packages, UPM layout, the Temnorid games, Assetra, driving a Unity Editor. |
| `ai-framework` | AI ITKP layers, packages, tools and tests, how packages depend on each other. |
| `chain-framework` | Chain repositories in WSL, the Cosmos SDK stack, checks and known traps. |

Rules: no em dash in any text, Ukrainian translations for new strings, no commits or pushes unless asked
(and never AI attribution), no publishing or version bumps, no secrets, no live backend or worker runs.

## Development

```bash
npm test     # builds, checks every Markdown header, runs wawCode with a scripted model in a temp folder
npm start    # build and chat
```

Improve wawCode by editing `prompts/`, `rules/` and `skills/`: add a rule when it gets something wrong,
and keep each skill about one framework.

Releases come only from pull requests: each one that changes what ships adds a changeset, and merging the
"chore(release): publish" pull request publishes to npm. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
