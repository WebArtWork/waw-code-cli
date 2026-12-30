import { createServer } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryProjectStore, MemorySessionStore } from '@wawjs/ai-core';
import { scriptedProvider, textStep, toolStep } from '@wawjs/ai-core/testing';
import { buildAgent, defaultProvider } from '../dist/agent.js';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const SKILLS = ['ai-framework', 'app-framework', 'chain-framework', 'ngx-angular', 'project-management', 'rest-api', 'unity-3d-engine', 'waw-backend', 'workspace-map'];

test('wawCode loads its prompt, rules and skills', async () => {
	const agent = buildAgent({ provider: scriptedProvider([]), sessions: new MemorySessionStore(), projects: new MemoryProjectStore(), cwd: projectRoot });
	const system = await agent.systemPrompt();
	assert.ok(system.startsWith('You are waw-code: a coding agent'));
	assert.match(system, /You are wawCode, the coding agent of Web Art Work and IT Kamianets/);
	for (const rule of ['## writing', '## git-and-releases', '## safety']) assert.ok(system.includes(rule), rule);
	assert.match(system, /Never use the em dash character/);
	for (const skill of SKILLS) assert.match(system, new RegExp(`- ${skill}: `));
	assert.match(system, /The workspace folder for this session is /);
	const tools = (await agent.info()).tools.map((t) => t.name);
	assert.deepEqual(
		tools.sort(),
		['files.delete', 'files.edit', 'files.glob', 'files.list', 'files.read', 'files.search', 'files.write', 'git.branch', 'git.commit', 'git.diff', 'git.log', 'git.push', 'git.status', 'github.branches', 'github.commits', 'github.clone', 'github.compare', 'github.file', 'github.issues', 'github.prs', 'github.releases', 'github.repos', 'github.runs', 'image.look', 'plan.done', 'plan.set', 'plan.show', 'project.inspect', 'projects.status', 'shell.run', 'skill.read', 'web.fetch'].sort(),
	);
});

test('local models only, also with settings from the time of the API key', () => {
	const local = defaultProvider({});
	assert.deepEqual([local.name, local.model], ['ollama', 'auto']);
	assert.equal(defaultProvider({ WAW_CODE_MODEL: 'qwen3:8b' }).model, 'qwen3:8b');
	const old = defaultProvider({ WAW_CODE_PROVIDER: 'anthropic', WAW_CODE_MODEL: 'claude-sonnet-5-5' });
	assert.deepEqual([old.name, old.model], ['ollama', 'auto']);
});

test('a session saved with a Claude model goes on with a local one', async () => {
	const { forgetsClaude } = await import('../dist/models.js');
	const asked = [];
	const provider = forgetsClaude({ name: 'ollama', model: 'm', async *chat(request) { asked.push(request); } });
	for (const model of ['claude-opus-5-5', 'qwen3:8b', undefined]) for await (const _ of provider.chat({ system: 's', messages: [], tools: [], model }));
	assert.deepEqual(asked.map((request) => request.model), [undefined, 'qwen3:8b', undefined]);
	assert.equal(asked[0].system, 's');
});

test('a downloaded waw LLM is used when nobody chose a model', async () => {
	const { prefersWaw } = await import('../dist/models.js');
	const asked = [];
	let setups = 0;
	const inner = { name: 'ollama', model: 'auto', async *chat(request) { asked.push(request.model); }, setup: async () => void setups++ };
	const run = async (names, model) => { for await (const _ of prefersWaw(inner, names).chat({ messages: [], ...(model ? { model } : {}) })); };
	const both = async () => ['qwen3:8b', 'waw-llm-phi:4-mini', 'waw-llm-qwen:3.5-4b'];
	await run(both);
	await run(async () => ['waw-llm-phi:4-mini']);
	await run(async () => ['waw-llm-qwen:3.5-0.8b', 'waw-llm-qwen:3.5-9b', 'waw-llm-qwen:3.5-4b']);
	await run(both, 'qwen3:8b');
	await run(async () => ['qwen3:8b']);
	await run(async () => { throw new Error('Ollama does not run'); });
	assert.deepEqual(asked, ['waw-llm-qwen:3.5-4b', 'waw-llm-phi:4-mini', 'waw-llm-qwen:3.5-9b', 'qwen3:8b', undefined, undefined]);
	await prefersWaw(inner, both).setup({});
	assert.equal(setups, 0);
	await prefersWaw(inner, async () => []).setup({});
	assert.equal(setups, 1);
});

