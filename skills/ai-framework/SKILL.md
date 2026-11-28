---
name: ai-framework
description: Working on the IT Kamianets AI Framework (AI ITKP): the ai-* Node.js packages, constructors, agents and the ai.itkamianets.com site. Use for changes to ai-core, providers, integrations or agents such as wawCode itself.
---

# IT Kamianets AI Framework (AI ITKP)

Read `ai/roadmap.md` (progress, open owner decisions, how to continue) and the package's `AGENTS.md`.

## Layers and packages

```text
schemas        ai-api-schema         the HTTP API and streaming events (JSON Schema, generated types)
core           ai-core               agent loop, tools, permissions, knowledge, sessions, MCP client, HTTP API
providers      ai-ollama, ai-anthropic
integrations   ai-workspace, ai-unity, ai-assetra, ai-firebase
constructors   ai-constructor-cli, ai-constructor-app
agents         <agent>-*  (wawCode: WebArtWork/waw-code-cli)
```

Each layer uses only the layers above it. No domain logic in `ai-core`; an agent's prompts, rules and
skills stay in the agent; a package more than one agent could use belongs in the framework.

## Conventions

- Node.js 24, TypeScript 7, ESM, `node --test` on `test/**/*.test.js` importing `dist/`; `npm test` builds
  first. CI on every push to `master`.
- Packages are not on npm yet and depend on each other through `github:IT-Kamianets/<repo>` with a
  `prepare: "npm run build"` script. Do not publish, tag or release: the owner does.
- Tools: `defineTool` with a lowercase dotted name, a JSON Schema input of type object, `access` (`read`,
  `write`, `delete`, `execute`, `network`, `install`, `publish`; anything but read asks the user) and a
  `summary` for tools that need approval. Test with `scriptedProvider`, `textStep`, `toolStep` from
  `ai-core/testing` and fake servers for external APIs.
- The HTTP API follows `ai-api-schema`: change the schema first, then `ai-core`.
- After an API or status change, update the site catalog (`ai/ai.itkamianets.com/src/data/catalog/*.json`,
  Ukrainian in `src/i18n/ua.json`, `npm run build`) and `ai/roadmap.md`.
