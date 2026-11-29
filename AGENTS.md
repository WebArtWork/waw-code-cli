# Agent Guide: wawCode (waw-code-cli)

wawCode is an agent package of the IT Kamianets AI Framework (AI ITKP): a coding agent for the Web Art
Work and IT Kamianets frameworks. It was started from the `ai-constructor-cli` starter, so its history
begins with the starter's commits.

- Framework docs: https://ai.itkamianets.com
- Repository: https://github.com/WebArtWork/waw-code-cli

Status: 0.1.0. Works end to end with a scripted model (tests); not yet tried with a real model.

## Layout

| Path | Contents |
|---|---|
| `src/agent.ts` | `config`, `defaultProvider()` (Claude by default, Ollama with `WAW_CODE_PROVIDER=ollama`), `buildAgent({ cwd })`. |
| `src/tools.ts` | `workspaceTools` from `ai-workspace`, rooted at the folder wawCode runs in. |
| `src/cli.ts` | The `waw-code` command: chat, one task, `--serve` (port 53012, CORS for `http://localhost:4200` plus `WAW_CODE_CORS_ORIGINS`, for the [wawCode app](https://github.com/WebArtWork/waw-code-app)), `--setup`, `--help`, `--version`. |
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
- Do not publish, tag or release: the owner releases.
- Never use the em dash in any text. Commit messages carry no Co-Authored-By or other AI attribution.

## Next steps

- Try it on real tasks with Claude and with a local Ollama model; add rules for what it gets wrong.
- Optional tools: `ai-unity` for Unity scene work, a webart-work backlog integration.