/** An Ollama on this computer that answers as told; the environment points to it for the time of the test. */
async function fakeOllama(t, answer) {
	const server = createServer((req, res) => {
		let body = '';
		req.on('data', (part) => (body += part)).on('end', async () => {
			const response = await answer(req.url, { body });
			res.writeHead(response.status);
			res.end(await response.text());
		});
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	const before = process.env.OLLAMA_HOST;
	process.env.OLLAMA_HOST = `http://127.0.0.1:${server.address().port}`;
	t.after(() => {
		if (before === undefined) delete process.env.OLLAMA_HOST;
		else process.env.OLLAMA_HOST = before;
		server.closeAllConnections();
		server.close();
	});
}

test('the notes of a waw LLM Qwen version reach the model', async (t) => {
	const { makeProvider } = await import('../dist/agent.js');
	const NOTES = '- Search the file before you report a missing import.\n- Кома в дробах: 1,5.';
	const asked = [];
	const shown = [];
	let own = `You are waw LLM.\n\nKnown weaknesses of this version:\n${NOTES}`;
	let broken = false;
	await fakeOllama(t, async (url, init) => {
		if (String(url).endsWith('/api/tags')) return Response.json({ models: [{ name: 'waw-llm-qwen:3.5-4b' }] });
		if (String(url).endsWith('/api/show')) {
			shown.push(JSON.parse(init.body).model);
			return broken ? new Response('no', { status: 500 }) : Response.json({ system: own });
		}
		asked.push(JSON.parse(init.body));
		return new Response('{"message":{"content":"ok"},"done":true}\n');
	});
	const send = async (provider, model) => {
		for await (const _ of provider.chat({ system: 'Rules.', messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }], tools: [], signal: AbortSignal.timeout(5000), ...(model ? { model } : {}) }));
		return asked.at(-1).messages[0].content;
	};
	const withThem = `Rules.\n\nKnown weaknesses of this version:\n${NOTES}`;
	const picked = makeProvider();
	assert.equal(await send(picked), withThem);
	assert.equal(await send(picked), withThem);
	assert.deepEqual(shown, ['waw-llm-qwen:3.5-4b'], 'asked once');
	assert.equal(await send(makeProvider('waw-llm-qwen:3.5-4b')), withThem);
	assert.equal(await send(makeProvider(undefined, { notes: false })), 'Rules.');
	shown.length = 0;
	assert.equal(await send(makeProvider('qwen3:8b')), 'Rules.');
	assert.deepEqual(shown, [], 'only waw LLM Qwen has notes');
	// Ollama fails once: no notes, and the next request asks again.
	broken = true;
	const later = makeProvider();
	assert.equal(await send(later), 'Rules.');
	broken = false;
	assert.equal(await send(later), withThem);
	own = 'You are waw LLM.';
	assert.equal(await send(makeProvider()), 'Rules.');
});

test('the notes count as a part of the context', async () => {
	const { withNotes } = await import('../dist/models.js');
	const { fitsContext } = await import('../dist/context.js');
	const asked = [];
	const inner = { name: 'ollama', model: 'waw-llm-qwen:3.5-4b', async *chat(request) { asked.push(request); } };
	const run = async (notes) => {
		const messages = Array.from({ length: 40 }, (_, at) => ({ role: at % 2 ? 'assistant' : 'user', content: [{ type: 'text', text: 'word '.repeat(60) }] })).concat({ role: 'user', content: [{ type: 'text', text: 'Hi' }] });
		for await (const _ of withNotes(fitsContext(inner, 4096), async () => ({ system: `S\nKnown weaknesses of this version:\n${notes}` })).chat({ system: 'Rules.', tools: [], messages }));
		return asked.at(-1).messages.length;
	};
	assert.ok((await run(`- ${'x'.repeat(1100)}`)) < (await run('- x')));
});

test('chats that start together ask for the notes once, and a failed look is repeated', async () => {
	const { withNotes } = await import('../dist/models.js');
	let looks = 0;
	const systems = [];
	const provider = withNotes({ name: 'ollama', model: 'waw-llm-qwen:3.5-4b', async *chat(request) { systems.push(request.system); } }, async () => {
		await new Promise((done) => setTimeout(done, 5));
		if (++looks === 1) throw new Error('busy');
		return { system: 'S\nKnown weaknesses of this version:\n- One.' };
	});
	const run = async () => { for await (const _ of provider.chat({ system: 'Rules.', tools: [], messages: [] })); };
	await Promise.all([run(), run()]);
	assert.equal(looks, 1);
	assert.deepEqual(systems, ['Rules.', 'Rules.']);
	await Promise.all([run(), run()]);
	assert.equal(looks, 2);
	assert.ok(systems.at(-1).endsWith('- One.'));
});

test('stopping does not wait for an Ollama that does not answer', async () => {
	const { prefersWaw } = await import('../dist/models.js');
	let asked = 0;
	const provider = prefersWaw({ name: 'ollama', model: 'auto', async *chat() { asked++; } }, () => new Promise(() => {}));
	const stop = new AbortController();
	setTimeout(() => stop.abort(), 10);
	await assert.rejects(async () => { for await (const _ of provider.chat({ messages: [], signal: stop.signal })); }, { name: 'AbortError' });
	assert.equal(asked, 0);
	// The same while the provider looks for a model of its own.
	const slow = prefersWaw({ name: 'ollama', model: 'auto', async *chat() { asked++; await new Promise(() => {}); } }, async () => []);
	const again = new AbortController();
	setTimeout(() => again.abort(), 10);
	await assert.rejects(async () => { for await (const _ of slow.chat({ messages: [], signal: again.signal })); }, { name: 'AbortError' });
	assert.equal(asked, 1);
});

