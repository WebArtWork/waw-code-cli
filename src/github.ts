/**
 * Read-only GitHub tools: branches, pull requests, workflow runs and releases of a repository.
 * They call the GitHub REST API directly, so the `gh` command is not needed. A token in GITHUB_TOKEN
 * (or WAW_CODE_GITHUB_TOKEN) is optional: without one only public repositories work and the rate limit is low.
 * The token is sent to api.github.com only and is never printed.
 */
import { defineTool, type Tool } from '@wawjs/ai-core';

export interface GithubOptions {
	/** The token, or a function that returns it at call time. Default: the environment. */
	token?: string | (() => string | undefined);
	/** For tests. Default: the global fetch. */
	fetch?: typeof fetch;
	/** Default: https://api.github.com */
	baseUrl?: string;
	maxOutput?: number;
}

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const repoProperty = { type: 'string', minLength: 3, description: 'The repository as owner/name, for example WebArtWork/waw-code-cli.' } as const;
const limitProperty = { type: 'integer', minimum: 1, maximum: 30, description: 'How many to list. Default 10.' } as const;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}\n... (${text.length - max} more characters cut)` : text);
const day = (iso?: string | null) => (iso ? iso.replace('T', ' ').replace(/:\d\dZ$/, 'Z') : '-');

type Json = any;

export function githubTools(options: GithubOptions = {}): Tool[] {
	const base = (options.baseUrl ?? 'https://api.github.com').replace(/\/$/, '');
	const max = options.maxOutput ?? 20_000;
	const token = () => {
		if ('token' in options) return typeof options.token === 'function' ? options.token() : options.token;
		return process.env.WAW_CODE_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN;
	};

	async function get(path: string, signal: AbortSignal): Promise<{ ok: true; data: Json } | { ok: false; message: string }> {
		const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'waw-code' };
		const secret = token();
		if (secret) headers.Authorization = `Bearer ${secret}`;
		let response: Response;
		try {
			response = await (options.fetch ?? fetch)(`${base}${path}`, { headers, signal });
		} catch (error) {
			return { ok: false, message: `Could not reach GitHub: ${(error as Error).message}` };
		}
		if (response.ok) return { ok: true, data: await response.json() };
		const hint =
			response.status === 404
				? secret
					? 'Not found, or the token cannot see it.'
					: 'Not found. A private repository needs a token in GITHUB_TOKEN.'
				: response.status === 401
					? 'The token was refused (GITHUB_TOKEN is wrong or expired).'
					: response.status === 403 || response.status === 429
						? `Refused or rate limited.${secret ? '' : ' Set GITHUB_TOKEN for a higher limit.'}`
						: '';
		return { ok: false, message: `GitHub answered ${response.status} for ${path.split('?')[0]}. ${hint}`.trim() };
	}

	/** Shared shell: validate the repository, call, and format or report the error. */
	const read = <Input extends { repo: string }>(
		name: string,
		description: string,
		extra: Record<string, unknown>,
		path: (input: Input) => string,
		format: (data: Json, input: Input) => string,
	) =>
		defineTool<Input>({
			name,
			description,
			input: { type: 'object', properties: { repo: repoProperty, ...extra }, required: ['repo'], additionalProperties: false },
			access: ['network'],
			summary: (input) => `Read ${input.repo} from GitHub (${name})`,
			run: async (input, ctx) => {
				if (!REPO.test(input.repo)) return { output: `"${input.repo}" is not a repository in the form owner/name.`, isError: true };
				const result = await get(path(input), ctx.signal);
				if (!result.ok) return { output: result.message, isError: true };
				return clip(format(result.data, input), max);
			},
		});

	const owners = defineTool<{ owner: string; limit?: number }>({
		name: 'github.repos',
		description: 'Lists the repositories of a GitHub organization or user, newest push first, with description and last push. Use it to learn which projects exist, for example for WebArtWork or IT-Kamianets.',
		input: {
			type: 'object',
			properties: { owner: { type: 'string', minLength: 1, description: 'The organization or user, for example WebArtWork.' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many to list. Default 30.' } },
			required: ['owner'],
			additionalProperties: false,
		},
		access: ['network'],
		summary: ({ owner }) => `List the repositories of ${owner} on GitHub`,
		run: async ({ owner, limit = 30 }, ctx) => {
			if (!/^[A-Za-z0-9_.-]+$/.test(owner)) return { output: `"${owner}" is not a GitHub organization or user name.`, isError: true };
			const found = await get(`/orgs/${owner}/repos?type=all&sort=pushed&per_page=${limit}`, ctx.signal);
			const result = found.ok ? found : await get(`/users/${owner}/repos?sort=pushed&per_page=${limit}`, ctx.signal);
			if (!result.ok) return { output: result.message, isError: true };
			const repos: Json[] = result.data;
			return clip(repos.length ? repos.map((r) => `${r.full_name}${r.private ? ' (private)' : ''}${r.archived ? ' (archived)' : ''}  default ${r.default_branch}  pushed ${day(r.pushed_at)}${r.description ? `\n  ${r.description}` : ''}`).join('\n') : 'No repositories.', max);
		},
	});

	const file = defineTool<{ repo: string; path: string; ref?: string }>({
		name: 'github.file',
		description: 'Reads a text file, or lists a folder, of a GitHub repository without cloning it, for example AGENTS.md, package.json or .github/workflows/deploy.yml. Use ref for a branch or tag.',
		input: {
			type: 'object',
			properties: { repo: repoProperty, path: { type: 'string', minLength: 1, description: 'A path inside the repository, for example AGENTS.md.' }, ref: { type: 'string', description: 'A branch, tag or commit. Default: the default branch.' } },
			required: ['repo', 'path'],
			additionalProperties: false,
		},
		access: ['network'],
		summary: ({ repo, path }) => `Read ${path} of ${repo} from GitHub`,
		run: async ({ repo, path, ref }, ctx) => {
			if (!REPO.test(repo)) return { output: `"${repo}" is not a repository in the form owner/name.`, isError: true };
			if (path.split('/').includes('..')) return { output: 'The path must stay inside the repository.', isError: true };
			const encoded = path.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
			const result = await get(`/repos/${repo}/contents/${encoded}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`, ctx.signal);
			if (!result.ok) return { output: result.message, isError: true };
			const data = result.data;
			if (Array.isArray(data)) return clip(data.map((e: Json) => `${e.type === 'dir' ? `${e.name}/` : e.name}`).join('\n'), max);
			if (data.encoding !== 'base64' || typeof data.content !== 'string') return { output: `${path} is not a text file GitHub can show here.`, isError: true };
			const bytes = Buffer.from(data.content, 'base64');
			if (bytes.subarray(0, 8000).includes(0)) return { output: `${path} is a binary file.`, isError: true };
			return clip(bytes.toString('utf8'), max);
		},
	});

	return [
		owners,
		file,
		read<{ repo: string; branch?: string; limit?: number }>(
			'github.commits',
			'Lists the latest commits of a GitHub repository branch or tag with author and date.',
			{ branch: { type: 'string', description: 'A branch, tag or commit. Default: the default branch.' }, limit: limitProperty },
			({ repo, branch, limit = 10 }) => `/repos/${repo}/commits?per_page=${limit}${branch ? `&sha=${encodeURIComponent(branch)}` : ''}`,
			(data) => (data.length ? data.map((c: Json) => `${String(c.sha).slice(0, 7)} ${String(c.commit?.message ?? '').split('\n')[0]}  by ${c.commit?.author?.name ?? c.author?.login ?? '?'}  ${day(c.commit?.author?.date)}`).join('\n') : 'No commits.'),
		),
		read<{ repo: string; state?: string; limit?: number }>(
			'github.issues',
			'Lists issues of a GitHub repository (pull requests are left out) with labels, author and update time.',
			{ state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Default open.' }, limit: limitProperty },
			({ repo, state = 'open', limit = 10 }) => `/repos/${repo}/issues?state=${state}&per_page=${limit}`,
			(data) => {
				const issues = (data as Json[]).filter((i) => !i.pull_request);
				return issues.length ? issues.map((i) => `#${i.number} ${i.title}  [${i.state}]${i.labels?.length ? ` ${i.labels.map((l: Json) => l.name ?? l).join(', ')}` : ''}  by ${i.user?.login}  ${day(i.updated_at)}\n  ${i.html_url}`).join('\n') : 'No issues.';
			},
		),
		read<{ repo: string }>(
			'github.branches',
			'Lists the branches of a GitHub repository and which one is the default. Use it to see whether a dev branch exists.',
			{},
			({ repo }) => `/repos/${repo}/branches?per_page=100`,
			(data) => (data.length ? data.map((b: Json) => `${b.name}${b.protected ? ' (protected)' : ''}  ${String(b.commit?.sha ?? '').slice(0, 7)}`).join('\n') : 'No branches.'),
		),
		read<{ repo: string; base: string; head: string }>(
			'github.compare',
			'Compares two branches or tags of a GitHub repository: how many commits head is ahead of and behind base, with the latest commit titles. Use it to see what dev has that master does not.',
			{ base: { type: 'string', minLength: 1, description: 'The branch to compare against, for example master.' }, head: { type: 'string', minLength: 1, description: 'The branch to compare, for example dev.' } },
			({ repo, base: b, head }) => `/repos/${repo}/compare/${encodeURIComponent(b)}...${encodeURIComponent(head)}?per_page=10`,
			(data, { base: b, head }) => {
				const commits: Json[] = data.commits ?? [];
				const lines = commits.slice(-10).map((c) => `${String(c.sha).slice(0, 7)} ${String(c.commit?.message ?? '').split('\n')[0]}`);
				return [`${head} is ${data.ahead_by} ahead and ${data.behind_by} behind ${b} (${data.status}).`, ...lines].join('\n');
			},
		),
		read<{ repo: string; state?: string; limit?: number }>(
			'github.prs',
			'Lists pull requests of a GitHub repository with author, branches, state and update time.',
			{ state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Default open.' }, limit: limitProperty },
			({ repo, state = 'open', limit = 10 }) => `/repos/${repo}/pulls?state=${state}&per_page=${limit}`,
			(data) =>
				data.length
					? data.map((p: Json) => `#${p.number} ${p.title}  [${p.merged_at ? 'merged' : p.state}${p.draft ? ', draft' : ''}] ${p.head?.ref} -> ${p.base?.ref}  by ${p.user?.login}  ${day(p.updated_at)}\n  ${p.html_url}`).join('\n')
					: 'No pull requests.',
		),
		read<{ repo: string; branch?: string; limit?: number }>(
			'github.runs',
			'Lists the latest GitHub Actions workflow runs of a repository with workflow, trigger, branch, status and result. Use it to see whether builds and deploys passed, and what a push or a tag started.',
			{ branch: { type: 'string', description: 'Only runs on this branch or tag.' }, limit: limitProperty },
			({ repo, branch, limit = 10 }) => `/repos/${repo}/actions/runs?per_page=${limit}${branch ? `&branch=${encodeURIComponent(branch)}` : ''}`,
			(data) => {
				const runs: Json[] = data.workflow_runs ?? [];
				return runs.length
					? runs.map((r) => `${r.name}  ${r.event} on ${r.head_branch}  ${r.status}${r.conclusion ? `/${r.conclusion}` : ''}  ${day(r.created_at)}  ${String(r.head_sha).slice(0, 7)}\n  ${r.html_url}`).join('\n')
					: 'No workflow runs.';
			},
		),
		read<{ repo: string; limit?: number }>(
			'github.releases',
			'Lists the latest GitHub releases of a repository (tag, name, date, draft or pre-release, number of files). A repository with no releases may still have tags.',
			{ limit: limitProperty },
			({ repo, limit = 10 }) => `/repos/${repo}/releases?per_page=${limit}`,
			(data) =>
				data.length
					? data.map((r: Json) => `${r.tag_name}  ${r.name ?? ''}  ${day(r.published_at ?? r.created_at)}${r.draft ? '  draft' : ''}${r.prerelease ? '  pre-release' : ''}  ${r.assets?.length ?? 0} files\n  ${r.html_url}`).join('\n')
					: 'No releases.',
		),
	];
}
