# Agent Guide: wawCode (waw-code-cli)

wawCode is an agent package of the IT Kamianets AI Framework (AI ITKP): a coding agent for the Web Art
Work and IT Kamianets frameworks. It was started from the `ai-constructor-cli` starter, so its history
begins with the starter's commits.

- Framework docs: https://ai.itkamianets.com
- Repository: https://github.com/WebArtWork/waw-code-cli

Status: 0.2.0 (0.3.0 is the pending release pull request), on npm as `@wawjs/waw-code`. The flags follow the CLI Agent starter (`--serve --port --home
--workspaces --token-file --no-setup`), so `ai-server` on wawServer starts it. Works end to end with a scripted
model (tests); not yet tried with a real model.

## Layout

| Path | Contents |
|---|---|
| `src/config.ts` | Name, version, `WAW_CODE` environment prefix, port 53012, CORS origins, provider, workspace limits. |
| `src/agent.ts` | `makeProvider()` / `defaultProvider()` (Claude by default, Ollama with `WAW_CODE_PROVIDER=ollama`), `buildAgent({ home, cwd, workspaces })` with sessions and projects on disk. |
| `src/options.ts`, `src/token.ts` | The starter's flags and environment, and the API token kept in `<home>/token`. |
| `src/tools.ts` | `workspaceTools` from `ai-workspace`, in each session's folder (its project's folder, or where wawCode runs), and `githubTools()`. `toolsFor(provider)` leaves the GitHub tools out for a local model (prompt size). |
| `src/github.ts` | Read-only GitHub tools (`github.repos`, `github.file`, `github.commits`, `github.issues`, `github.branches`, `github.compare`, `github.prs`, `github.runs`, `github.releases`) over the REST API; optional `GITHUB_TOKEN` or `WAW_CODE_GITHUB_TOKEN`. Only `network` access, never writes. |
| `src/glob.ts`, `src/web.ts` | `files.glob` (find paths by pattern, skips node_modules and the like) and `web.fetch` (read one http(s) page as text; refuses localhost and private networks; `network` access, read-only). |
| `src/projects.ts` | `projects.status`: branch, changes, ahead or behind, last commit and tag of every git repository in a folder, with fixed read-only `git` commands and no fetch. |
| `src/cli.ts` | The `waw-code` command: chat, one task, `--sessions`, `--projects`, `--serve` (port 53012), `--setup`, `--new-token`. |
| `prompts/system.md` | Who wawCode is and how it works on code. |
| `rules/` | `writing`, `git-and-releases`, `safety`: the owner's conventions. |
| `skills/<name>/SKILL.md` | One skill per framework family plus `workspace-map`. |
| `test/` | Markdown header checks; `agent.test.js` runs a full coding task with a scripted model in a temp folder. |

## Keeping its knowledge true

The skills summarize the guides of the frameworks workspace (`ngx/AGENTS.md`, `api/it.webart.work/AGENTS.md`,
`3d/3d.itkamianets.com/README.md`, `ai/roadmap.md`, `chain/roadmap.md`). When those guides change in a way
that matters (versions, commands, ownership, release rules), update the matching skill. Skills point to
the guides for detail instead of copying them.

## Rules

- Framework packages come from npm as `@wawjs/<repo>` (source in `IT-Kamianets/<repo>`); update one with
  `npm install @wawjs/<repo>@latest`. A fix that other agents need goes into the framework package,
  not here.
- Published to npm as `@wawjs/waw-code` by the Release workflow, with no npm token (trusted publishing, OIDC), the way
  `WebArtWork/capacitor-plugins` does it. Every pull request that changes `src/`, `prompts/`, `rules/`, `skills/` or
  `package.json` adds a changeset (`.changeset/<topic>.md`: `'@wawjs/waw-code': patch|minor` and one or two
  sentences for users); CI fails without one. After the owner merges, the workflow opens or updates the pull request
  "chore(release): publish" (version bump and CHANGELOG.md); merging it publishes to npm and creates the tag and
  the GitHub Release. Agents open pull requests but never merge them, never merge the release pull request and never
  publish by hand. `npm publish` by hand only for an emergency, with the owner's token. Needed once on npmjs.com:
  the package's Trusted publisher set to `WebArtWork/waw-code-cli` and `release.yml`. The version in the code is read
  from `package.json`. Keep the flags in step with `ai-constructor-cli`: `ai-server` relies on them.
- Never use the em dash in any text. Commit messages carry no Co-Authored-By or other AI attribution.

## Next steps

- Try it on real tasks with Claude and with a local Ollama model; add rules for what it gets wrong.
- Optional tools: `ai-unity` for Unity scene work, a webart-work backlog integration.
