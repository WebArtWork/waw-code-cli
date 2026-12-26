---
'@wawjs/waw-code': minor
---

The steps of a plan can name their files and a check command, and `plan.done` closes such a step only after the command really passed since the last change, in the folder of the step and not in another project. The step also closes by itself when its files were changed and the check passed. A step that cannot be checked is marked as not verified and named in the work report. Plans are saved, so a task goes on after a restart, and `plan.show` shows where it stopped. Plans of plain text steps work as before.
