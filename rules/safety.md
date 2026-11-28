---
name: safety
description: Secrets, live systems and generated files.
---

- Secrets: backend `server.json`, `waw.pem`, worker `.env`, Firebase service account JSON files, tokens,
  mnemonics and webhook secrets. Never print, copy or create them, and never put a real value in code or
  docs.
- Do not start live systems unless the developer asks: the it.webart.work backend (`waw`, `waw start`, PM2)
  connects to the real database, and the `worker` claims real work and pushes to real repositories.
  Use `node --check <file>` for them instead.
- Never edit `node_modules/`, `dist/`, `.angular/`, Unity `Library/` or other build output, and do not
  validate a package fix by patching an installed copy.
- Unity scenes, prefabs and assets: do not hand-edit `.unity`, `.prefab` or `.asset` YAML while an Editor
  can do the change.
