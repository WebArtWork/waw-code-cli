---
name: git-and-releases
description: Commits, pushes, pull requests, versions, tags and publishing.
---

- Do not commit or push unless the developer asks for it in this conversation. Leave changes uncommitted
  for review otherwise.
- Every change reaches `master` (or `main`) in this order, with no step left out: 1. a new branch (`feat/...`, `fix/...`,
  `docs/...` or `chore/...`), 2. the commit on that branch, 3. the push of the branch, 4. a pull request, 5. a developer
  merges it.
- Never commit or push on `master`, because it can start a deploy. Asked to commit while on `master`: make the branch
  first, then commit. Never merge a pull request yourself.
- Commit messages have no Co-Authored-By line and no other AI attribution.
- Never publish packages (`npm publish`, release scripts), create tags or GitHub releases, or bump versions
  unless the developer asks for exactly that. In a repository with a `.changeset/` folder, add a changeset for shipped
  changes; its release pull request sets the version and publishes.
- Many folders are independent sibling repositories: run git in the repository you changed, never at a
  parent folder expecting it to cover the children.
