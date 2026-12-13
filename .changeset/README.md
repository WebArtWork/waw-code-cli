# Changesets

Every pull request that changes what ships (`src/`, `prompts/`, `rules/`, `skills/`, `package.json`,
`README.md`, `LICENSE`) adds a changeset: a file `.changeset/<topic>.md` with the package, `patch` (fix) or
`minor` (feature), and one or two sentences for the people who use wawCode. The Release workflow collects them
into the pull request "chore(release): publish"; merging that pull request publishes to npm. See
`CONTRIBUTING.md`.
