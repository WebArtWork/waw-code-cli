/**
 * wawCode's tools: the workspace (files and commands) of the folder it was started in.
 */
import type { Tool } from 'ai-core';
import { workspaceTools } from 'ai-workspace';

export function tools(root: string): Tool[] {
	return workspaceTools({ root, commandTimeoutSec: 600, maxOutput: 40_000 });
}
