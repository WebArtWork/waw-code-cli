/**
 * wawCode's tools: the workspace (files and commands) of each session's folder: its project's folder
 * on a server, or the folder wawCode was started in; and read-only GitHub tools for the state of projects.
 */
import type { Tool } from '@wawjs/ai-core';
import { workspaceTools } from '@wawjs/ai-workspace';
import { config } from './config.js';
import { gitTools } from './git.js';
import { planTools, type PlanStore } from './plan.js';
import { githubTools } from './github.js';
import { globTools } from './glob.js';
import { projectTools } from './projects.js';
import { webTools } from './web.js';

const allTools = (plans?: PlanStore): Tool[] => [...workspaceTools(config.workspace), ...globTools(), ...planTools(plans), ...projectTools(), ...webTools(), ...gitTools(), ...githubTools()];

export const tools: Tool[] = allTools();

/** The GitHub tools a local model keeps: which repositories exist, one file of a repository, its latest commits. */
const LOCAL_GITHUB = new Set(['github.repos', 'github.file', 'github.commits']);

/**
 * The tools sent to the model. Every tool costs tokens on every request, and a small local model on a
 * processor spends minutes on them, so a local model gets the files, commands, git and projects tools, github.clone
 * and a short GitHub set (repos, file, commits); the other six GitHub tools stay for Claude, or for a local model
 * when WAW_CODE_TOOLS contains `github`. `plans` is where the plan tools keep their steps.
 */
export function toolsFor(provider: string, env: NodeJS.ProcessEnv = process.env, plans?: PlanStore): Tool[] {
	const tools = allTools(plans);
	if (provider !== 'ollama' || (env.WAW_CODE_TOOLS ?? '').split(',').map((s) => s.trim()).includes('github')) return tools;
	return tools.filter((tool) => !tool.name.startsWith('github.') || tool.name === 'github.clone' || LOCAL_GITHUB.has(tool.name));
}
