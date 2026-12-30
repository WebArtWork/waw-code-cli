# @wawjs/waw-code

## 0.8.0

### Minor Changes

- [#17](https://github.com/WebArtWork/waw-code-cli/pull/17) [`feddc0f`](https://github.com/WebArtWork/waw-code-cli/commit/feddc0fa21e57963bedcc984059addb6e8c6bc21) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Knows App ITKP for React and Vue too, not only Angular, phone and desktop apps with Capacitor, and the REST contract of API ITKP. The guides to waw, the AI framework and the workspace match how they work today, and work goes through a branch and a pull request instead of a `dev` branch.

- [#17](https://github.com/WebArtWork/waw-code-cli/pull/17) [`2ae1339`](https://github.com/WebArtWork/waw-code-cli/commit/2ae1339faef6ebaed54864b85a2ce0252178c191) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - wawCode uses the list of a project's repositories that a device sends with the task, and chooses the right one itself. A local model may take longer than 5 minutes to read a long prompt.

## 0.7.0

### Minor Changes

- [#15](https://github.com/WebArtWork/waw-code-cli/pull/15) [`9a0af8e`](https://github.com/WebArtWork/waw-code-cli/commit/9a0af8eeb7c34f31c0e815451368bb6294070b0e) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - `waw-code --exam <folder>` runs a set of small tasks with the local model, says how many it passed and compares with the last time. The public tasks are in the repository.

- [#11](https://github.com/WebArtWork/waw-code-cli/pull/11) [`f451b2e`](https://github.com/WebArtWork/waw-code-cli/commit/f451b2ef7846bef4aa6e402dc2c7455bd275a82b) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Uses any of the five waw LLM Qwen sizes that is downloaded, the best one first, when no model is chosen.

- [#14](https://github.com/WebArtWork/waw-code-cli/pull/14) [`8507851`](https://github.com/WebArtWork/waw-code-cli/commit/85078512f7fafd4c1c6348cdcfd5bf5ae5438acc) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - waw LLM Qwen gets the notes about the weaknesses of its version that come with the installed model.

- [#16](https://github.com/WebArtWork/waw-code-cli/pull/16) [`388301c`](https://github.com/WebArtWork/waw-code-cli/commit/388301cec81d976de06129d779b93d212d05e238) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Apps see the local model that really runs instead of `auto`.

### Patch Changes

- [#12](https://github.com/WebArtWork/waw-code-cli/pull/12) [`1f5bfbb`](https://github.com/WebArtWork/waw-code-cli/commit/1f5bfbbf7bf87617003a9a40b780cad841d04281) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - A plan step is no longer closed by a check that ran before a command that may have changed files. A long task that writes many files no longer outgrows the context of a local model, and a message that is too long is refused in words. On Linux and macOS, Stop and the timeout also end programs that a command left in the background. Uses `@wawjs/ai-core` 0.5.
  It answers in the language of the message, and looks into the current folder before it asks which project is meant.

## 0.6.0

### Minor Changes

- [#9](https://github.com/WebArtWork/waw-code-cli/pull/9) [`45c7e1a`](https://github.com/WebArtWork/waw-code-cli/commit/45c7e1a9cbaaa572efe3ddf48676e9f01ab54e2b) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - wawCode runs on local models only. Claude with an Anthropic API key is removed; for Claude, Codex or Grok with your own
  subscription, add an account to a wawCode device. When no model is chosen, a downloaded waw LLM (Qwen, then Phi) is used.
  An installation that still has the old settings starts with a local model and says so.
  Everything a task reads goes to the Ollama server of `OLLAMA_HOST`: this computer, unless you set another address.

## 0.5.0

### Minor Changes

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`4db9f81`](https://github.com/WebArtWork/waw-code-cli/commit/4db9f8169309ed5c3caa527b9ba3144fb9f6989b) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - wawCode works with what you attach to a message in the app: a folder or a file anywhere on this computer (only what you attached opens, and changes still ask first), documents (PDF, Word, Excel, PowerPoint, OpenDocument and RTF), and pictures or screenshots, which the new `image.look` tool shows to a model that can see, such as qwen3.5:4b or Claude. Pictures use the same Claude sign-in as the chat, and repeated or merged cells of an OpenDocument sheet keep their columns.

- [`df10c7a`](https://github.com/WebArtWork/waw-code-cli/commit/df10c7a61eeadbb4e947888879a8cbd230f6fd32) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - A large task is done in small steps, one at a time: the new tools plan.set and plan.done keep a short to-do list per session, and the prompt tells the model to finish and check each step before the next. A local model is faster: its context is 12288 tokens by default (WAW_CODE_CTX changes it), so more of it fits in video memory, and it stays loaded for 30 minutes.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`cfce3ab`](https://github.com/WebArtWork/waw-code-cli/commit/cfce3abad397bb5efdb581bc04bc3a94bd61e65a) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - A new read-only tool, `project.inspect`, shows what to know before editing a project: its repository, branch, uncommitted changes, package manager, build and test scripts, `@wawjs` packages and the `AGENTS.md` files to read first. wawCode calls it before it changes code.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`7f2ca10`](https://github.com/WebArtWork/waw-code-cli/commit/7f2ca1059d6c39bc1874976b6cdfe4cfff63a825) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - The steps of a plan can name their files and a check command, and `plan.done` closes such a step only after the command really passed since the last change, in the folder of the step and not in another project. The step also closes by itself when its files were changed and the check passed. A step that cannot be checked is marked as not verified and named in the work report. Plans are saved, so a task goes on after a restart, and `plan.show` shows where it stopped. Plans of plain text steps work as before.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`ad06d5a`](https://github.com/WebArtWork/waw-code-cli/commit/ad06d5a18113b5f1440c497f57b5d742b59a289c) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - After a task that changed files or ran commands, wawCode adds a work report made from the real tool results: failed commands first, then changed files, commands with exit codes, commits and actions you refused. A failed build or test can no longer get lost in the model's answer.

### Patch Changes

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`ad8b7af`](https://github.com/WebArtWork/waw-code-cli/commit/ad8b7af45d10833126def02cf7b2a538cd687dc0) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - Without a Claude key, wawCode says how to add one or how to use a free local model. A busy port, an empty task and an unknown session are explained in words, and lists show local time. Git and project tools keep Ukrainian file names readable, `git.diff` names new files, and `files.glob` accepts Windows paths.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`cd382d6`](https://github.com/WebArtWork/waw-code-cli/commit/cd382d699960bc5cc06722c0998a951aef9ac75b) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - Stop and the timeout now really end a command with everything it started, so a dev server no longer holds the chat on Windows. Command output with Ukrainian names is readable, a command never waits for the keyboard, and of a long output the end is kept, where a build says what failed. A dev server or a watcher that the model starts is stopped after 30 seconds, and you are told to start it in your own terminal.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`cd382d6`](https://github.com/WebArtWork/waw-code-cli/commit/cd382d699960bc5cc06722c0998a951aef9ac75b) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - A long file no longer breaks a chat with a local model: older tool answers are shortened when the conversation grows over the context. When only a part of a file or a document is shown, the answer says which lines and where to read on. Files in the windows-1251 and UTF-16 encodings are read, text is never written into a Word, Excel or PDF file, and a missing file or folder is said in words.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`ee806dd`](https://github.com/WebArtWork/waw-code-cli/commit/ee806dddd702d6c3c1533d0fedf8fa9b39ebbb1e) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - wawCode no longer mixes up its own version with the model it runs on, says plainly when it lacks a tool instead of guessing, and quotes the real output after a commit or push.

- [#8](https://github.com/WebArtWork/waw-code-cli/pull/8) [`a41c7f8`](https://github.com/WebArtWork/waw-code-cli/commit/a41c7f8c25b85da7a6a6a272a3b58ad7da673226) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - `web.fetch` refuses addresses of this computer and private networks also behind a redirect or a domain name, gives up after 30 seconds, reads pages in their own encoding and leaves menus out.

- [`d10293e`](https://github.com/WebArtWork/waw-code-cli/commit/d10293e6f8cb36e571908ba3d462aa899f52027c) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - When the app or wawServer starts wawCode with a workspaces folder, a session without a project works in that folder instead of in whatever folder the agent was started from, so cloned repositories and new files land with the projects.

## 0.4.1

### Patch Changes

- [#4](https://github.com/WebArtWork/waw-code-cli/pull/4) [`ef40ef7`](https://github.com/WebArtWork/waw-code-cli/commit/ef40ef7df152b83bb3ea9a3e844f2647b3110b27) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - The package now ships `AI.md` (the command, flags, environment variables, tools and traps, for coding agents that install or script wawCode) and `BREAKING.md` (the list of changes people who use wawCode must make; none so far).

## 0.4.0

### Minor Changes

- [`05e011e`](https://github.com/WebArtWork/waw-code-cli/commit/05e011e9e7030cc493710075ffa71e0876bb27a2) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - wawCode can work with git in separate tools (status, diff, log, commit, branch, push) and copy a GitHub repository into the workspace (github.clone). A local model now also gets a short GitHub set (repos, file, commits).

## 0.3.0

### Minor Changes

- [`91b8b00`](https://github.com/WebArtWork/waw-code-cli/commit/91b8b0065c3105b2b9967508f22c6f51300896e2) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - New tools `files.glob` (find files by pattern) and `web.fetch` (read a web page as text; local and private addresses are refused). The agent now states its own model, version, port and start command correctly, knows it runs in Windows `cmd.exe`, and quotes real check output in its report.
