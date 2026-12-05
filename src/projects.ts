/**
 * projects.status: the state of every git repository in a folder, in one call. Read-only: it runs
 * fixed `git` commands (status, log, describe) and never fetches, pulls, pushes or changes anything.
 */
import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { defineTool, type Tool } from '@wawjs/ai-core';
import { confine } from '@wawjs/ai-workspace';

const run = promisify(execFile);
const MAX_REPOS = 60;

async function git(dir: string, args: string[], signal: AbortSignal): Promise<string> {
	try {
		const { stdout } = await run('git', ['-C', dir, ...args], { timeout: 15_000, windowsHide: true, signal, maxBuffer: 1_000_000 });
		return stdout.trim();
	} catch {
		return '';
	}
}

async function isRepo(dir: string): Promise<boolean> {
	try {
		await stat(join(dir, '.git'));
		return true;
	} catch {
		return false;
	}
}

async function describeRepo(dir: string, signal: AbortSignal): Promise<string> {
	const [status, last, tag] = await Promise.all([
		git(dir, ['status', '--porcelain=v1', '-b'], signal),
		git(dir, ['log', '-1', '--format=%h %s (%cr)'], signal),
		git(dir, ['describe', '--tags', '--abbrev=0'], signal),
	]);
	const lines = status.split(/\r?\n/).filter(Boolean);
	const head = (lines[0] ?? '').replace(/^## /, '') || 'unknown';
	const changes = lines.slice(1).length;
	const branch = head.split('...')[0].replace(/^No commits yet on /, '');
	const track = /\[(.+)\]$/.exec(head)?.[1];
	const upstream = head.includes('...') ? (track ?? 'in step with the remote as last fetched') : 'no upstream';
	return `${basename(dir)}: branch ${branch}, ${changes ? `${changes} uncommitted change${changes === 1 ? '' : 's'}` : 'clean'}, ${upstream}, last tag ${tag || '-'}\n  last commit: ${last || '-'}`;
}

export function projectTools(): Tool[] {
	return [
		defineTool<{ path?: string }>({
			name: 'projects.status',
			description:
				'Shows the state of every git repository directly inside a folder of the workspace (or the folder itself if it is a repository) in one call: branch, uncommitted changes, ahead or behind the remote as last fetched, last commit and latest tag. Read-only, no fetch. Use it first when asked for the status of several projects.',
			input: { type: 'object', properties: { path: { type: 'string', description: 'A folder relative to the workspace. Default: the workspace.' } }, additionalProperties: false },
			access: ['read'],
			run: async ({ path = '.' }, ctx) => {
				const { absolute } = await confine(ctx.cwd, path);
				const dirs: string[] = [];
				if (await isRepo(absolute)) dirs.push(absolute);
				else {
					const entries = await readdir(absolute, { withFileTypes: true });
					for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
						if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules' && (await isRepo(join(absolute, e.name)))) dirs.push(join(absolute, e.name));
					}
				}
				if (!dirs.length) return `No git repositories in ${path}.`;
				const shown = dirs.slice(0, MAX_REPOS);
				const lines = await Promise.all(shown.map((d) => describeRepo(d, ctx.signal)));
				return `${lines.join('\n')}${dirs.length > shown.length ? `\n... ${dirs.length - shown.length} more repositories not shown` : ''}\nRemote state is as of the last fetch; nothing was fetched.`;
			},
		}),
	];
}
