import assert from 'node:assert/strict';
import test from 'node:test';
import { toolsFor } from '../dist/tools.js';

const names = (tools) => tools.map((t) => t.name);

test('a local model gets no GitHub tools, so its prompt stays small', () => {
	const local = names(toolsFor('ollama', {}));
	assert.ok(local.includes('files.read') && local.includes('shell.run') && local.includes('projects.status'));
	assert.equal(local.some((n) => n.startsWith('github.')), false);
});

test('Claude keeps every tool', () => {
	assert.ok(names(toolsFor('anthropic', {})).includes('github.runs'));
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
