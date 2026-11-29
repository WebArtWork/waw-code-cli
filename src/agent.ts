/**
 * wawCode: a coding agent for the Web Art Work and IT Kamianets frameworks.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgent, FileSessionStore, sessionFolder, type Provider, type SessionStore } from '@wawjs/ai-core';
import { anthropic } from '@wawjs/ai-anthropic';
import { ollama } from '@wawjs/ai-ollama';
import { tools } from './tools.js';

export const config = {
	name: 'waw-code',
	version: '0.1.0',
	description:
		'a coding agent that knows the Web Art Work and IT Kamianets frameworks: Angular ngx packages and templates, the WAW backend, the Unity 3D engine, the AI framework and the chain framework',
	prompts: 'prompts',
	rules: 'rules',
	skills: 'skills',
};

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Claude through the Anthropic API by default (WAW_CODE_MODEL picks another Claude model);
 * WAW_CODE_PROVIDER=ollama runs a local coding model instead.
 */
export function defaultProvider(env: NodeJS.ProcessEnv = process.env): Provider {
	if (env.WAW_CODE_PROVIDER === 'ollama') return ollama({ model: env.WAW_CODE_MODEL ?? 'auto', purpose: 'code', options: { num_ctx: 32768 } });
	return anthropic({ ...(env.WAW_CODE_MODEL ? { model: env.WAW_CODE_MODEL } : {}), effort: 'high' });
}

export function buildAgent(options: { provider?: Provider; sessions?: SessionStore; cwd?: string } = {}) {
	const cwd = resolve(options.cwd ?? process.cwd());
	return createAgent({
		name: config.name,
		version: config.version,
		description: config.description,
		provider: options.provider ?? defaultProvider(),
		tools: tools(cwd),
		baseDir: packageRoot,
		prompts: config.prompts,
		rules: config.rules,
		skills: config.skills,
		system: `The workspace folder for this session is ${cwd}. File paths in tools are relative to it.`,
		cwd,
		maxSteps: 60,
		sessions: options.sessions ?? new FileSessionStore(sessionFolder(config.name)),
	});
}
