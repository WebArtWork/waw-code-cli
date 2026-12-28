---
'@wawjs/waw-code': minor
---

wawCode runs on local models only. Claude with an Anthropic API key is removed; for Claude, Codex or Grok with your own
subscription, add an account to a wawCode device. When no model is chosen, a downloaded waw LLM (Qwen, then Phi) is used.
An installation that still has the old settings starts with a local model and says so.
Everything a task reads goes to the Ollama server of `OLLAMA_HOST`: this computer, unless you set another address.
