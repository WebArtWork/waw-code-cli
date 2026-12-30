# Agent Guide: wawCode (waw-code-cli)

wawCode is an agent package of the IT Kamianets AI Framework (AI ITKP): a coding agent for the Web Art
Work and IT Kamianets frameworks. It was started from the `ai-constructor-cli` starter, so its history
begins with the starter's commits.

- Framework docs: https://ai.itkamianets.com
- Repository: https://github.com/WebArtWork/waw-code-cli

Status: on npm as `@wawjs/waw-code` (the version is in `package.json`). The flags follow the CLI Agent starter (`--serve --port --home
--workspaces --token-file --no-setup`), so `ai-server` on wawServer starts it. Works end to end with a scripted
model (tests) and on small real tasks with a local `qwen3.5:4b`. Local models only (owner decision, 2026-12-28): subscriptions such as
Claude and Codex are accounts of `waw-code-device`, and there is no API key provider.

## Layout

| Path | Contents |
|---|---|
| `src/config.ts` | Name, version, `WAW_CODE` environment prefix, port 53012, CORS origins, workspace limits. |
| `src/agent.ts` | `makeProvider()` / `defaultProvider()` (Ollama; `src/models.ts` prefers a downloaded waw LLM when no model is chosen, and adds the notes about the weaknesses of a waw LLM Qwen version, which come with the installed model from `waw-llm-qwen`), `buildAgent({ home, cwd, workspaces })` with sessions and projects on disk. |
| `src/options.ts`, `src/token.ts` | The starter's flags and environment, and the API token kept in `<home>/token`. |
| `src/shell.ts` | `shell.run` of `ai-workspace` with the running done here: Stop and the timeout end the whole process tree (`taskkill /T` on Windows, the command's own process group elsewhere, also on Ctrl+C), cmd.exe answers in UTF-8, no keyboard input, and the start and the end of a long output are kept. |
| `src/files.ts` | Wraps the files tools of `ai-workspace`: missing files said in words, windows-1251 and UTF-16 files are read and not edited, no text is written into a document or a binary file, and an edit that copied the line numbers of `files.read` still works. |
| `src/context.ts` | Keeps a conversation inside a local model's context: older tool answers are shortened, then the oldest turns are left out, then the texts of earlier calls in the same turn, and at last those calls become one line each, only in what the model reads. Ollama refuses a longer prompt. |
| `src/tools.ts` | `workspaceTools` from `ai-workspace`, in each session's folder (its project's folder, or where wawCode runs), and `githubTools()`. `toolsFor(provider)` gives a local model the git tools, `github.clone` and only `github.repos`, `github.file`, `github.commits` (prompt size); `WAW_CODE_TOOLS=github` gives it all nine. |
| `src/github.ts` | Read-only GitHub tools (`github.repos`, `github.file`, `github.commits`, `github.issues`, `github.branches`, `github.compare`, `github.prs`, `github.runs`, `github.releases`) over the REST API; optional `GITHUB_TOKEN` or `WAW_CODE_GITHUB_TOKEN`. Only `network` access, never writes. |
| `src/git.ts` | `git.status`, `git.diff`, `git.log` (read), `git.commit`, `git.branch` (write), `git.push` (network, never forces) and `github.clone` (copies a repository into the workspace; token only through the environment). Fixed `git` commands, folders confined to the workspace, no password prompts; `git.commit` refuses Co-Authored-By and the em dash. |
| `src/glob.ts`, `src/web.ts` | `files.glob` (find paths by pattern, skips node_modules and the like) and `web.fetch` (read one http(s) page as text; refuses localhost and private networks, also behind a redirect or a DNS name; `network` access, read-only). |
| `src/plan.ts` | `plan.set`, `plan.done`, `plan.show`: small steps with files and a check. `PlanStore` watches the tool results (through `withWorkReport`), so a step with a check closes only when that command passed after the last change (a command that may have changed files counts as one), or as "not verified" with a reason. Saved in `<home>/plans/<session>.json`. |
| `src/attachments.ts` | What the person attaches in the app: the message ends with an `<attached>` block of full paths (folder, file, image). Attaching opens exactly those paths to the file, git and command tools (`openToAttachments`); only blocks in the person's own messages count. The provider reads the block as instructions. |
| `src/documents.ts`, `src/image.ts` | `files.read` gives the text of PDF (with `unpdf`, loaded only then), docx, xlsx, pptx, odt, ods, odp (own zip reader) and rtf. Scanned PDFs and the old doc, xls and ppt are refused with the reason. `image.look` asks a model that sees: the session's model or another downloaded one with the `vision` capability. |
| `src/report.ts` | The work report: `withWorkReport()` wraps `agent.send`, so every turn that changed files or ran commands ends with a block made from the tool results (failed commands first, files, exit codes, commits, refused actions). The code writes it, not the model, and `withoutReports()` keeps earlier reports out of what the model reads, so it does not imitate them. Files changed by a shell command are not listed. |
| `src/projects.ts` | `projects.status`: branch, changes, ahead or behind, last commit and tag of every git repository in a folder, with fixed read-only `git` commands and no fetch. `project.inspect`: one project before editing (root, branch, remote without credentials, package manager, build and test scripts, `@wawjs` packages, the `AGENTS.md` files to read). |
| `src/exam.ts`, `exam/` | `--exam`: ten small tasks with a known right answer, each in a temporary folder of its own, and the comparison with the last result. `exam/README.md` says how a task looks. Not shipped to npm. |
| `src/cli.ts` | The `waw-code` command: chat, one task, `--sessions`, `--projects`, `--serve` (port 53012), `--setup`, `--new-token`. |
| `scripts/release.mjs` | Publishes `./` with provenance and tags `@wawjs/waw-code@<version>`; run only by the Release workflow. |
| `prompts/system.md` | Who wawCode is and how it works on code. |
| `rules/` | `writing`, `git-and-releases`, `safety`: the owner's conventions. |
| `skills/<name>/SKILL.md` | One skill per area: `app-framework` and `ngx-angular`, `rest-api` and `waw-backend`, `ai-framework`, `unity-3d-engine`, `chain-framework`, plus `workspace-map` and `project-management`. At most 5,500 characters each (tested): a local model has little context. |
| `test/` | Markdown header checks; `agent.test.js` runs a full coding task with a scripted model in a temp folder. |

