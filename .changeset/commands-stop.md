---
'@wawjs/waw-code': patch
---

Stop and the timeout now really end a command with everything it started, so a dev server no longer holds the chat on Windows. Command output with Ukrainian names is readable, a command never waits for the keyboard, and of a long output the end is kept, where a build says what failed. A dev server or a watcher that the model starts is stopped after 30 seconds, and you are told to start it in your own terminal.
