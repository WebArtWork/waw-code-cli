---
name: waw-backend
description: Working on the waw runtime, a waw API project or the it.webart.work backend (Node.js, Express, MongoDB modules under server/). Use for API routes, collections, CRUD config and backend modules.
---

# waw backend

waw is the reference stack of API ITKP. Read the project's `AGENTS.md` first (`api/it.webart.work/AGENTS.md` for the
production API) and the skill `rest-api` for how new routes look.

## Where things are

- `WebArtWork/waw` (`api/waw`): the `waw` command, npm `@wawjs/cli`. No Express or routes here.
- `WebArtWork/waw-packages`: the generic modules `core`, `sem`, `cloudflare`, `form`, `translate`, `telegram`, npm
  `@wawjs/waw-<name>`. Fix a generic module there, never in a copy.
- `waw-default`: the starter of a new API. Its `user` module is local, because every project changes it.

## How waw loads a project

- Config merges in order: global `config.json`, global `server.json`, project `config.json`, project
  `server.json`; later wins.
- Global modules are in `config.json` `modules` with exact versions (`"sem": "26.0.2"`); ranges are refused.
  `it.webart.work` still has the older form `"sem": "waw"`: leave it unless asked.
- Local modules are folders under `server/<module>/`, ordered by `before` / `after` in `module.json`.
- `waw-sem` sets up Express, sessions, Mongoose and Socket.IO, loads every `*.collection.js` first, then every
  `api.js` / `*.api.js`, then calls `waw.crud.finalize()` and listens on `config.port` (8080 by default).

## A module

- `module.json` (metadata, order, `crud`), `*.collection.js` (Mongoose model), `*.api.js` (`waw.router(base)` routes or
  `waw.crud.config(...)`).
- Generated routes today: `/api/<crudName>/create|get|fetch|update|unique|delete`. waw does not generate `/api/v1` routes
  yet: write those by hand with `waw.router`. Check `module.json` and the source for real routes and fields; never
  invent endpoints.
- Helpers: `waw.role(roles, middleware)`, `waw.ensure`, `waw.next`, `waw.block`, `waw.socket`, `waw.mongoose`, and those
  of modules, such as `waw.base64ToUrl` (cloudflare).

## it.webart.work

Main modules: `company` (company data, projects, tasks and workflows), `user`, `form`, `deploy`, `quantum`, `pay`,
`telegram`, `translate`, `asset`, `assetra`, `cloudflare`, `feedback`, `novaposhta`, `ai`, `mcp`, `waitercloud`,
`neryxomka`.

- `server.json`, `waw.pem` and Firebase JSON files are secret and not in the checkout; never create or copy them.
- Do not run it or call its live endpoints unless asked: it uses the real database.
- Validate with `node --check server/<module>/<file>.js`; there is no build. Only `quantum` has tests:
  `node --test "server/quantum/test/*.test.js"`.
- Google sign-in tokens are accepted only from the Firebase projects in `config.json` `firebase.projectIds`.
