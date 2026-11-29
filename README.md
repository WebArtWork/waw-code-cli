# wawCode

A coding agent that knows the Web Art Work and IT Kamianets frameworks: the Angular 22 `@wawjs/ngx-*`
packages and templates, the WAW backend, the IT Kamianets 3D Engine for Unity, the AI framework and the
chain framework. It works in your checkout from the terminal, reads each repository's `AGENTS.md` before
it edits, and asks before it changes a file or runs a command.

Built on the [IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP): `ai-core`,
`ai-anthropic` (Claude, the default), `ai-ollama` (local models) and `ai-workspace` (files and commands).

> Status: **0.1.0**. Works end to end with a scripted model in the tests. Not yet tried with a real model
> on real tasks. Not published to npm.

## Install

```bash
git clone https://github.com/WebArtWork/waw-code-cli
cd waw-code-cli
npm install
npm link        # makes the waw-code command available
```

Claude needs credentials on this computer: `ANTHROPIC_API_KEY`, or the Anthropic CLI's `ant auth login`.

## Use it

```text
cd path/to/a/repository-or-workspace
waw-code                     chat
waw-code "fix the failing build in ngx-horeca"   one task
waw-code --serve             the HTTP API for the wawCode app (port 53012, this computer only)
waw-code --setup             check the model provider
```

- It works only inside the folder you start it in.
- Reading and searching run freely; writing, editing, deleting and commands ask first (answer `a` to allow
  a tool for the rest of the session).
- Sessions are kept in `~/.waw-code/sessions`.
- The [wawCode app](https://github.com/WebArtWork/waw-code-app) is a web client for `waw-code --serve`:
  paste the address and token it prints. The API allows `http://localhost:4200` (the app in
  development); add other app origins with `WAW_CODE_CORS_ORIGINS=https://example.com,...`.
- `WAW_CODE_MODEL=claude-sonnet-5-5` picks another Claude model; `WAW_CODE_PROVIDER=ollama` runs a local
  coding model through Ollama instead (`WAW_CODE_MODEL` then names the Ollama model).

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

## License

MIT
