---
name: app-framework
description: App ITKP, the front-end framework: rules every website and app follows in Angular, React or Vue. Use for any front-end work, and read ngx-angular too when the project is Angular.
---

# App ITKP (front end)

The project's own `AGENTS.md` comes first. In the frameworks workspace the full rules are in `app/AGENTS.md`;
the public docs are https://app.itkamianets.com/docs.

## Kind of project

- **Site**: prerendered at build time, readable without JavaScript. Guard `window` and `localStorage`; the first
  browser render must equal the prerendered one.
- **App**: browser only, behind a sign-in, `noindex`. Only apps ship to Android, iOS (Capacitor) and desktop
  (`@capawesome/capacitor-electron`), from the same web build.

## Stack

| | Angular 22 | React 19 | Vue 3 |
|---|---|---|---|
| Build | Angular CLI | Vite | Vite (`vite-ssg` for sites) |
| Router | `@angular/router` | React Router, not Next.js | Vue Router |
| State | signals, `@Service()` | hooks, a store per feature | Pinia store per feature |
| Packages | `@wawjs/ngx-*`, `ngx-prime` | `@wawjs/react-core`, `react-translate`, `react-prime` | `@wawjs/vue-core`, `vue-translate`, `vue-prime` |
| Site starter | `ngx-default`, `ngx-horeca` | `react-default` | `vue-default` |

App starter: `ngx-bos` (Angular). All use TypeScript `strict`, Tailwind CSS 4, Vitest and Node.js 24. React: function
components only. Vue: `<script setup lang="ts">` only. Read a package's `AI.md` in `node_modules/@wawjs/<package>/`.

## Phones and desktop (Capacitor)

- Add the platforms only when the project needs them: `npm install @capacitor/core @capacitor/cli @capacitor/android
  @capacitor/ios`; without a `capacitor.config.*` run
  `npx cap init "My App" com.example.myapp --web-dir dist` with the project's own name, ID and build folder; then
  `npx cap add android`, `npx cap add ios`. For desktop `npm install @capawesome/capacitor-electron`, then
  `npx cap add @capawesome/capacitor-electron`.
- After each web build run `npx cap sync`, and for desktop also `npx cap sync @capawesome/capacitor-electron`. Commit
  `android/`, `ios/`, `electron/`.
- A page never calls a plugin: wrap it in the feature's own service with a web fallback. Ours, on Android, iOS, web and
  Electron: `@wawjs/capacitor-sqlite`, `capacitor-google-maps`, `capacitor-msauth`, `capacitor-llm`.
- Keep tokens in secure storage, respect safe areas, and let the Android back button close a dialog first.

## Folders, the same in every framework

`src/app/pages/<page>/`, `layouts/<layout>/`, `feature/<feature>/`, `shared/<name>/`; `src/data/` for JSON content,
`src/i18n/<lang>.json`, `src/styles/_theme.scss`. Names are kebab-case.

- Pages and layouts only render. API calls go in `feature/<name>/<name>.api.ts`, state in `<name>.service.ts`
  (Angular) or `<name>.store.ts` (React, Vue), pure functions in `<name>.utils.ts` with a `*.spec.ts` beside it.
- What two apps need goes into a `@wawjs` package, not a copy.

## Every change

- Texts: the English text is the key; add its Ukrainian in `src/i18n/ua.json` in the same change.
- Design for a phone first: 375 px without sideways scroll, touch targets of 44 px, nothing only on hover.
- Colors and spacing from the tokens in `_theme.scss`, never raw colors. Check light and dark mode.
- Every screen that loads data has a loading, an empty and an error state.
- A public page has its own title, description, canonical address and one `h1`.
- No secrets in the front end. The API follows the skill `rest-api`; its address comes from the environment.
- No `any`. Run the build and the tests before you say it is done.
