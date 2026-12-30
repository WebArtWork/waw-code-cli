/**
 * wawCode: a coding agent for the Web Art Work and IT Kamianets frameworks.
 */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentFolder, createAgent, FileProjectStore, FileSessionStore, type ProjectStore, type Provider, type SessionStore } from '@wawjs/ai-core';
import { ollama } from '@wawjs/ai-ollama';
import { AttachmentStore, explainAttachments, withAttachments } from './attachments.js';
import { config, localContext } from './config.js';
import { fitsContext } from './context.js';
import { patientFetch } from './fetch.js';
import { forgetsClaude, isClaudeModel, pickedWaw, prefersWaw, withNotes } from './models.js';
import { PlanStore } from './plan.js';
import { withoutReports, withWorkReport } from './report.js';
import { toolsFor } from './tools.js';

export { config };

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Local models through Ollama: the model asked for, else a downloaded waw LLM. `notes: false` leaves out the notes about its weaknesses. */
export function makeProvider(model?: string, { notes = true }: { notes?: boolean } = {}): Provider {
	// Thinking is off: a model such as qwen3 otherwise thinks for minutes on a processor and its thoughts are never shown.
	// WAW_CODE_THINK=on turns it back on.
	// The context is what makes a local model slow: its cache lives in video memory, and on a small card (4 GB) a 32k
	// context pushes more than half of the model onto the processor. 12k is the default; WAW_CODE_CTX changes it.
	// The model stays loaded for 30 minutes, so the next task does not wait for it to load again.
	const context = localContext();
	const local = ollama({
		model: model ?? 'auto',
		purpose: 'code',
		think: process.env.WAW_CODE_THINK === 'on',
		keepAlive: '30m',
		options: { num_ctx: context },
		fetch: patientFetch,
	});
	const fitted = fitsContext(local, context);
	const noted = notes ? withNotes(fitted) : fitted;
	return forgetsClaude(model && model !== 'auto' ? noted : prefersWaw(noted));
}

/** The provider with the model of WAW_CODE_MODEL. */
export function defaultProvider(env: NodeJS.ProcessEnv = process.env): Provider {
	return makeProvider(isClaudeModel(env.WAW_CODE_MODEL) ? undefined : env.WAW_CODE_MODEL || undefined);
}

/** Facts the model must not guess: who it is, which model runs it, where it runs. */
export function identityLine(provider: Provider, env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): string {
	const model = isClaudeModel(env.WAW_CODE_MODEL) ? '' : env.WAW_CODE_MODEL || '';
	const os = platform === 'win32' ? 'Windows (commands run in cmd.exe: there is no grep, ls or cat; use the files tools to list, read and search)' : platform;
	return `You are wawCode ${config.version}; a question about wawCode is a question about you, so answer it from these facts without asking which system is meant. Your language model runs through ${provider.name}${model ? `, model ${model}` : ''}; if asked which model you are, say that and nothing more, and never name a model or company you were not told. It runs on ${os}. Your API listens on port ${config.port} by default and starts with the command waw-code --serve (flags: --port, --home, --workspaces, --token-file, --no-setup). waw-code alone opens a chat in the terminal, and waw-code "a task" runs one task.`;
}

export interface BuildOptions {
	provider?: Provider;
	/** The data folder; sessions and projects go in its sessions/ and projects/ folders. */
	home?: string;
	sessions?: SessionStore;
	projects?: ProjectStore;
	/** Where sessions outside a project work. Default: the current folder. */
	cwd?: string;
	/** The root of project folders (servers). */
	workspaces?: string;
}

export function buildAgent(options: BuildOptions = {}) {
	const home = options.home ?? agentFolder(config.name);
	const cwd = resolve(options.cwd ?? process.cwd());
	const provider = options.provider ?? defaultProvider();
	// Plans are saved next to the sessions; an agent whose sessions live elsewhere (tests) and has no home keeps them in memory.
	const attachments = new AttachmentStore();
	const plans = new PlanStore(options.home || !options.sessions ? join(home, 'plans') : undefined, (id, path, at) => resolve(at, attachments.named(id, path, at)));
	const agent = createAgent({
		name: config.name,
		version: config.version,
		description: config.description,
		provider: explainAttachments(withoutReports(provider)),
		tools: toolsFor(provider.name, process.env, { plans, attachments }),
		baseDir: packageRoot,
		prompts: config.prompts,
		rules: config.rules,
		skills: config.skills,
		// A project session gets its own folder from ai-core, which then names it after this line.
		system: `${identityLine(provider)} The workspace folder for this session is ${cwd} unless a line below names another. File paths in tools are relative to it.`,
		cwd,
		maxSteps: config.maxSteps,
		sessions: options.sessions ?? new FileSessionStore(join(home, 'sessions')),
		projects: options.projects ?? new FileProjectStore(join(home, 'projects')),
		...(options.workspaces ? { workspaces: options.workspaces } : {}),
	});
	// 'auto' says nothing about who did the work: apps show and save the model that really runs.
	const info = agent.info.bind(agent);
	agent.info = async () => {
		const about = await info();
		return about.model === 'auto' ? { ...about, model: (await pickedWaw()) ?? about.model } : about;
	};
	const deleteSession = agent.deleteSession.bind(agent);
	agent.deleteSession = async (id) => {
		await deleteSession(id);
		plans.delete(id);
		attachments.delete(id);
	};
	return withWorkReport(withAttachments(agent, attachments), plans);
}
