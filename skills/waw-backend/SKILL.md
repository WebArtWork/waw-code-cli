---
name: waw-backend
description: Working on the WAW runtime and the it.webart.work backend (Node, Express, Mongo modules under server/). Use for API routes, collections, CRUD config and backend modules.
---

# WAW backend (it.webart.work)

Read `api/it.webart.work/AGENTS.md` first (the API ITKP folder; `api/roadmap.md` has the framework's progress). The backend is a WAW project: the runtime is `require("waw")`,
installed globally (on the developer's machine under the global npm `node_modules/waw`); the global
modules `waw-core` and `waw-sem` are not in the workspace.

## How WAW loads a project

- Config merges in order: global `config.json`, global `server.json`, project `config.json`, project
  `server.json`; later wins.
- Local modules are folders under `server/<module>/`, ordered by `before` / `after` in `module.json`
  (`"*"` means all others).
- `waw-sem` sets up Express, sessions, Mongoose, Socket.IO and `waw.crud`; it loads every
  `*.collection.js` first (Mongoose models), then every `api.js` / `*.api.js`, then calls
  `waw.crud.finalize()`, and listens on `config.port` (8080 by default).
- A module: `module.json` (metadata, `crud` config, dependencies installed into the module folder),
  `*.collection.js`, `api.js` with `waw.router(base)` routes or `waw.crud.config(...)`.
- Generated CRUD routes: `/api/<crudName>/create|get|fetch|update|unique|delete`. Check `module.json`
  and the source for real routes and fields; never invent endpoints.
- Runtime helpers include `waw.role(roles, middleware)`, `waw.ensure`, `waw.next`, `waw.block`,
  `waw.socket`, `waw.mongoose`, and module-provided ones such as `waw.base64ToUrl` (cloudflare module).

## Main modules

`company` (company data, development projects, tasks and workflows the worker runs), `user`, `form`,
`deploy`, `quantum`, `pay`, `telegram`, `translate`, `asset`, `assetra`, `cloudflare`, `novaposhta`,
`ai`, `mcp`, `waitercloud`.

## Rules

- `server.json`, `waw.pem` and Firebase JSON files are secret and not in the checkout; never create or
  copy them. `config.json` is the committed, non-secret config.
- Do not run the backend or call its live endpoints unless asked: it uses the real database.
- Validate with `node --check server/<module>/<file>.js`; there is no build or test.
- The API accepts Google sign-in tokens only from the Firebase projects in `config.json`
  `firebase.projectIds`; each app has its own Firebase project.
