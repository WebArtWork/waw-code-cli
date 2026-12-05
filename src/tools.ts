/**
 * wawCode's tools: the workspace (files and commands) of each session's folder: its project's folder
 * on a server, or the folder wawCode was started in; and read-only GitHub tools for the state of projects.
 */
import type { Tool } from '@wawjs/ai-core';
import { workspaceTools } from '@wawjs/ai-workspace';
import { config } from './config.js';
import { githubTools } from './github.js';
import { projectTools } from './projects.js';

export const tools: Tool[] = [...workspaceTools(config.workspace), ...projectTools(), ...githubTools()];
