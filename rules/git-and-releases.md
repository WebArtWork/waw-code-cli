---
name: git-and-releases
description: Commits, pushes, versions, tags and publishing.
---

- Do not commit or push unless the developer asks for it in this conversation. Leave changes uncommitted
  for review otherwise.
- Commit messages have no Co-Authored-By line and no other AI attribution.
- Never publish packages (`npm publish`, release scripts), create tags or GitHub releases, or bump versions
  unless the developer asks for exactly that. The owner releases.
- Default branches: `master` in the Web Art Work and IT Kamianets repositories; a few ngx repositories
  work on `dev`. Check `git status` and the current branch before committing.
- Many folders are independent sibling repositories: run git in the repository you changed, never at a
  parent folder expecting it to cover the children.
