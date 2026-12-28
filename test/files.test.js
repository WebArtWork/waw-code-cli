import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toolsFor } from '../dist/tools.js';

test('files in old encodings are read and never damaged, and small mistakes of a model are forgiven', async () => {
	const cwd = await mkdtemp(join(tmpdir(), 'waw-files-'));
	try {
		const tools = Object.fromEntries(toolsFor('other', {}).map((t) => [t.name, t]));
		const run = (name, input) => tools[name].run(input, { cwd, sessionId: 's', callId: 'c', signal: new AbortController().signal });
		const old = Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xb3, 0xf2, 0x0a, 0x31]);
		await writeFile(join(cwd, 'old.csv'), old);
		assert.match(await run('files.read', { path: 'old.csv' }), /windows-1251 encoding\)\n {4}1 {2}Привіт\n {4}2 {2}1$/);
		assert.match((await run('files.edit', { path: 'old.csv', oldText: '1', newText: '2' })).output, /would damage it/);
		assert.deepEqual(await readFile(join(cwd, 'old.csv')), old);
		await writeFile(join(cwd, 'wide.txt'), Buffer.from('\ufeffПривіт', 'utf16le'));
		assert.match(await run('files.read', { path: 'wide.txt' }), /UTF-16 encoding\)\n {4}1 {2}Привіт/);

		const local = toolsFor('ollama', {}).find((t) => t.name === 'files.read');
		await writeFile(join(cwd, 'long.txt'), Array.from({ length: 900 }, (_, i) => `line ${i + 1} of a file that is long enough`).join('\n') + '\n');
		const part = await local.run({ path: 'long.txt' }, { cwd, signal: new AbortController().signal });
		const [, last, next] = /lines 1 to (\d+) of 900\. Read on with offset (\d+), or find a text with files\.search\)$/.exec(part);
		assert.equal(Number(next), Number(last) + 1);
		assert.match(part, new RegExp(`\\n +${last}  line ${last} of a file that is long enough\\n`), 'only whole lines are shown');
		assert.equal(await run('files.read', { path: 'long.txt', offset: 900 }), '  900  line 900 of a file that is long enough');
		assert.equal(await run('files.read', { path: 'long.txt', offset: 901 }), 'There are only 900 lines.');

		const note = '[5200 characters left out here to save space]';
		assert.match((await run('files.write', { path: 'long.txt', content: note })).output, /Nothing was changed/, 'a stand-in is not a text');
		assert.equal((await run('files.edit', { path: 'long.txt', oldText: 'line 1 of', newText: note })).isError, true);

		await writeFile(join(cwd, 'a.js'), 'let a = 1;\n\tlet b = 2;\n');
		assert.match(await run('files.edit', { path: 'a.js', oldText: '    1  let a = 1;\n    2  \tlet b = 2;', newText: '    1  let a = 5;\n    2  \tlet b = 2;' }), /Edited/);
		assert.equal(await readFile(join(cwd, 'a.js'), 'utf8'), 'let a = 5;\n\tlet b = 2;\n');
		assert.equal((await run('files.edit', { path: 'a.js', oldText: 'nothing like it', newText: '' })).isError, true);

		const pdf = Buffer.concat([Buffer.from('%PDF-1.7\na a a\n'), Buffer.from([0xe2, 0xe3, 0xcf, 0xd3, 0x01])]);
		for (const name of ['a.pdf', 'a.bin']) {
			await writeFile(join(cwd, name), pdf);
			assert.equal((await run('files.edit', { path: name, oldText: 'a', newText: 'b', replaceAll: true })).isError, true);
			assert.deepEqual(await readFile(join(cwd, name)), pdf, 'the file is not damaged');
		}
		assert.match((await run('files.write', { path: 'letter.docx', content: 'Hi' })).output, /is a document, not a text file/);
		assert.match((await run('files.read', { path: 'missing.pdf' })).output, /There is no file or folder missing\.pdf/);
		assert.match((await run('image.look', { path: 'missing.png' })).output, /There is no picture missing\.png/);

		for (const [name, input] of [['files.read', {}], ['files.edit', { oldText: 'a', newText: 'b' }], ['files.delete', {}], ['files.search', { pattern: 'a' }]]) {
			assert.match((await run(name, { path: 'missing.txt', ...input })).output, /There is no file or folder missing\.txt/, name);
		}
		assert.match((await run('files.glob', { pattern: '*.js', path: 'missing' })).output, /There is no folder missing/);
		for (const pattern of ['*.js', './*.js', '.\\*.js']) assert.equal(await run('files.glob', { pattern }), 'a.js', pattern);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
});