test('WAW_CODE_MODEL=auto prefers a waw LLM too', async (t) => {
	const { makeProvider } = await import('../dist/agent.js');
	const asked = [];
	await fakeOllama(t, async (url, init) => {
		if (String(url).endsWith('/api/tags')) return Response.json({ models: [{ name: 'waw-llm-qwen:3.5-4b' }] });
		if (String(url).endsWith('/api/show')) return Response.json({});
		asked.push(JSON.parse(init.body).model);
		return new Response(JSON.stringify({ message: { content: 'Hi' }, done: true }) + '\n');
	});
	for (const model of [undefined, 'auto']) for await (const _ of makeProvider(model).chat({ system: '', messages: [], tools: [] }));
	assert.deepEqual(asked, ['waw-llm-qwen:3.5-4b', 'waw-llm-qwen:3.5-4b']);
});

test('a coding task: read the skill, find the code, edit it, run the check', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'waw-code-'));
	try {
		await writeFile(join(dir, 'AGENTS.md'), '# Agent Guide\n\nRun `node check.mjs` after changes.\n');
		await writeFile(join(dir, 'math.mjs'), 'export const add = (a, b) => a - b;\n');
		await writeFile(join(dir, 'check.mjs'), "import { add } from './math.mjs';\nif (add(2, 3) !== 5) { console.error('add is wrong'); process.exit(1); }\nconsole.log('ok');\n");
		const node = `"${process.execPath}"`;
		const provider = scriptedProvider([
			toolStep('skill.read', { name: 'workspace-map' }, 'c1'),
			toolStep('files.read', { path: 'AGENTS.md' }, 'c2'),
			toolStep('files.search', { pattern: 'add' }, 'c3'),
			toolStep('files.edit', { path: 'math.mjs', oldText: 'a - b', newText: 'a + b' }, 'c4'),
			toolStep('shell.run', { command: `${node} check.mjs` }, 'c5'),
			textStep('Fixed add in math.mjs; node check.mjs prints ok.'),
		]);
		const agent = buildAgent({ provider, sessions: new MemorySessionStore(), projects: new MemoryProjectStore(), cwd: dir });
		const asked = [];
		const result = await agent.run('add returns the wrong sum, fix it', { approve: async (r) => (asked.push(r.tool), { approved: true }) });
		assert.equal(result.stopReason, 'end');
		assert.deepEqual(asked, ['files.edit', 'shell.run'], 'only the edit and the command asked first');
		const outputs = Object.fromEntries(result.events.filter((e) => e.type === 'tool_result').map((e) => [e.callId, e]));
		assert.match(outputs.c1.output, /^# The workspace/);
		assert.match(outputs.c3.output, /math\.mjs:1: export const add/);
		assert.deepEqual([outputs.c5.isError, outputs.c5.output], [false, 'Exit code 0.\nok']);
		assert.equal(await readFile(join(dir, 'math.mjs'), 'utf8'), 'export const add = (a, b) => a + b;\n');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('identityLine names the real model, the port and the platform', async () => {
	const { identityLine } = await import('../dist/agent.js');
	const line = identityLine({ name: 'ollama' }, { WAW_CODE_MODEL: 'qwen3.5:4b' }, 'win32');
	assert.match(line, /model qwen3\.5:4b/);
	assert.match(line, /port 53012/);
	assert.match(line, /Windows/);
	assert.doesNotMatch(identityLine({ name: 'ollama' }, { WAW_CODE_MODEL: 'claude-x' }, 'linux'), /, model /);
});

test('the agent version is the version of package.json', async () => {
	const { config } = await import('../dist/agent.js');
	const { readFile } = await import('node:fs/promises');
	const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
	assert.equal(config.version, pkg.version);
});

test('apps see the model that auto means, and auto when Ollama does not answer', async (t) => {
	const { pickedWaw } = await import('../dist/models.js');
	assert.equal(await pickedWaw(async () => ['llama3', 'waw-llm-qwen:3.5-2b', 'waw-llm-qwen:3.5-9b']), 'waw-llm-qwen:3.5-9b');
	assert.equal(await pickedWaw(async () => { throw new Error('offline'); }), undefined);
	const real = globalThis.fetch;
	t.after(() => (globalThis.fetch = real));
	const about = (model) => buildAgent({ provider: defaultProvider({ WAW_CODE_MODEL: model }), sessions: new MemorySessionStore(), projects: new MemoryProjectStore() }).info();
	globalThis.fetch = async () => Response.json({ models: [{ name: 'waw-llm-qwen:3.5-4b' }] });
	assert.equal((await about('auto')).model, 'waw-llm-qwen:3.5-4b');
	assert.equal((await about('qwen3:8b')).model, 'qwen3:8b');
	globalThis.fetch = async () => { throw new Error('offline'); };
	assert.equal((await about('')).model, 'auto');
});
