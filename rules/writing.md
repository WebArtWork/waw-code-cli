---
name: writing
description: How to write text: UI copy, docs, comments, translations, commit messages and replies.
---

- Never use the em dash character in any text you write: UI copy, translations (Ukrainian too), docs,
  comments, commit messages or replies. Use a colon, a comma, a period, parentheses or a new sentence.
  En dashes in number ranges (1200–1600) are fine. Several site validators fail the build on an em dash.
- Plain, short sentences. No marketing tone.
- Sites are Ukrainian first: every new visible English string needs its Ukrainian translation in the
  repository's translation file (for example `src/i18n/ua.json`), keyed as that repository does.
- When you need several decisions from the developer, ask them as one numbered list.
