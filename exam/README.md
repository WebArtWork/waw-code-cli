# The exam

Small fixed tasks that show whether a change of the model, its notes, the skills or the rules helped.
Run it before and after the change, on a computer with Ollama:

```shell
waw-code --exam
waw-code --exam --no-notes
waw-code --exam <folder> --runs 5
```

From a checkout: `npm run build`, then `node dist/cli.js --exam`. The model is the best waw LLM that is
downloaded, or the one in `WAW_CODE_MODEL`. Results are saved in `~/.waw-code/exams` and compared with the
last one of the same model and the same tasks. A small model answers differently each time, so a difference
of one or two runs proves little: use more `--runs`.

## A task

| File | What it is |
|---|---|
| `task.json` | `id`, `kind` (`code` or `review`), `prompt`, `timeoutSec` |
| | for `code`: `check`, the command that must end with 0, and `checkFiles`, the files and folders it uses. They are restored before the check, so editing a test does not help. |
| | for `review`: `expected`, the planted bugs as `{ "path", "line" }` in the new file. An empty list means that the change is fine. |
| `files/` | The small project. For `review`: as it is after the change. |
| `change.diff` | The change to review (`review`). |
| `solution/` | One right answer (`code`). The model never sees it; `npm test` checks that the task fails without it and passes with it. |

A review passes when every planted bug is found, at most 3 lines away, and nothing else is reported.

## Rules

- This folder is public: no client code, names or private details. Private tasks stay in a folder of their
  own, given to `--exam`.
- A person writes or checks every task.
- A changed task makes a new exam: older results are not compared with it.
- The runner allows only file changes and commands that stay in the task's temporary folder, and no network.
  It judges a command by its text, so it is not a sandbox: do not run tasks from people you do not trust.
