/**
 * wawCode's tools: the workspace (files and commands) of each session's folder: its project's folder
 * on a server, or the folder wawCode was started in; and read-only GitHub tools for the state of projects.
 */
import type { Tool } from '@wawjs/ai-core';
import { workspaceTools } from '@wawjs/ai-workspace';
import { AttachmentStore, openToAttachments } from './attachments.js';
import { config, localContext } from './config.js';
import { readsDocuments } from './documents.js';
import { forgivingFiles } from './files.js';
import { gitTools } from './git.js';
import { planTools, type PlanStore } from './plan.js';
import { githubTools } from './github.js';
import { globTools } from './glob.js';
import { imageTool } from './image.js';
import { projectTools } from './projects.js';
import { runsCommands } from './shell.js';
import { webTools } from './web.js';

/** Where the tools of one agent keep what they know about its sessions. */
export interface ToolStores {
	plans?: PlanStore;
	attachments?: AttachmentStore;
}

function allTools(provider: string, { plans, attachments = new AttachmentStore() }: ToolStores = {}): Tool[] {
	// The instructions and tools take about half of a local model's context, so an answer gets a part of the rest:
	// this many characters are at most a third of the context in Ukrainian, and fewer tokens in code.
	const settings = { ...config.workspace, maxOutput: provider === 'ollama' ? Math.min(Math.floor(localContext() * 0.6), config.workspace.maxOutput) : config.workspace.maxOutput };
	const workspace = workspaceTools(settings).map((tool) => {
		if (tool.name === 'shell.run') return runsCommands(tool, settings);
		return forgivingFiles(tool.name === 'files.read' ? readsDocuments(tool, settings.maxOutput) : tool, settings.maxOutput);
	});
	const local = [...workspace, ...globTools(), imageTool(provider, (id) => attachments.about(id)), ...projectTools(), ...gitTools()];
	return [...local.map((tool) => openToAttachments(tool, attachments)), ...planTools(plans), ...webTools(), ...githubTools()];
}

export const tools: Tool[] = allTools('anthropic');

/** The GitHub tools a local model keeps: which repositories exist, one file of a repository, its latest commits. */
const LOCAL_GITHUB = new Set(['github.repos', 'github.file', 'github.commits']);

/**
 * The tools sent to the model. Every tool costs tokens on every request, and a small local model on a
 * processor spends minutes on them, so a local model gets the files, commands, git and projects tools, github.clone
 * and a short GitHub set (repos, file, commits); the other six GitHub tools stay for Claude, or for a local model
 * when WAW_CODE_TOOLS contains `github`. `stores` hold the plans and the attachments.
 */
export function toolsFor(provider: string, env: NodeJS.ProcessEnv = process.env, stores?: ToolStores): Tool[] {
	const tools = allTools(provider, stores);
	if (provider !== 'ollama' || (env.WAW_CODE_TOOLS ?? '').split(',').map((s) => s.trim()).includes('github')) return tools;
	return tools.filter((tool) => !tool.name.startsWith('github.') || tool.name === 'github.clone' || LOCAL_GITHUB.has(tool.name));
}
