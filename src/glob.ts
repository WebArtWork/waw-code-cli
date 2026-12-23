/**
 * files.glob: finds file paths by a pattern such as `src/**\/*.ts`, in the whole folder tree at once.
 * It skips the folders the other file tools skip (node_modules, .git, dist ...).
 */
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { defineTool, type Tool } from '@wawjs/ai-core';
import { confine, globToRegExp, IGNORED } from '@wawjs/ai-workspace';

const MAX_VISITED = 20_000;

export function globTools(): Tool[] {
	return [
		defineTool<{ pattern: string; path?: string; limit?: number }>({
			name: 'files.glob',
			description:
				'Finds file paths by a glob pattern in a folder and everything below it, for example "**/*.test.ts" or "src/**/*.component.ts". Faster than listing folders one by one. Skips node_modules, .git, dist and similar folders.',
			input: {
				type: 'object',
				properties: {
					pattern: { type: 'string', description: 'A glob: * matches within a folder, ** across folders.' },
					path: { type: 'string', description: 'A folder relative to the workspace. Default: the workspace.' },
					limit: { type: 'integer', minimum: 1, maximum: 200, description: 'The most paths to return. Default 100.' },
				},
				required: ['pattern'],
				additionalProperties: false,
			},
			access: ['read'],
			run: async ({ pattern, path = '.', limit = 100 }, ctx) => {
				const { absolute } = await confine(ctx.cwd, path);
				if (!(await stat(absolute).catch(() => undefined))?.isDirectory()) return { output: `There is no folder ${path} in the workspace.`, isError: true };
				const clean = pattern.replace(/\\/g, '/').replace(/^(?:\.?\/)+/, '');
				const matcher = globToRegExp(clean.includes('/') ? clean : `**/${clean}`);
				const found: string[] = [];
				let visited = 0;
				const walk = async (dir: string, rel: string): Promise<void> => {
					if (found.length >= limit || visited > MAX_VISITED || ctx.signal.aborted) return;
					let entries;
					try {
						entries = await readdir(dir, { withFileTypes: true });
					} catch {
						return;
					}
					entries.sort((a, b) => a.name.localeCompare(b.name));
					for (const entry of entries) {
						visited++;
						const relPath = rel ? `${rel}/${entry.name}` : entry.name;
						if (entry.isDirectory()) {
							if (!IGNORED.has(entry.name)) await walk(join(dir, entry.name), relPath);
						} else if (matcher.test(relPath)) {
							found.push(relPath);
							if (found.length >= limit) return;
						}
					}
				};
				await walk(absolute, '');
				if (!found.length) return `No files match ${pattern}.`;
				return `${found.join('\n')}${found.length >= limit ? `\n... (stopped at ${limit}; narrow the pattern or the folder)` : ''}`;
			},
		}),
	];
}
