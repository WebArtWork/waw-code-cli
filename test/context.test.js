import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toOllamaMessages } from '@wawjs/ai-ollama';
import { countTokens, fitMessages, fitsContext, isLeftOut } from '../dist/context.js';
import { toolsFor } from '../dist/tools.js';

const message = (role, ...content) => ({ id: 'm', role, content, createdAt: '' });
const user = (text) => message('user', { type: 'text', text });
const call = (id) => message('assistant', { type: 'tool_call', callId: id, tool: 'files.read', input: { path: id } });
const answer = (id, output) => message('tool', { type: 'tool_result', callId: id, tool: 'files.read', output, isError: false });
const tokens = (messages) => countTokens(messages.map((m) => m.content.map((p) => p.text ?? p.output ?? '').join('')).join(''));

test('a conversation that fits is sent as it is', () => {
	const messages = [user('hi'), call('a'), answer('a', 'text')];
	assert.deepEqual(fitMessages(messages, 4000), messages);
});

test('old tool answers are shortened first, the newest one and the request stay', () => {
	const big = 'рядок '.repeat(1000);
	const messages = [user('перше'), call('a'), answer('a', big), user('друге'), call('b'), answer('b', big)];
	const fitted = fitMessages(messages, 3800);
	assert.equal(fitted.length, 6);
	assert.match(fitted[2].content[0].output, /left out to save space/);
	assert.equal(fitted[5].content[0].output, big);
	assert.equal(messages[2].content[0].output, big, 'the saved session is not changed');
});

test('one answer larger than the whole context is cut, and long histories lose their oldest turns', () => {
	const fitted = fitMessages([user('що в файлі?'), call('a'), answer('a', 'рядок '.repeat(10_000))], 3000);
	assert.equal(fitted[0].content[0].text, 'що в файлі?');
	assert.match(fitted[2].content[0].output, /do not fit; read a smaller part/);
	assert.ok(tokens(fitted) <= 3000);
	const long = Array.from({ length: 60 }, (_, i) => [user(`питання ${i}`), message('assistant', { type: 'text', text: 'відповідь '.repeat(100) })]).flat();
	const last = fitMessages([...long, user('останнє')], 3000);
	assert.equal(last.at(-1).content[0].text, 'останнє');
	assert.equal(last[0].role, 'user', 'a conversation starts with the person');
	assert.ok(last.length > 5 && tokens(last) <= 3000);
});

const wrote = (id, content, path = `${id}.js`) => [message('assistant', { type: 'tool_call', callId: id, tool: 'files.write', input: { path, content } }), message('tool', { type: 'tool_result', callId: id, tool: 'files.write', output: `Created ${path} (100 lines).`, isError: false })];
/** What Ollama really gets, with everything around the texts. */
const whole = (messages) => countTokens(JSON.stringify(toOllamaMessages('', messages)));

test('files written earlier in one long turn do not fill the context', () => {
	const code = 'const a = 1;\n'.repeat(400);
	const messages = [user('write ten files'), ...Array.from({ length: 10 }, (_, i) => wrote(`f${i}`, code)).flat()];
	const fitted = fitMessages(messages, 5000);
	assert.ok(whole(fitted) <= 5000, `${whole(fitted)} tokens`);
	assert.equal(fitted.length, messages.length);
	assert.equal(fitted[0].content[0].text, 'write ten files');
	assert.deepEqual(fitted[1].content[0].input, { path: 'f0.js', content: '[5200 characters left out here to save space]' });
	assert.equal(fitted.at(-2).content[0].input.content, code, 'the newest call stays whole while it fits');
	assert.equal(messages[1].content[0].input.content, code, 'the saved session is not changed');
	assert.equal(isLeftOut(fitMessages(messages, 1500).at(-2).content[0].input.content), true);
});

test('dozens of calls in one turn become a list of what is done, with pairs of calls and answers kept', () => {
	const messages = [user('q'), ...Array.from({ length: 58 }, (_, i) => wrote(`file-${i}`, 'x'.repeat(200))).flat()];
	for (const room of [4000, 1200, 700]) {
		const fitted = fitMessages(messages, room);
		assert.ok(whole(fitted) <= room, `${whole(fitted)} of ${room}`);
		assert.match(fitted[1].content[0].text, /^Done earlier in this turn[\s\S]*- files\.write file-\d+\.js: Created file-/);
		const ids = (type) => fitted.flatMap((m) => m.content).filter((p) => p.type === type).map((p) => p.callId);
		assert.deepEqual(ids('tool_call'), ids('tool_result'));
		assert.equal(ids('tool_call').at(-1), 'file-57');
	}
	assert.match(fitMessages(messages, 700)[1].content[0].text, /- \d+ more calls before these/);
});

test('a message no context can hold is refused in words', async () => {
	const refuses = (text) => fitsContext({ name: 'ollama', model: 'm', async *chat() { throw new Error(text); } }, 4096);
	const send = async (provider, text) => { for await (const _ of provider.chat({ system: '', tools: [], messages: [user(text)] })); };
	await assert.rejects(send(refuses('Ollama: the prompt exceeds the context length'), 'я'.repeat(20_000)), /too long for this model.*WAW_CODE_CTX \(now 4096\)/);
	await assert.rejects(send(refuses('Ollama: out of memory'), 'я'.repeat(20_000)), /out of memory/);
	await assert.rejects(send(refuses('context canceled'), 'hi'), /^Error: context canceled$/);
});

test('the provider of a local model gets the shortened conversation, and its tools shorter answers', async () => {
	let sent;
	const provider = fitsContext({ name: 'ollama', model: 'm', async *chat(request) { sent = request; } }, 12288);
	for await (const _ of provider.chat({ system: 'x'.repeat(10_000), tools: [], messages: [user('q'), call('a'), answer('a', 'я'.repeat(60_000))] }));
	assert.equal(provider.model, 'm');
	assert.ok(tokens(sent.messages) < 12288 - 1500);
	const lines = Array.from({ length: 900 }, (_, i) => `line ${i} of a file that is long enough`).join('\n');
	const { mkdtemp, rm, writeFile } = await import('node:fs/promises');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	const cwd = await mkdtemp(join(tmpdir(), 'waw-context-'));
	try {
		await writeFile(join(cwd, 'a.txt'), lines);
		const read = (name) => toolsFor(name, {}).find((t) => t.name === 'files.read').run({ path: 'a.txt' }, { cwd, signal: new AbortController().signal });
		assert.ok((await read('ollama')).length < 13_000);
		assert.ok((await read('other')).length > 30_000);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
});
