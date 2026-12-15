# @wawjs/waw-code

## 0.4.1

### Patch Changes

- [#4](https://github.com/WebArtWork/waw-code-cli/pull/4) [`ef40ef7`](https://github.com/WebArtWork/waw-code-cli/commit/ef40ef7df152b83bb3ea9a3e844f2647b3110b27) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - The package now ships `AI.md` (the command, flags, environment variables, tools and traps, for coding agents that install or script wawCode) and `BREAKING.md` (the list of changes people who use wawCode must make; none so far).

## 0.4.0

### Minor Changes

- [`05e011e`](https://github.com/WebArtWork/waw-code-cli/commit/05e011e9e7030cc493710075ffa71e0876bb27a2) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - wawCode can work with git in separate tools (status, diff, log, commit, branch, push) and copy a GitHub repository into the workspace (github.clone). A local model now also gets a short GitHub set (repos, file, commits).

## 0.3.0

### Minor Changes

- [`91b8b00`](https://github.com/WebArtWork/waw-code-cli/commit/91b8b0065c3105b2b9967508f22c6f51300896e2) Thanks [@OlefirenkoKristina](https://github.com/OlefirenkoKristina)! - New tools `files.glob` (find files by pattern) and `web.fetch` (read a web page as text; local and private addresses are refused). The agent now states its own model, version, port and start command correctly, knows it runs in Windows `cmd.exe`, and quotes real check output in its report.
