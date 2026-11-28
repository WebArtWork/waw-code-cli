---
name: chain-framework
description: Working on the IT Kamianets Chain Framework: Cosmos SDK modules in Go (blockchain-*), the TypeScript client, the chain constructor, wCoin, and the chain.itkamianets.com site.
---

# IT Kamianets Chain Framework

Read `chain/roadmap.md` first: where things are, target versions, the replace block every Go module
needs, open owner decisions, how to continue, and a long list of traps already found.

## Where things are

- Docs site (Angular 22): `chain/chain.itkamianets.com`, deployed from `master`.
- Go repositories: in WSL Ubuntu, `~/chain/<repo>` (Windows path `\\wsl.localhost\Ubuntu\home\<user>\chain\<repo>`).
  Run Go commands inside WSL.
- Packages: blockchain-core, blockchain-chain (chain.yaml spec and tools), blockchain-token,
  blockchain-testing, blockchain-identity, blockchain-rewards, blockchain-ibc, blockchain-client
  (TypeScript), blockchain-constructor-chain (the chain template). wCoin requirements:
  `chain/wcoin-requirements.md`.

## Stack

Cosmos SDK v0.55, CometBFT v0.40, ibc-go v11, Ignite CLI v30 (Cosmos commands are `ignite cosmos ...`),
Go 1.27, buf, Node.js 26, TypeScript 7, CosmJS 0.39.

## Checks

- Go: `go vet ./... && go test -race ./...`; regenerate protobuf with `make proto-gen`.
- Site: update `src/data/catalog/packages.json`, `src/data/docs/docs.json` and `src/i18n/ua.json`, then
  `npm run build`.
- Editing files over `\\wsl.localhost` from Windows drops the executable bit: `chmod +x` scripts before
  committing. Never use `NAME` as a shell variable in WSL.
