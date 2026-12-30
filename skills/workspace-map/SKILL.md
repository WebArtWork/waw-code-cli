---
name: workspace-map
description: The layout of the Web Art Work and IT Kamianets frameworks workspace and where each guide is. Read it first when you start in a new folder or do not know which repository owns something.
---

# The workspace

The developer keeps the frameworks in one folder (on their machine `work/frameworks`), with these folders
of independent git repositories. Each family has a docs site, small reusable packages, constructors
(starter repositories) and products. Most repositories have `AGENTS.md` (the rules) and a one-line
`CLAUDE.md` that imports it.

| Folder | What it is | Start with |
|---|---|---|
| `ngx/` | Angular 22: `ngx-packages` (the `@wawjs/ngx-*` libraries), templates `ngx-bos` (CRM, browser-only), `ngx-default` and `ngx-horeca` (prerendered sites), `ngx-design` (design catalog), `ngx-app` (package demos), `worker` (Node workflow worker). | `ngx/AGENTS.md`, then the repo's `AGENTS.md`. Skills `app-framework` and `ngx-angular`. |
| `api/` | API ITKP, the back-end framework: `waw` (the CLI), `waw-packages` (generic modules), `waw-default` (starter), `it.webart.work` (the production API that the templates and worker call) and the site `api.itkamianets.com`. | `api/AGENTS.md`, then the repo's `AGENTS.md`. Skills `rest-api` and `waw-backend`. |
| `app/` | App ITKP, the front-end framework (Angular, React and Vue for web, Android, iOS and desktop): `react-packages`, `react-default`, `react-prime`, `vue-packages`, `vue-default`, `vue-prime`, `ngx-prime`, `css-prime`, `capacitor/`, the sites `app.itkamianets.com` and `webart.work`. | `app/AGENTS.md`, then the repo's `AGENTS.md`. Skill `app-framework`. |
| `3d/` | IT Kamianets 3D Engine: `3d-unity-*` Unity packages, `3d-*-schema`, `3d-constructor-*`, the site `3d.itkamianets.com`, the Temnorid games (`*.temnorid.com`), Assetra. | `3d/3d.itkamianets.com/README.md`. Skill `unity-3d-engine`. |
| `ai/` | IT Kamianets AI Framework (AI ITKP): the site `ai.itkamianets.com` and the `ai-*` packages, wawCode (`waw-code-cli`, `waw-code-app`, `waw-code-device`); `ai/roadmap.md` is the progress file. | `ai/roadmap.md`. Skill `ai-framework`. |
| `chain/` | IT Kamianets Chain Framework: the site `chain.itkamianets.com`; Go repositories live in WSL `~/chain/<repo>`; `chain/roadmap.md` is the progress file. | `chain/roadmap.md`. Skill `chain-framework`. |
| `mcp-docs/` | A copy of package and project docs from the shared webart-work backlog (`items.json` maps ids to names). | Read only. |

## Shared conventions

- Sites: Angular, prerendered, Ukrainian by default with English, data in `src/data/*.json` and
  translations in `src/i18n/`. `npm run build` validates catalogs and fails on an em dash.
- Package docs on the sites (catalog JSON) must match the real package; update both when an API changes.
- `repos.json` and `REPOS.md` in the workspace root list every repository with its folder, branch and purpose.
- GitHub organizations: `IT-Kamianets` (framework packages and docs sites), `WebArtWork` (products, company sites, waw and
  ngx packages), `CrackerakiUA` (private templates and tools). npm packages of every family are `@wawjs/*`.
- The `roadmap.md` of a family says what is done and what is next; update it when a step finishes.
