import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countTokens, fitMessages, fitsContext } from '../dist/context.js';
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

test('the provider of a local model gets the shortened conversation, and its tools shorter answers', async () => {
	let sent;
	const provider = fitsContext({ name: 'ollama', model: 'm', chat: (request) => ((sent = request), []) }, 12288);
	provider.chat({ system: 'x'.repeat(10_000), tools: [], messages: [user('q'), call('a'), answer('a', 'я'.repeat(60_000))] });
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
		assert.ok((await read('anthropic')).length > 30_000);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
});
