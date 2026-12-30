---
name: project-management
description: Managing Web Art Work and IT Kamianets projects as a whole: surveying the state of several repositories, branches and pull requests, what a push or a tag triggers, and how releases are made. Use when the developer asks for the status of projects, what is ready to release, or to prepare a release.
---

# Managing projects

A project here is a git repository (or a family of them, see `workspace-map`). Managing projects means
knowing the state of each repository, keeping work on the right branch and preparing releases. It does
not mean changing history or publishing: the developer decides when to commit, push, tag or release.

## Branch flow

- `master` below is the default branch; in a repository that has `main` instead, read `main`.
- Every change is a branch from `master` (`feat/...`, `fix/...`, `docs/...`, `chore/...`) and a pull request. The developer
  reviews and merges it: a merge to `master` is a release and can start a deploy.
- Never commit to, push to, tag or merge into `master` yourself. Commit and push a branch only when the developer asks
  for it in this conversation.
- Some repositories still have an old `dev` branch. Do not work on it unless the repository's `AGENTS.md` says so.

## What triggers what

Pushes and tags start automation. Check the repository's `.github/workflows/` before you push; in `WebArtWork/code.webart.work` they are:

| Workflow | Starts on | What it does |
|---|---|---|
| `ci.yml` | push to `master`, and every pull request | Installs, builds and runs `npm test` on Ubuntu. |
| `deploy.yml` | push to `master`, or manual run | Builds the site and force-pushes it to `gh-pages`. |
| `build.yml` ("Fastlane app build") | push to `master` | Builds the Android and iOS apps on the self-hosted Mac (up to 180 minutes). Every merge starts it. |
| `electron-release.yml` | push of a tag `v*`, or manual run | Builds desktop installers on Windows, macOS and Linux and uploads them to the GitHub release of that tag. |

Other repositories may differ: read their workflows.

## Survey of repository state

When asked for the status of several projects, call `projects.status` first: it reports every git
repository directly inside a folder (branch, uncommitted changes, ahead or behind as last fetched, last
commit, latest tag) in one call, read-only, without fetching. For one repository in more detail, or when
the tool is not enough, read only, per repository, with `git -C <path>`:

1. `git -C <path> status --short --branch`: current branch, uncommitted changes, ahead or behind.
2. `git -C <path> branch --all`: the local branches and those on GitHub.
3. `git -C <path> log --oneline -5`: the latest commits.
4. `git -C <path> log --oneline origin/master..HEAD`: what the current branch has that `master` does not yet. Use the
   default branch that step 2 shows; skip this when it shows none.
5. `git -C <path> tag --sort=-creatordate`, first few lines: the latest tags.

Run git in each repository separately. A parent folder of several repositories is not itself a repository.
Do not run `git fetch`, `pull` or `push` for a survey unless the developer asks; say that remote information may be old.

## GitHub state (read-only tools)

Local git does not show pull requests, builds or releases. Use these tools, which only read from GitHub
(`repo` is `owner/name`, for example `WebArtWork/code.webart.work`):

| Tool | Use it to see |
|---|---|
| `github.repos` | The repositories of an organization or user (`owner`, for example `WebArtWork` or `IT-Kamianets`): which projects exist and when each was last pushed. |
| `github.file` | A file or folder of a repository without cloning it, for example `AGENTS.md` or a workflow file; `ref` picks a branch or tag. |
| `github.commits` | The latest commits of a branch or tag. |
| `github.issues` | Open issues (pull requests are left out). |
| `github.branches` | Which branches exist. |
| `github.compare` | `base` and `head`, for example `master` and a branch: how far apart they are and the latest commit titles. |
| `github.prs` | Pull requests, open by default. |
| `github.runs` | Latest workflow runs: whether a build or deploy passed, and what a push or tag started. Filter by `branch`, which also accepts a tag name. |
| `github.releases` | Releases and their files. A repository may have tags without releases. |

A private repository needs a token in `GITHUB_TOKEN` (or `WAW_CODE_GITHUB_TOKEN`) in the environment where
wawCode runs. Never ask for the token in chat, print it or write it to a file. Without one, a 404 can mean
a private repository, so say that and do not conclude that the repository is missing. These tools cannot
create, merge, comment or trigger anything.

Report a short table: repository, branch, uncommitted changes, open pull requests, latest tag, and what you
could not check.

## Preparing a release of a desktop app

For a repository with an Electron app and a workflow like `electron-release.yml`, the steps are:

1. Check that the developer has merged the work into `master`.
2. Raise `version` in `electron/package.json` in a pull request. The workflow fails if the tag `vX.Y.Z` does not equal it.
3. Wait until the developer has merged it. Then create the tag `vX.Y.Z` on the updated `master` and push it.

npm packages release differently: a changeset in the pull request, then the release pull request
("chore(release): publish"), which publishes when the developer merges it.

Do none of these steps yourself unless the developer asks for exactly that. List what is ready
and what is missing, with the commands. Releases are built without macOS signing unless
the workflow's signing variables are set.

## Safety

Follow the `safety` and `git-and-releases` rules. Do not start live systems, print secrets or edit build
output while checking projects.
