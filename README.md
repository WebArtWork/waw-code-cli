# wawCode

A coding agent that knows the Web Art Work and IT Kamianets frameworks: the Angular 22 `@wawjs/ngx-*`
packages and templates, the WAW backend, the IT Kamianets 3D Engine for Unity, the AI framework and the
chain framework. It works in your checkout from the terminal, reads each repository's `AGENTS.md` before
it edits, and asks before it changes a file or runs a command.

Built on the [IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP): `ai-core`,
`ai-ollama` (local models) and `ai-workspace` (files and commands).

> Status: early, on npm as `@wawjs/waw-code`. Every tool is covered by tests, and it is tried on small real
> tasks with a local model (`qwen3.5:4b`).

## Install

Node.js 24 or newer:

```bash
npm install -g @wawjs/waw-code
```

On a server, [wawServer](https://github.com/WebArtWork/waw-server) installs it for you: `ai-server add waw-code`.

wawCode runs on a free local model, so it needs [Ollama](https://ollama.com) and no API key. It uses our
[waw LLM Qwen](https://github.com/WebArtWork/waw-llm-qwen) when one of its five sizes is downloaded (the best one, when there
are several). Without one it uses another downloaded model it knows, such as waw LLM Phi, and only then offers to
download one that fits the computer.

For Claude, Codex or Grok with your own subscription, add an account to your
[wawCode device](https://github.com/WebArtWork/waw-code-device).

`waw-code --setup` checks that it works.

## Use it

```text
cd path/to/a/repository-or-workspace
waw-code                     chat (/help lists the chat commands: sessions, projects, resume, move)
waw-code "fix the failing build in ngx-horeca"   one task
waw-code --sessions          list sessions; --projects lists projects
waw-code --serve             the HTTP API for the wawCode app (port 53012, this computer only)
waw-code --setup             check the model provider
waw-code --exam <folder>     run a set of small tasks and compare with the last time (exam/README.md)
waw-code --help              every flag
```

- It works only inside the folder you start it in, and with the files and folders you attach in the app.
- Reading and searching run freely; writing, editing, deleting and commands ask first (answer `a` to allow
  a tool for the rest of the session).
- Sessions and projects are kept in `~/.waw-code` (`--home` picks another folder). The terminal and the
  apps see the same ones.
- On a server, `--workspaces <folder>` gives every project its own folder under that root, and its sessions
  work there. The flags are the same as for every agent from the CLI Agent starter, so `ai-server` starts
  wawCode like the others.
- The [wawCode app](https://code.webart.work) is a client for `waw-code --serve`: paste the address and token
  it prints. The desktop app installs and starts wawCode by itself. The API allows `http://localhost:4200` (the app in
  development); add other app origins with `WAW_CODE_CORS_ORIGINS=https://example.com,...`.
- `WAW_CODE_MODEL` picks another model of Ollama, for example `qwen3:8b`.

### What to know about local models

- It gets fewer GitHub tools (repositories, files and commits), because every tool costs tokens on every request;
  `WAW_CODE_TOOLS=github` adds the others.
- Its context is 12288 tokens (`WAW_CODE_CTX` changes it): a bigger one slows a model on a small video card. When a
  conversation grows over it, the oldest tool answers are shortened for the model; the saved session keeps them.
- It does not think before it answers (`WAW_CODE_THINK=on` turns it on; a few models, such as qwen3:4b, think anyway).

## What it can do

| Tools | What for |
|---|---|
| Files | Find, search, read, write, edit and delete. Text files in old encodings are read too. |
| Documents and pictures | The text of pdf, docx, xlsx, pptx, odt, ods, odp and rtf; questions about a screenshot or a photo to a model that sees. |
| Commands | Builds, tests and other commands that end by themselves. Stop and the timeout end everything a command started. |
| Git | Status, diff, log, commit, branch, push (never forced) and cloning from GitHub. |
| GitHub | Read only: repositories, files, commits, issues, branches, pull requests, runs and releases. |
| Projects | The state of every repository in a folder, and what to know about one before editing it. |
| Plans | A large task in small steps, each closed only after its check passed. |
| Web | One public page as text. Addresses of this computer and of private networks are refused. |

After a task that changed files or ran commands, a work report made from the real results is added: what failed, what
changed, which commands ran.

## What it knows

| Skill | Covers |
|---|---|
| `workspace-map` | The framework families, where each guide and roadmap is, shared conventions. |
| `app-framework` | App ITKP for Angular, React and Vue: kinds of project, stack, folders, texts, design and checks. |
| `ngx-angular` | Angular 22 style, ownership between apps and packages, the package fix workflow, validation per repo. |
| `rest-api` | API ITKP: addresses, methods, lists, errors, sign-in and security of every REST API. |
| `waw-backend` | How waw loads modules, collections, CRUD routes, the it.webart.work modules, secrets. |
| `unity-3d-engine` | Engine layers and packages, UPM layout, the Temnorid games, Assetra, driving a Unity Editor. |
| `ai-framework` | AI ITKP layers, packages, tools and tests, how packages are released. |
| `chain-framework` | Chain repositories in WSL, the Cosmos SDK stack, checks and known traps. |

Rules: no em dash in any text, Ukrainian translations for new strings, no commits or pushes unless asked
(and never AI attribution), never on `master`: a branch and a pull request, no publishing or version bumps, no secrets, no live backend or worker runs.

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
