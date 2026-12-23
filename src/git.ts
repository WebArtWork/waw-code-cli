/**
 * git.status, git.diff, git.log, git.commit, git.branch, git.push and github.clone: git as separate,
 * short tools instead of one shell.run, so each asks for the right permission and returns a short answer.
 * They run fixed `git` commands in the session's folder (or a repository folder inside it), never ask for a
 * password, never force a push and never touch a folder outside the workspace.
 */
import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { relative } from 'node:path';
import { promisify } from 'node:util';
import { defineTool, type Tool } from '@wawjs/ai-core';
import { confine } from '@wawjs/ai-workspace';

const run = promisify(execFile);
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH = /^(?!-)[\p{L}\p{N}._/-]{1,100}$/u;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}\n... (${text.length - max} more characters cut)` : text);

export interface GitOptions {
	/** For tests: the git program. Default: git. */
	program?: string;
	maxOutput?: number;
	/** A token or a function returning it, for cloning private repositories. Default: the environment. */
	token?: string | (() => string | undefined);
}

export function gitTools(options: GitOptions = {}): Tool[] {
	const program = options.program ?? 'git';
	const max = options.maxOutput ?? 12_000;
	const token = () => {
		if ('token' in options) return typeof options.token === 'function' ? options.token() : options.token;
		return process.env.WAW_CODE_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN;
	};

	async function git(cwd: string, args: string[], signal: AbortSignal, extraEnv: Record<string, string> = {}, timeout = 60_000): Promise<{ ok: boolean; text: string }> {
		try {
			// quotepath: names in Ukrainian stay readable instead of "\321\204".
			const { stdout, stderr } = await run(program, ['-c', 'core.quotepath=false', ...args], {
				cwd,
				timeout,
				windowsHide: true,
				signal,
				maxBuffer: 10_000_000,
				env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...extraEnv },
			});
			return { ok: true, text: `${stdout}${stderr ? `${stdout ? '\n' : ''}${stderr}` : ''}`.trim() };
		} catch (error) {
			const e = error as { stdout?: string; stderr?: string; message: string };
			return { ok: false, text: `${e.stderr ?? ''}${e.stdout ?? ''}`.trim() || e.message };
		}
	}

	const where = { path: { type: 'string', description: 'A repository folder relative to the workspace. Default: the workspace.' } } as const;

	/** The repository folder, confined to the workspace. */
	async function repoDir(cwd: string, path: string | undefined): Promise<string> {
		const { absolute } = await confine(cwd, path ?? '.');
		if (!(await stat(absolute).catch(() => undefined))?.isDirectory()) throw new Error(`There is no folder ${path} in the workspace.`);
		return absolute;
	}

	const fail = (output: string) => ({ output, isError: true as const });

	const status = defineTool<{ path?: string }>({
		name: 'git.status',
		description: 'Shows the branch and the changed files of one git repository (short form).',
		input: { type: 'object', properties: { ...where }, additionalProperties: false },
		access: ['read'],
		run: async ({ path }, ctx) => {
			const r = await git(await repoDir(ctx.cwd, path), ['status', '--short', '--branch'], ctx.signal);
			return r.ok ? clip(r.text, max) : fail(r.text);
		},
	});

	const diff = defineTool<{ path?: string; file?: string; staged?: boolean }>({
		name: 'git.diff',
		description: 'Shows the uncommitted changes of a repository as a diff. Use staged for what is already added. Use file to see one file.',
		input: {
			type: 'object',
			properties: { ...where, file: { type: 'string', description: 'One file inside the repository.' }, staged: { type: 'boolean', description: 'Show staged changes. Default false.' } },
			additionalProperties: false,
		},
		access: ['read'],
		run: async ({ path, file, staged }, ctx) => {
			const dir = await repoDir(ctx.cwd, path);
			if (file) await confine(dir, file);
			const r = await git(dir, ['diff', '--no-color', ...(staged ? ['--cached'] : []), ...(file ? ['--', file] : [])], ctx.signal);
			if (!r.ok) return fail(r.text);
			const fresh = staged ? undefined : await git(dir, ['ls-files', '--others', '--exclude-standard', ...(file ? ['--', file] : [])], ctx.signal);
			const names = fresh?.ok ? fresh.text.split(/\r?\n/).filter(Boolean) : [];
			const note = names.length ? `New files, not in this diff: ${names.slice(0, 20).join(', ')}${names.length > 20 ? ` and ${names.length - 20} more` : ''}` : '';
			return [clip(r.text, max), note].filter(Boolean).join('\n\n') || 'No changes.';
		},
	});

	const log = defineTool<{ path?: string; limit?: number }>({
		name: 'git.log',
		description: 'Lists the latest commits of the current branch: short hash, title, author and age.',
		input: { type: 'object', properties: { ...where, limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many. Default 10.' } }, additionalProperties: false },
		access: ['read'],
		run: async ({ path, limit = 10 }, ctx) => {
			const r = await git(await repoDir(ctx.cwd, path), ['log', `-${limit}`, '--format=%h %s (%an, %cr)'], ctx.signal);
			return r.ok ? clip(r.text || 'No commits.', max) : fail(r.text);
		},
	});

	const commit = defineTool<{ path?: string; message: string; files?: string[] }>({
		name: 'git.commit',
		description:
			'Stages files (all changes by default, or only the listed files) and commits them with the message. Write a plain conventional message such as "fix: handle empty list". Never add Co-Authored-By or other attribution. It does not push.',
		input: {
			type: 'object',
			properties: { ...where, message: { type: 'string', minLength: 3, description: 'The commit message.' }, files: { type: 'array', items: { type: 'string' }, description: 'Only these files. Default: every change.' } },
			required: ['message'],
			additionalProperties: false,
		},
		access: ['write'],
		summary: ({ message }) => `Commit the changes: ${message.split('\n')[0]}`,
		run: async ({ path, message, files }, ctx) => {
			if (/co-authored-by/i.test(message)) return fail('Do not add Co-Authored-By or other attribution to a commit message.');
			if (message.includes('—')) return fail('Do not use the em dash in a commit message.');
			const dir = await repoDir(ctx.cwd, path);
			for (const f of files ?? []) await confine(dir, f);
			const added = await git(dir, files?.length ? ['add', '--', ...files] : ['add', '-A'], ctx.signal);
			if (!added.ok) return fail(added.text);
			const r = await git(dir, ['commit', '-m', message], ctx.signal);
			if (!r.ok) return fail(/nothing to commit|no changes added/i.test(r.text) ? 'Nothing to commit: there are no changes.' : r.text);
			const head = await git(dir, ['log', '-1', '--format=%h %s'], ctx.signal);
			return `Committed ${head.text}`;
		},
	});

	const branch = defineTool<{ path?: string; name?: string; create?: boolean }>({
		name: 'git.branch',
		description: 'Without a name it lists the local branches. With a name it switches to that branch, or creates it from the current one when create is true.',
		input: { type: 'object', properties: { ...where, name: { type: 'string', description: 'The branch to switch to or create, for example feat/login.' }, create: { type: 'boolean', description: 'Create the branch. Default false.' } }, additionalProperties: false },
		access: ['write'],
		summary: ({ name, create }) => (name ? `${create ? 'Create and switch to' : 'Switch to'} branch ${name}` : 'List the branches'),
		run: async ({ path, name, create }, ctx) => {
			const dir = await repoDir(ctx.cwd, path);
			if (!name) {
				const r = await git(dir, ['branch', '--list', '--no-color'], ctx.signal);
				return r.ok ? clip(r.text || 'No branches.', max) : fail(r.text);
			}
			if (!BRANCH.test(name) || name.includes('..')) return fail(`"${name}" is not a usable branch name.`);
			const r = await git(dir, create ? ['switch', '-c', name] : ['switch', name], ctx.signal);
			return r.ok ? r.text || `On branch ${name}.` : fail(r.text);
		},
	});

	const push = defineTool<{ path?: string }>({
		name: 'git.push',
		description: 'Pushes the current branch to origin (sets the upstream the first time). It never forces. It uses the git sign-in already set up on this computer.',
		input: { type: 'object', properties: { ...where }, additionalProperties: false },
		access: ['network', 'write'],
		summary: () => 'Push the current branch to origin',
		run: async ({ path }, ctx) => {
			const dir = await repoDir(ctx.cwd, path);
			const r = await git(dir, ['push', '--set-upstream', 'origin', 'HEAD'], ctx.signal, {}, 120_000);
			return r.ok ? r.text || 'Pushed.' : fail(r.text);
		},
	});

	const clone = defineTool<{ repo: string; folder?: string; branch?: string }>({
		name: 'github.clone',
		description:
			'Copies a GitHub repository to a folder of the workspace (git clone). folder is relative to the workspace and defaults to the repository name; it must not exist yet or must be empty. A private repository needs GITHUB_TOKEN.',
		input: {
			type: 'object',
			properties: {
				repo: { type: 'string', minLength: 3, description: 'The repository as owner/name, for example WebArtWork/waw-code-cli.' },
				folder: { type: 'string', description: 'The target folder, for example waw-code-cli.' },
				branch: { type: 'string', description: 'A branch or tag to check out. Default: the default branch.' },
			},
			required: ['repo'],
			additionalProperties: false,
		},
		access: ['network', 'write'],
		summary: ({ repo, folder }) => `Clone ${repo} from GitHub into ${folder ?? repo.split('/')[1]}`,
		run: async ({ repo, folder, branch }, ctx) => {
			if (!REPO.test(repo)) return fail(`"${repo}" is not a repository in the form owner/name.`);
			if (branch !== undefined && (!BRANCH.test(branch) || branch.includes('..'))) return fail(`"${branch}" is not a usable branch name.`);
			const target = await confine(ctx.cwd, folder?.trim() || repo.split('/')[1]);
			try {
				const found = await stat(target.absolute);
				if (!found.isDirectory() || (await readdir(target.absolute)).length) return fail(`${relative(ctx.cwd, target.absolute) || '.'} already exists and is not empty.`);
			} catch {
				// the target does not exist yet: git creates it
			}
			const secret = token();
			// The token goes in through the environment (not the command line) and only for github.com.
			const env: Record<string, string> = secret
				? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${secret}`).toString('base64')}` }
				: {};
			const r = await git(ctx.cwd, ['clone', ...(branch ? ['--branch', branch] : []), `https://github.com/${repo}.git`, target.absolute], ctx.signal, env, 600_000);
			const text = secret ? r.text.split(secret).join('***') : r.text;
			return r.ok ? `Cloned ${repo} into ${relative(ctx.cwd, target.absolute) || '.'}.` : fail(text);
		},
	});

	return [status, diff, log, commit, branch, push, clone];
}
