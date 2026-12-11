/**
 * wawCode: a coding agent for the Web Art Work and IT Kamianets frameworks.
 */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentFolder, createAgent, FileProjectStore, FileSessionStore, type ProjectStore, type Provider, type SessionStore } from '@wawjs/ai-core';
import { anthropic } from '@wawjs/ai-anthropic';
import { ollama } from '@wawjs/ai-ollama';
import { config } from './config.js';
import { toolsFor } from './tools.js';

export { config };

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Claude through the Anthropic API by default; 'ollama' runs a local coding model instead. */
export function makeProvider(provider: 'ollama' | 'anthropic' = config.provider, model?: string): Provider {
	// Thinking is off: a model such as qwen3 otherwise thinks for minutes on a processor and its thoughts are never shown.
	// WAW_CODE_THINK=on turns it back on.
	if (provider === 'ollama') return ollama({ model: model ?? 'auto', purpose: 'code', think: process.env.WAW_CODE_THINK === 'on', options: { num_ctx: 32768 } });
	return anthropic({ ...(model ? { model } : {}), effort: 'high' });
}

/** The provider from WAW_CODE_PROVIDER and WAW_CODE_MODEL. */
export function defaultProvider(env: NodeJS.ProcessEnv = process.env): Provider {
	return makeProvider(env.WAW_CODE_PROVIDER === 'ollama' ? 'ollama' : 'anthropic', env.WAW_CODE_MODEL || undefined);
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
	return createAgent({
		name: config.name,
		version: config.version,
		description: config.description,
		provider,
		tools: toolsFor(provider.name),
		baseDir: packageRoot,
		prompts: config.prompts,
		rules: config.rules,
		skills: config.skills,
		// A project session gets its own folder from ai-core, which then names it after this line.
		system: `The workspace folder for this session is ${cwd} unless a line below names another. File paths in tools are relative to it.`,
		cwd,
		maxSteps: config.maxSteps,
		sessions: options.sessions ?? new FileSessionStore(join(home, 'sessions')),
		projects: options.projects ?? new FileProjectStore(join(home, 'projects')),
		...(options.workspaces ? { workspaces: options.workspaces } : {}),
	});
}
