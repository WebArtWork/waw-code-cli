---
name: workspace-map
description: The layout of the Web Art Work and IT Kamianets frameworks workspace and where each guide is. Read it first when you start in a new folder or do not know which repository owns something.
---

# The workspace

The developer keeps the frameworks in one folder (on their machine `work/frameworks`), with six folders
of independent git repositories. Each family has a docs site, small reusable packages, constructors
(starter repositories) and products. Most repositories have `AGENTS.md` (the rules) and a one-line
`CLAUDE.md` that imports it.

| Folder | What it is | Start with |
|---|---|---|
| `ngx/` | Angular 22: `ngx-packages` (the `@wawjs/ngx-*` libraries), templates `ngx-bos` (CRM, browser-only), `ngx-default` and `ngx-horeca` (prerendered sites), `ngx-design` (design catalog), `worker` (Node workflow worker). | `ngx/AGENTS.md`, then the repo's `AGENTS.md`. Skill `ngx-angular`. |
| `api/` | API ITKP, the back-end framework: `it.webart.work` (the WAW backend API on Node, Express, Mongo that the templates and worker call) and the site `api.itkamianets.com`; `api/roadmap.md` is the progress file. | `api/roadmap.md`, then `api/it.webart.work/AGENTS.md`. Skill `waw-backend`. |
| `app/` | App ITKP, the front-end framework (Angular, React and Vue apps for web, Android, iOS and desktop): the company site `webart.work` (Angular 21, SSR prerender, Tailwind 4, Firebase hosting); `app/AGENTS.md` has the rules every app follows and `app/roadmap.md` the progress. | `app/AGENTS.md`, then `app/webart.work/AGENTS.md`. |
| `3d/` | IT Kamianets 3D Engine: `3d-unity-*` Unity packages, `3d-*-schema`, `3d-constructor-*`, the site `3d.itkamianets.com`, the Temnorid games (`*.temnorid.com`), Assetra. | `3d/3d.itkamianets.com/README.md`. Skill `unity-3d-engine`. |
| `ai/` | IT Kamianets AI Framework (AI ITKP): the site `ai.itkamianets.com` and the `ai-*` packages; `ai/roadmap.md` is the progress file. | `ai/roadmap.md`. Skill `ai-framework`. |
| `chain/` | IT Kamianets Chain Framework: the site `chain.itkamianets.com`; Go repositories live in WSL `~/chain/<repo>`; `chain/roadmap.md` is the progress file. | `chain/roadmap.md`. Skill `chain-framework`. |
| `mcp-docs/` | A copy of package and project docs from the shared webart-work backlog (`items.json` maps ids to names). | Read only. |

## Shared conventions

- Sites: Angular, prerendered, Ukrainian by default with English, data in `src/data/*.json` and
  translations in `src/i18n/`. `npm run build` validates catalogs and fails on an em dash.
- Package docs on the sites (catalog JSON) must match the real package; update both when an API changes.
- GitHub organizations: `WebArtWork` (company, waw modules, ngx) and `IT-Kamianets` (3D, AI, chain).
- Roadmap files (`ai/roadmap.md`, `chain/roadmap.md`) say what is done and what is next; update them when a
  step finishes.
