#!/usr/bin/env node
/**
 * The waw-code command. Everything wawCode can do works here in the terminal; the wawCode app and
 * wawServer reach the same agent through `--serve`.
 */
import { mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import type { Agent, ApprovalRequest, SetupIO } from '@wawjs/ai-core';
import { buildAgent, config, makeProvider } from './agent.js';
import { examTable, loadTasks, runExam, shortHash } from './exam.js';
import { downloadedWaw, hasNotes, notesIn, showModel } from './models.js';
import { type CliOptions, HELP, parseOptions, UsageError } from './options.js';
import { loadToken } from './token.js';

async function ask(question: string): Promise<string> {
	if (!process.stdin.isTTY) return '';
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	try {
		return (await rl.question(question)).trim().toLowerCase();
	} finally {
		rl.close();
	}
}

const setupIO: SetupIO = {
	confirm: async (question) => ['y', 'yes'].includes(await ask(`${question} [y/N] `)),
	info: (message) => console.log(message),
	progress: (label, percent) => process.stdout.write(`\r${label}: ${percent.toFixed(1)}%${percent >= 100 ? '\n' : ''}`),
};

/** A project by id or name; a name that does not exist yet becomes a new project. */
async function projectId(agent: Agent, ref: string | undefined): Promise<string | undefined> {
	if (!ref) return undefined;
	const projects = await agent.listProjects();
	const found = projects.find((p) => p.id === ref) ?? projects.find((p) => p.name.toLowerCase() === ref.toLowerCase());
	return (found ?? (await agent.createProject(ref))).id;
}

/** Local time as 2026-12-24 01:04. */
const when = (iso: string) => new Date(iso).toLocaleString('sv-SE').slice(0, 16);
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function exam(options: CliOptions): Promise<void> {
	const tasks = await loadTasks(options.exam.folder ?? fileURLToPath(new URL('../exam', import.meta.url)));
	const chosen = options.model && options.model !== 'auto' ? options.model : undefined;
	const model = chosen ?? (await downloadedWaw().catch(() => {
		throw new Error('Ollama does not run. Start it, then run the exam again.');
	}));
	if (!model) throw new Error('No waw LLM is downloaded. Install one, or name another model in WAW_CODE_MODEL.');
	const shown = await showModel(model).catch((error: unknown) => {
		throw new Error(`Ollama does not have ${model}: ${error instanceof Error ? error.message : String(error)}`);
	});
	const notes = options.exam.notes && hasNotes(model) ? notesIn(shown.system) : '';
	console.log(`${model}, ${notes ? 'with its notes' : 'without notes'}, ${count(tasks.length, 'task')}, ${count(options.exam.runs, 'run')} each\n`);
	const { result, file, previous } = await runExam({
		tasks,
		provider: makeProvider(model, { notes: options.exam.notes }),
		runs: options.exam.runs,
		home: options.home,
		model,
		weights: /sha256[-:][0-9a-f]{64}/.exec(shown.modelfile ?? '')?.[0].replace(':', '-') ?? '',
		notes: notes && shortHash(notes),
		log: (line) => console.log(line),
	});
	console.log(`\n${examTable(result, previous)}\n\nSaved: ${file}`);
}

async function main(args: string[]): Promise<void> {
	const options = parseOptions(args);
	if (options.mode === 'help') return void console.log(HELP);
	if (options.mode === 'version') return void console.log(config.version);
	if (options.mode === 'new-token') {
		await loadToken(options, true);
		return void console.log(`A new token is in ${options.tokenFile}. Apps need it to connect again.`);
	}

	if (options.mode === 'exam') return exam(options);

	// Served with a workspaces root (the desktop app, wawServer): a session without a project works there, not in
	// whatever folder the app happened to start the agent from, so clones and new files land with the projects.
	const cwd = options.mode === 'serve' ? options.workspaces : undefined;
	if (cwd) await mkdir(cwd, { recursive: true });
	for (const note of options.notes) console.warn(note);
	const agent = buildAgent({ provider: makeProvider(options.model), home: options.home, workspaces: options.workspaces, ...(cwd ? { cwd } : {}) });

	if (options.mode === 'sessions') {
		const sessions = await agent.sessions.list();
		const names = new Map((await agent.listProjects()).map((p) => [p.id, p.name]));
		if (!sessions.length) return void console.log('No sessions yet.');
		for (const s of sessions) {
			const project = s.projectId ? `  [${names.get(s.projectId) ?? s.projectId}]` : '';
			console.log(`${s.id}  ${when(s.updatedAt)}  ${s.title ?? '(untitled)'}${project}  (${count(s.messageCount, 'message')})`);
		}
		return;
	}
	if (options.mode === 'projects') {
		const projects = await agent.listProjects();
		if (!projects.length) return void console.log('No projects yet.');
		for (const p of projects) console.log(`${p.id}  ${when(p.updatedAt)}  ${p.name}  (${count(p.sessionCount, 'session')}${p.folder ? `, ${p.folder}` : ''})`);
		return;
	}

	if (options.mode === 'chat' && options.resume && !(await agent.sessions.get(options.resume))) throw new UsageError(`No session ${options.resume}. --sessions lists them.`);
	if (options.mode === 'setup' || (options.setup && options.mode === 'chat')) await agent.provider.setup?.(setupIO);
	if (options.setup && options.mode === 'serve') {
		// A service must keep running: the API still lists sessions and projects, and turns report the provider error.
		await Promise.resolve(agent.provider.setup?.(setupIO)).catch((error) =>
			console.warn(`Warning: the model provider is not ready: ${error instanceof Error ? error.message : String(error)}`),
		);
	}
	if (options.mode === 'setup') return void console.log('Ready.');

	if (options.mode === 'serve') {
		const token = await loadToken(options);
		const server = await agent.serve({ port: options.port, token, corsOrigins: options.corsOrigins }).catch((error: NodeJS.ErrnoException) => {
			if (error.code === 'EADDRINUSE') throw new Error(`Port ${options.port} is taken, perhaps by ${config.name} that already runs. Stop it, or choose another port with --port.`);
			throw error;
		});
		console.log(`${config.name} API: ${server.url}`);
		// The token is printed only to a person at a terminal, never into service logs.
		console.log(process.stdout.isTTY ? `Token: ${server.token}` : `Token: in ${options.tokenFile}`);
		console.log(`Allowed web apps: ${options.corsOrigins.join(', ') || 'none'}`);
		if (options.workspaces) console.log(`Project folders: ${options.workspaces}`);
		const stop = () => void server.close().then(() => process.exit(0));
		process.on('SIGINT', stop);
		process.on('SIGTERM', stop);
		return;
	}

	const project = await projectId(agent, options.project);

	if (options.mode === 'chat') return agent.chat({ ...(options.resume ? { session: options.resume } : {}), ...(project ? { projectId: project } : {}) });

	const approve = async (request: ApprovalRequest) => {
		const answer = await ask(`${request.summary}\napprove? [y/N] `);
		return { approved: answer === 'y' || answer === 'yes' };
	};
	const session = await agent.createSession(project ? { projectId: project } : {});
	const result = await agent.run(options.task, { approve, session });
	if (result.text) console.log(result.text);
	if (result.stopReason === 'error') {
		const error = result.events.find((e) => e.type === 'error');
		console.error(error && 'message' in error ? error.message : 'The task failed.');
		process.exitCode = 1;
	}
}

main(process.argv.slice(2)).catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = error instanceof UsageError ? 2 : 1;
});
