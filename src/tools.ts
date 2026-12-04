/**
 * wawCode's tools: the workspace (files and commands) of each session's folder: its project's folder
 * on a server, or the folder wawCode was started in.
 */
import type { Tool } from '@wawjs/ai-core';
import { workspaceTools } from '@wawjs/ai-workspace';
import { config } from './config.js';

export const tools: Tool[] = workspaceTools(config.workspace);
