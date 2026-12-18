---
'@wawjs/waw-code': minor
---

A large task is done in small steps, one at a time: the new tools plan.set and plan.done keep a short to-do list per session, and the prompt tells the model to finish and check each step before the next. A local model is faster: its context is 12288 tokens by default (WAW_CODE_CTX changes it), so more of it fits in video memory, and it stays loaded for 30 minutes.