## Keeping its knowledge true

The skills summarize the guides of the frameworks workspace (`app/AGENTS.md`, `ngx/AGENTS.md`, `api/AGENTS.md`, `api/it.webart.work/AGENTS.md`,
`3d/3d.itkamianets.com/README.md`, `ai/roadmap.md`, `chain/roadmap.md`). When those guides change in a way
that matters (versions, commands, ownership, release rules), update the matching skill. Skills point to
the guides for detail instead of copying them. The page https://code.webart.work/frameworks (`src/app/pages/frameworks/` of
`waw-code-app`) tells people what the App, API and AI skills hold: change it with them.

## Rules

- Framework packages come from npm as `@wawjs/<repo>` (source in `IT-Kamianets/<repo>`); update one with
  `npm install @wawjs/<repo>@latest`. A fix that other agents need goes into the framework package,
  not here.
- Published to npm as `@wawjs/waw-code` only from pull requests, the way `WebArtWork/ngx-packages` does it (see
  "Pull requests and releases"). Keep the flags in step with `ai-constructor-cli`: `ai-server` relies on them.
  The version in the code is read from `package.json`.
- Our own `@wawjs/*` packages are `dependencies` with `^` ranges; Changesets raises them
  (`updateInternalDependencies: "minor"`), never by hand.
- Never use the em dash in any text. Commit messages carry no Co-Authored-By or other AI attribution.

## Pull requests and releases (agents open them)

Follow `CONTRIBUTING.md`. The owner reviews and merges; agents never merge a pull request, never merge the release
pull request and never tag, publish or create a GitHub release by hand.

1. `git switch master && git pull`, then `git switch -c <type>/<topic>` (`fix/`, `feat/`, `docs/`, `chore/`).
2. Make the change with its tests and docs; run `npm test`.
3. Write the changeset by hand as `.changeset/<topic>.md` (`'@wawjs/waw-code': patch|minor` and one or two
   sentences for the people who use wawCode). `src/`, `prompts/`, `rules/`, `skills/`, `package.json`,
   `README.md` and `LICENSE` ship; a change to them needs a changeset, or an empty one (`npx changeset --empty`)
   when it ships nothing for users. CI, tests and repository docs need none.
4. Commit in conventional style with a plain message, push the branch, and open the pull request with
   `gh pr create --base master` and a body that follows `.github/PULL_REQUEST_TEMPLATE.md`.
5. Watch CI and fix failures on the branch. The Changeset job fails when shipped files changed without a
   changeset; the Preview job publishes a pkg.pr.new build (never commit its URL).
6. After the owner merges, the Release workflow opens or updates "chore(release): publish". Check its version bump
   and `CHANGELOG.md` entry and tell the owner; merging it releases.

How a release works: `.github/workflows/release.yml` runs `changesets/action` with `scripts/release.mjs` as the
publish script. It builds, publishes `./` when the version is not on npm yet with `npm publish --provenance`
(trusted publishing over OIDC, no npm token in the repository), creates the tag `@wawjs/waw-code@<version>` and
writes it to `CHANGESETS_OUTPUT`; the action pushes the tag and creates the GitHub release from `CHANGELOG.md`.
`npm run release:dry-run` shows what would be published. The package's trusted publisher on npmjs.com is
`WebArtWork/waw-code-cli` with `release.yml`.

## Next steps

- Try it on real tasks with waw LLM Qwen; add rules for what it gets wrong.
- Optional tools: `ai-unity` for Unity scene work, a webart-work backlog integration.
