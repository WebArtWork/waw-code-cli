/**
 * projects.status: the state of every git repository in a folder, in one call. Read-only: it runs
 * fixed `git` commands (status, log, describe) and never fetches, pulls, pushes or changes anything.
 */
import { execFile } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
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

const LOCKFILES: [string, string][] = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lock', 'bun'], ['bun.lockb', 'bun'], ['package-lock.json', 'npm']];
const SCRIPTS = ['build', 'test', 'lint', 'start', 'dev', 'serve'];

async function exists(path: string): Promise<boolean> {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

/** A remote address with any user name or password removed, so a token in the URL never reaches the model. */
export function cleanRemote(url: string): string {
	return url.replace(/^(\w+:\/\/)[^/@\s]+@/, '$1');
}

/** What to know before editing: the repository, its branch, how it builds and tests, and its guides. */
export async function inspectProject(cwd: string, path: string, signal: AbortSignal): Promise<string> {
	const { absolute } = await confine(cwd, path);
	if (!(await stat(absolute).catch(() => undefined))?.isDirectory()) throw new Error(`There is no folder ${path} in the workspace. Use a path from files.list, or the full path of a folder the user attached.`);
	const top = await git(absolute, ['rev-parse', '--show-toplevel'], signal);
	const root = top ? resolve(top) : absolute;
	const inside = relative(resolve(cwd), root);
	const boundary = inside.startsWith('..') ? absolute : root;
	const lines: string[] = [];
	if (!top) {
		lines.push(`${path}: not inside a git repository.`);
	} else {
		const [branch, remote, last, dirty] = await Promise.all([
			git(root, ['rev-parse', '--abbrev-ref', 'HEAD'], signal),
			git(root, ['remote', 'get-url', 'origin'], signal),
			git(root, ['log', '-1', '--format=%h %s'], signal),
			git(root, ['status', '--porcelain'], signal),
		]);
		const changes = dirty.split(/\r?\n/).filter(Boolean).length;
		lines.push(`repository: ${basename(root)} (${relative(resolve(cwd), root) || '.'})`);
		lines.push(`branch: ${branch || 'unknown'}, ${changes ? `${changes} uncommitted change${changes === 1 ? '' : 's'}` : 'clean'}`);
		lines.push(`remote: ${remote ? cleanRemote(remote) : 'none'}`);
		lines.push(`last commit: ${last || '-'}`);
	}
	const manager = (await Promise.all(LOCKFILES.map(async ([file, name]) => ((await exists(join(boundary, file))) ? name : '')))).find(Boolean);
	try {
		const pkg = JSON.parse((await readFile(join(boundary, 'package.json'), 'utf8')).replace(/^\ufeff/, '')) as {
			name?: string;
			version?: string;
			scripts?: Record<string, string>;
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
		};
		lines.push(`package: ${pkg.name ?? '-'} ${pkg.version ?? ''}, manager: ${manager ?? 'npm (no lockfile)'}`.replace(/ ,/, ','));
		const scripts = SCRIPTS.flatMap((name) =>
			Object.entries(pkg.scripts ?? {})
				.filter(([key]) => key === name || key.startsWith(`${name}:`))
				.map(([key, command]) => `${key}: ${command}`),
		);
		lines.push(`scripts: ${scripts.length ? scripts.join(' | ') : 'none of build, test, lint, start'}`);
		const waw = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).filter(([name]) => name.startsWith('@wawjs/'));
		if (waw.length) lines.push(`@wawjs packages: ${waw.map(([name, range]) => `${name}@${range}`).join(', ')}`);
	} catch (error) {
		if (error instanceof SyntaxError) lines.push(`package.json is broken: ${error.message}`);
		else lines.push(manager ? `no package.json here, lockfile of ${manager} found` : 'no package.json here');
	}
	// Guides from the folder asked about up to the repository root: the closest one wins on conflict.
	const guides: string[] = [];
	for (let dir = absolute; ; dir = dirname(dir)) {
		for (const name of ['AGENTS.md', 'CLAUDE.md']) {
			if (await exists(join(dir, name))) guides.push(relative(resolve(cwd), join(dir, name)).replace(/\\/g, '/'));
		}
		if (dir === boundary || dirname(dir) === dir) break;
	}
	lines.push(`guides to read first (closest first): ${guides.length ? guides.join(', ') : 'none found'}`);
	return lines.join('\n');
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
				if (!(await stat(absolute).catch(() => undefined))?.isDirectory()) return { output: `There is no folder ${path} in the workspace.`, isError: true };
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
		defineTool<{ path?: string }>({
			name: 'project.inspect',
			description:
				'Shows what to know before editing one project: its repository root, branch, uncommitted changes, remote address, package manager, build and test scripts, @wawjs packages and the AGENTS.md or CLAUDE.md files to read first. Read-only. Call it first when asked to change code in a folder.',
			input: { type: 'object', properties: { path: { type: 'string', description: 'The project folder relative to the workspace. Default: the workspace.' } }, additionalProperties: false },
			access: ['read'],
			run: ({ path = '.' }, ctx) => inspectProject(ctx.cwd, path, ctx.signal),
		}),
	];
}
