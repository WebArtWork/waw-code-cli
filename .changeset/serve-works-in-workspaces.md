---
'@wawjs/waw-code': patch
---

When the app or wawServer starts wawCode with a workspaces folder, a session without a project works in that folder instead of in whatever folder the agent was started from, so cloned repositories and new files land with the projects.
