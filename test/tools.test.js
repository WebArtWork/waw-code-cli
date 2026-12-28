import assert from 'node:assert/strict';
import test from 'node:test';
import { toolsFor } from '../dist/tools.js';

const names = (tools) => tools.map((t) => t.name);

test('a local model gets git, github.clone and a short GitHub set, so its prompt stays small', () => {
	const local = names(toolsFor('ollama', {}));
	assert.ok(local.includes('files.read') && local.includes('shell.run') && local.includes('projects.status'));
	for (const n of ['git.status', 'git.diff', 'git.log', 'git.commit', 'git.branch', 'git.push', 'github.clone', 'github.repos', 'github.file', 'github.commits']) assert.ok(local.includes(n), n);
	for (const n of ['github.issues', 'github.prs', 'github.runs', 'github.releases', 'github.branches', 'github.compare']) assert.equal(local.includes(n), false, n);
});

test('a provider of a bigger model keeps every tool', () => {
	assert.ok(names(toolsFor('other', {})).includes('github.runs'));
});

test('WAW_CODE_TOOLS=github gives a local model the GitHub tools back', () => {
	assert.ok(names(toolsFor('ollama', { WAW_CODE_TOOLS: 'github' })).includes('github.runs'));
});

test('files.glob finds files by pattern and skips ignored folders', async () => {
	const { globTools } = await import('../dist/glob.js');
	const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	const dir = await mkdtemp(join(tmpdir(), 'waw-glob-'));
	try {
		await mkdir(join(dir, 'src', 'a'), { recursive: true });
		await mkdir(join(dir, 'node_modules', 'x'), { recursive: true });
		await writeFile(join(dir, 'src', 'a', 'one.test.ts'), '');
		await writeFile(join(dir, 'src', 'two.ts'), '');
		await writeFile(join(dir, 'node_modules', 'x', 'three.test.ts'), '');
		const [tool] = globTools();
		const ctx = { cwd: dir, signal: new AbortController().signal };
		const result = await tool.run({ pattern: '*.test.ts' }, ctx);
		assert.equal(String(result.output ?? result).trim(), 'src/a/one.test.ts');
		assert.match(String((await tool.run({ pattern: 'nothing.*' }, ctx)).output ?? 'No files'), /No files|nothing/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('web.fetch reads text, turns html into text and refuses private addresses', async () => {
	const { webTools, isPrivateHost, htmlToText } = await import('../dist/web.js');
	assert.equal(isPrivateHost('localhost'), true);
	assert.equal(isPrivateHost('192.168.1.5'), true);
	assert.equal(isPrivateHost('127.0.0.1'), true);
	assert.equal(isPrivateHost('172.20.0.1'), true);
	assert.equal(isPrivateHost('example.com'), false);
	assert.equal(htmlToText('<h1>Hi</h1><script>x()</script><p>a &amp; b</p>'), 'Hi\na & b');
	const page = (body, type) => async () => new Response(body, { headers: { 'content-type': type } });
	const [tool] = webTools({ fetch: page('<p>Notes</p>', 'text/html') });
	const ctx = { cwd: '.', signal: new AbortController().signal };
	assert.equal(String(await tool.run({ url: 'https://example.com/a' }, ctx)).trim(), 'Notes');
	assert.equal((await tool.run({ url: 'http://127.0.0.1:53012/v1/info' }, ctx)).isError, true);
	assert.equal((await tool.run({ url: 'file:///etc/passwd' }, ctx)).isError, true);
	assert.equal((await tool.run({ url: 'nonsense' }, ctx)).isError, true);
});

test('git tools: status, diff, commit, branch and log work in a real repository', async () => {
	const { gitTools } = await import('../dist/git.js');
	const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
	const { execFileSync } = await import('node:child_process');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	const dir = await mkdtemp(join(tmpdir(), 'waw-git-'));
	try {
		const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
		g('init', '-q', '-b', 'main');
		g('config', 'user.email', 't@example.com');
		g('config', 'user.name', 'T');
		const tool = Object.fromEntries(gitTools().map((t) => [t.name, t]));
		const ctx = { cwd: dir, signal: new AbortController().signal };
		const text = (r) => String(r.output ?? r);
		await writeFile(join(dir, 'a.txt'), 'one\n');
		assert.match(text(await tool['git.status'].run({}, ctx)), /\?\? a\.txt/);
		assert.equal((await tool['git.commit'].run({ message: 'feat: x\n\nCo-Authored-By: Someone' }, ctx)).isError, true);
		assert.equal((await tool['git.commit'].run({ message: 'feat: a \u2014 b' }, ctx)).isError, true);
		assert.match(text(await tool['git.commit'].run({ message: 'feat: add a' }, ctx)), /Committed .* feat: add a/);
		assert.equal((await tool['git.commit'].run({ message: 'feat: again' }, ctx)).isError, true);
		await writeFile(join(dir, 'a.txt'), 'two\n');
		assert.match(text(await tool['git.diff'].run({}, ctx)), /\+two/);
		assert.match(text(await tool['git.log'].run({}, ctx)), /feat: add a/);
		assert.match(text(await tool['git.branch'].run({ name: 'feat/x', create: true }, ctx)), /feat\/x/);
		assert.match(text(await tool['git.branch'].run({}, ctx)), /\* feat\/x/);
		assert.equal((await tool['git.branch'].run({ name: '--bad' }, ctx)).isError, true);
		await assert.rejects(() => tool['git.status'].run({ path: '..' }, ctx), /outside/);
		assert.equal((await tool['git.push'].run({}, ctx)).isError, true); // no origin
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('github.clone refuses bad names and a folder that is not empty, and clones nothing outside the workspace', async () => {
	const { gitTools } = await import('../dist/git.js');
	const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	const dir = await mkdtemp(join(tmpdir(), 'waw-clone-'));
	try {
		const clone = gitTools().find((t) => t.name === 'github.clone');
		const ctx = { cwd: dir, signal: new AbortController().signal };
		assert.equal((await clone.run({ repo: 'nonsense' }, ctx)).isError, true);
		assert.equal((await clone.run({ repo: 'a/b', branch: '--upload-pack=x' }, ctx)).isError, true);
		await mkdir(join(dir, 'full'));
		await writeFile(join(dir, 'full', 'f.txt'), '');
		assert.match((await clone.run({ repo: 'a/b', folder: 'full' }, ctx)).output, /not empty/);
		await assert.rejects(() => clone.run({ repo: 'a/b', folder: '../elsewhere' }, ctx), /outside/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('plan.set and plan.done walk a large task one step at a time', async () => {
	const { planTools } = await import('../dist/plan.js');
	const [set, done] = planTools();
	const ctx = { sessionId: 's1', callId: 'c', signal: new AbortController().signal, cwd: '.' };
	assert.equal((await done.run({}, ctx)).isError, true);
	const first = await set.run({ steps: ['change title', 'run build'] }, ctx);
	assert.match(first, /\[ \] 1\. change title/);
	assert.match(first, /do only step 1/);
	assert.match(await done.run({}, ctx), /\[x\] 1\..*\n\[ \] 2\..*do only step 2/s);
	assert.match(await done.run({}, ctx), /No steps are left/);
	assert.equal((await set.run({ steps: ['  '] }, ctx)).isError, true);
	assert.ok(names(toolsFor('ollama', {})).includes('plan.set'));
});

test('git and project tools keep Ukrainian names readable and say what is missing', async () => {
	const tools = Object.fromEntries(toolsFor('other', {}).map((t) => [t.name, t]));
	const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
	const { execFileSync } = await import('node:child_process');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	const dir = await mkdtemp(join(tmpdir(), 'waw-names-'));
	try {
		execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
		const ctx = { cwd: dir, sessionId: 's', callId: 'c', signal: new AbortController().signal };
		const text = async (name, input = {}) => {
			const result = await tools[name].run(input, ctx);
			return result.output ?? result;
		};
		await writeFile(join(dir, 'файл.txt'), 'a\n');
		assert.match(await text('git.status'), /\?\? файл\.txt/);
		assert.match(await text('git.diff'), /New files, not in this diff: файл\.txt/);
		await assert.rejects(tools['git.status'].run({ path: 'missing' }, ctx), /There is no folder missing/);
		assert.match(await text('projects.status', { path: 'missing' }), /There is no folder missing/);
		await writeFile(join(dir, 'package.json'), '{bad');
		assert.match(await text('project.inspect'), /package\.json is broken/);
		await writeFile(join(dir, 'package.json'), '\ufeff{"name":"x"}');
		await writeFile(join(dir, 'bun.lock'), '');
		assert.match(await text('project.inspect'), /package: x, manager: bun/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
