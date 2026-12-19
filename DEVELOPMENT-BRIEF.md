# wawCode developer brief

Review date: 2026-12-19. Baseline: `8aa6278`, version 0.4.1.

## Goal

wawCode is the coding agent for the IT Kamianets API, AI and APP frameworks. It should understand a developer's request, inspect the relevant project, make changes with the framework's conventions, run the appropriate checks and report the outcome. It will use the shared AI ITKP orchestration layer to assign work to suitable LLMs on phones, PCs, servers or cloud services.

The wawCode developer owns the coding workflow, domain knowledge, tools and project-level verification. The AI ITKP developer owns the model registry, routing, shared planning, distributed inference and task lifecycle.

## Current implementation

| Area | Status and evidence |
| --- | --- |
| Model providers | Claude by default or Ollama, with one provider selected when the CLI starts. Local model recommendations, context size and model keep-alive are supported. See `src/agent.ts`, `src/options.ts` and `src/config.ts`. |
| Agent execution | `@wawjs/ai-core` runs the model and tool loop, stores sessions and projects, and handles approvals, streaming and cancellation. `src/cli.ts` provides terminal chat, one-shot tasks and `--serve`. |
| Coding tools | Workspace files and commands, glob, project status, Git, GitHub and web reading. Ollama receives a smaller GitHub tool list. See `src/tools.ts`. |
| Task planning | `plan.set` and `plan.done` in `src/plan.ts` maintain an in-memory sequential checklist. The model chooses when to use it. It does not delegate steps, persist them after restart, or independently verify that a step succeeded. |
| Framework knowledge | The skills cover Angular ngx, the WAW backend, AI ITKP, Unity, Chain and workspace management. APP ITKP includes React and Vue as well as Angular. API ITKP covers the shared REST contract and its implementations. Those broader areas need updated coverage. |
| Verification | `npm test` passed all 31 tests on the reviewed commit, including scripted coding tasks, Git and the local HTTP API. Real coding tasks with live LLMs on multiple devices remain unverified. |

## Developer work

### Priority 1. Make the coding workflow reliable

- [ ] Audit the skills against the current API, AI and APP ITKP documentation and repository guides. Include Angular, React and Vue where applicable, framework package boundaries, API contracts, testing, releases and repository conventions. Prefer loading current project instructions and source at runtime over hard-coded versions.
- [ ] Establish a reliable project inspection flow before edits. Resolve the correct repository, working branch, workspace, dependencies and applicable `AGENTS.md` files.
- [ ] Make technical task steps independently verifiable. Each step should identify its target files or repository, prerequisites, intended change and checks. Use the shared orchestrator's plan and step state when it becomes available.
- [ ] Return actual command results and changes made. A failed build, test or unresolved dependency must remain visible in the task result.
- [ ] Keep write, delete, Git and shell actions subject to the established permission model.

### Priority 2. Integrate the shared AI ITKP orchestration

- [ ] Expose wawCode's domain skills and tools to the common orchestrator, with clear task capabilities such as code analysis, API design, implementation, tests and review.
- [ ] Accept structured child tasks and return structured results with changed files, evidence, checks and unresolved issues. The common orchestrator assigns models and controls dependencies, retries and completion.
- [ ] Keep `plan.set` and `plan.done` compatible during migration. Replace their temporary state with the common plan once that contract is available.
- [ ] Run any file, shell or Git operation on the authorized project host. Remote models receive only the context needed for their task and return proposals or tool calls for validation by that host.
- [ ] Preserve the existing CLI flags, environment configuration, session model selection and HTTP API compatibility. Single-model mode should continue working when no other model is available.

### Priority 3. Verify real projects

- [ ] Exercise an API ITKP project, an APP ITKP project and an AI ITKP project with a local and a stronger model. Include a cross-repository task with dependencies between the API and app.
- [ ] Use independent non-conflicting tasks for parallel work. When tasks affect the same files or contract, coordinate their order and validate the integrated result.
- [ ] Include a failing test, rejected approval, unavailable model and interrupted task in the verification scenarios.

## Example workflow

Request: add customer management to an application using API ITKP and APP ITKP.

1. Inspect repository rules, current API contracts and application structure.
2. Plan the data model, API operations and app integration. A stronger model can review the contract.
3. Implement the API and its tests. Once the contract is available, implement the app integration and related checks. Independent work may run in parallel.
4. Run tests and builds on the corresponding project hosts. Review the combined diff and report the actual outcome.

The task can be distributed between models by AI ITKP. wawCode supplies the coding-specific context, actions and acceptance checks.

## Acceptance criteria

- A simple question completes without unnecessary planning or file changes.
- A small coding change works with the current single-model configuration.
- A complex API and app task can be planned and delegated through the shared orchestrator when it is available, with coherent changes and passing checks.
- If a model becomes unavailable or a check fails, the task can be reported and resumed from verified progress without repeating successful side effects.
- Existing CLI and HTTP API tests continue passing, with additional scripted integration tests for delegation and failure handling.

The common architecture and ownership are recorded in the frameworks workspace at `ai/agent-orchestration-plan.md`.
