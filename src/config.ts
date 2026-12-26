/**
 * wawCode's settings. The flags and environment variables follow the CLI Agent starter
 * (ai-constructor-cli), so `ai-server` starts wawCode like any other agent.
 */
import { readFileSync } from 'node:fs';

/** The version of package.json, so a release by Changesets changes it everywhere in one place. */
const version: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** The context of a local model in tokens: WAW_CODE_CTX, else a size that keeps it in the memory of a small video card. */
export function localContext(env: NodeJS.ProcessEnv = process.env): number {
	const ctx = Number(env.WAW_CODE_CTX);
	return Number.isInteger(ctx) && ctx >= 2048 ? ctx : 12288;
}

export const config = {
	/** The command name, also the data folder (~/.waw-code) and the agent name apps see. */
	name: 'waw-code',
	version,
	description:
		'a coding agent that knows the Web Art Work and IT Kamianets frameworks: Angular ngx packages and templates, the WAW backend, the Unity 3D engine, the AI framework and the chain framework',
	/** Environment variables: WAW_CODE_PROVIDER, WAW_CODE_MODEL, WAW_CODE_PORT and so on. */
	envPrefix: 'WAW_CODE',
	/** Where `--serve` listens unless told otherwise; the wawCode app suggests this address. */
	port: 53012,
	/** Web apps allowed to call the API from a browser: the wawCode app: in development and the site. */
	corsOrigins: ['http://localhost:4200', 'https://code.webart.work'],
	/** Claude by default; WAW_CODE_PROVIDER=ollama runs a local coding model. */
	provider: 'anthropic' as 'ollama' | 'anthropic',
	/** Files and commands in the session's folder; writes, deletes and commands ask first. */
	workspace: { commandTimeoutSec: 600, maxOutput: 40_000 },
	maxSteps: 60,
	prompts: 'prompts',
	rules: 'rules',
	skills: 'skills',
};
