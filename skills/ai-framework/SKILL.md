---
name: ai-framework
description: AI ITKP, the IT Kamianets AI Framework: the ai-* Node.js packages, starters, agents and the ai.itkamianets.com site. Use for changes to ai-core, providers, tools, integrations or agents such as wawCode itself.
---

# AI ITKP

Read the package's `AGENTS.md` first, and `ai/roadmap.md` in the frameworks workspace for progress and owner decisions.

## Layers

```text
schema         ai-api-schema          the HTTP API and streaming events (JSON Schema, generated types)
core           ai-core                agent loop, tools, permissions, prompts, rules, skills, sessions, MCP client, HTTP API
providers      ai-ollama (local models), ai-anthropic
integrations   ai-workspace (files, commands), ai-unity, ai-assetra, ai-firebase
clients        ai-client (any JavaScript app), ai-ngx (Angular), ai-host (installs and runs agents)
starters       ai-constructor-cli (an agent in the terminal), ai-constructor-app (an app for agents)
agents         wawCode: waw-code-cli, waw-code-app, waw-code-device
```

A layer uses only the ones above it. No domain logic in `ai-core`: an agent's prompts, rules and skills stay in the
agent. A part that a second agent needs goes into the framework.

## Conventions

- Node.js 24, TypeScript 7, ESM. Tests: `node --test` on `test/**/*.test.js`, which import `dist/`; `npm test`
  builds first.
- The HTTP API follows `ai-api-schema`: change the schema first, then `ai-core`, then `ai-client` and `ai-ngx`.
- A tool: `defineTool` with a lowercase dotted name, a JSON Schema input of type object, `access` (`read`, `write`,
  `delete`, `execute`, `network`, `install`, `publish`) and a `summary` when it needs approval. Reading runs at once;
  anything else asks the person, unless the agent allows it.
- Test without a model: `scriptedProvider`, `textStep` and `toolStep` from `@wawjs/ai-core/testing`, and fake
  servers for outside APIs.
- A local model has little context: keep prompts, skills and tool output short.

## Packages and releases

- All are on npm as `@wawjs/<repository>` (but `waw-code-cli` is `@wawjs/waw-code`); source in `IT-Kamianets`, wawCode in `WebArtWork`.
- Plain versions (0.x), except `ai-ngx`, which follows the Angular major (`22.x`).
- A change to shipped files needs a changeset (`.changeset/<topic>.md`). The release comes from a pull request that
  the developer merges: never publish or tag by hand.
- When one package needs another's new version: release the lower one first, wait until npm has it, then raise it.
- After an API or status change, update the site catalog (`ai/ai.itkamianets.com/src/data/catalog/*.json`, Ukrainian
  in `src/i18n/ua.json`) and `ai/roadmap.md`.
