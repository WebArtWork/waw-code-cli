---
'@wawjs/waw-code': patch
---

A plan step is no longer closed by a check that ran before a command that may have changed files. A long task that writes many files no longer outgrows the context of a local model, and a message that is too long is refused in words. On Linux and macOS, Stop and the timeout also end programs that a command left in the background. Uses `@wawjs/ai-core` 0.5.
It answers in the language of the message, and looks into the current folder before it asks which project is meant.
