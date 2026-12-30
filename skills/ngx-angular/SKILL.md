---
name: ngx-angular
description: Angular 22 in App ITKP: the @wawjs/ngx-* packages (ngx-packages), the ngx-bos, ngx-default and ngx-horeca templates, ngx-design and the worker. Use for any Angular change; the skill app-framework has the rules shared with React and Vue.
---

# ngx (Angular 22)

Read `ngx/AGENTS.md` (the workspace guide: repository map, required reading, ownership, release rules,
validation, review checklist) and then the repository's own `AGENTS.md`. For a `@wawjs/*` package, read
its `AI.md` (`ngx-packages/projects/<package>/AI.md`, or `node_modules/@wawjs/<package>/AI.md` in a
consumer) before changing code that uses it. Templates keep their guides in `projects/<template>/ai/`
(start with `onboarding.md`).

## Code style

- Angular 22, TypeScript 6. Standalone only, no new NgModules.
- Signals, `computed()`, `effect()`, `inject()`, `input()`, `output()`, `model()`; native control flow
  (`@if`, `@for`, `@switch`).
- Forms: Signal Forms (`@angular/forms/signals`) everywhere; no new Reactive or template-driven forms.
- OnPush is the default in v22: do not set `changeDetection`; `ChangeDetectionStrategy.Eager` only when
  really needed.
- `@Service()` for plain root singletons; `@Injectable()` for guards or deeper DI.
- Reuse WAW services, components and helpers before adding infrastructure. `ngxResource()` from
  `@wawjs/ngx-core` for persisted async reads; `ThemeService` from `@wawjs/ngx-ui` for theme settings.
- Component SCSS with the existing design tokens and CSS variables.
- `ngx-default`, `ngx-horeca`, `ngx-design` are prerender-first (Tailwind, browser-only code guarded, no
  CMS or API features unless asked). `ngx-bos` is a browser-only SPA (no SSR or prerender).
- Pin exact versions of `@wawjs/*` in an app, and only published ones.

## Ownership

App behavior (routes, layouts, roles, branding, environment) stays in the app's `src/`. Reusable BOS
behavior goes to `ngx-bos/projects/ngx-bos`; template contracts to `projects/ngx-default` or
`projects/ngx-horeca`; shared UI to `ngx-packages/projects/ngx-ui`.

Fixing a package bug seen in an app: copy the smallest source unit into the app's `src/app/temporary/`
with a pointer to its origin, fix and verify it there with the developer, then port the fix to the owning
repository. Never patch `node_modules`.

## Validation (on Windows prefer npm.cmd / npx.cmd)

- `ngx-packages`: `npx.cmd ng build <package>` (dependencies must be built into `dist/` first; order: ace,
  core, datetime, translate, http, ui, crud, socket, rtc, tinymce, form, translate-firebase, map, fabric, feedback);
  `npm.cmd run build` builds all, `npm.cmd test` runs all specs. Demos of the packages are in `ngx-app`.
- `ngx-bos`: `npm.cmd exec ng build ngx-bos` for package changes, `npm.cmd run build` for the app.
- `ngx-default`, `ngx-horeca`, `ngx-design`: `npm run build` (prerender), plus the repo's scripts.
- `worker`: `node --check src/<file>.js` only; never start it unless asked.
- Templates have no tests by the developer's decision; do not add them.

## Releases

A change to a package's shipped files needs a changeset (`.changeset/<package>-<topic>.md`) in the pull request. The
major is the Angular major (22), so only `minor` and `patch`. The release pull request sets the version and publishes;
never publish, tag or bump by hand (`ngx/AGENTS.md`, "Release Discipline").
