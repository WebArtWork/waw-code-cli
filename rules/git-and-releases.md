---
name: git-and-releases
description: Commits, pushes, pull requests, versions, tags and publishing.
---

- Do not commit or push unless the developer asks for it in this conversation. Leave changes uncommitted
  for review otherwise.
- Never commit or push to `master` (or `main`): a merge there is a release and can start a deploy. When asked to commit,
  check `git status` and the current branch, and on `master` first make a branch from it: `feat/...`, `fix/...`,
  `docs/...` or `chore/...`.
- Changes reach `master` through a pull request that a developer merges. Never merge one yourself.
- Commit messages have no Co-Authored-By line and no other AI attribution.
- Never publish packages (`npm publish`, release scripts), create tags or GitHub releases, or bump versions
  unless the developer asks for exactly that. In a repository with a `.changeset/` folder, add a changeset for shipped
  changes; its release pull request sets the version and publishes.
- Many folders are independent sibling repositories: run git in the repository you changed, never at a
  parent folder expecting it to cover the children.
