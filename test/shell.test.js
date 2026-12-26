import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outputKeeper } from '../dist/shell.js';
import { toolsFor } from '../dist/tools.js';

const shell = toolsFor('anthropic', {}).find((t) => t.name === 'shell.run');
const node = `"${process.execPath}"`;

async function inFolder(use) {
	const cwd = await mkdtemp(join(tmpdir(), 'waw-shell-'));
	try {
		await use(cwd, (input, signal = new AbortController().signal) => shell.run(input, { cwd, sessionId: 's', callId: 'c', signal }));
	} finally {
		await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	}
}

test('a stopped or timed out command ends with everything it started', async () => {
	await inFolder(async (cwd, run) => {
		// The command starts a process that would go on for 30 seconds and holds the output open.
		await writeFile(join(cwd, 'child.mjs'), "console.log('started'); setTimeout(() => {}, 30_000);\n");
		await writeFile(join(cwd, 'parent.mjs'), "import { spawnSync } from 'node:child_process'; spawnSync(process.execPath, ['child.mjs'], { stdio: 'inherit' });\n");
		const started = Date.now();
		const timedOut = await run({ command: `${node} parent.mjs`, timeoutSec: 2 });
		assert.match(timedOut.output, /^Stopped after 2 s\.\nstarted$/);
		assert.equal(timedOut.isError, true);
		const controller = new AbortController();
		setTimeout(() => controller.abort(), 1000);
		assert.match((await run({ command: `${node} parent.mjs` }, controller.signal)).output, /^Cancelled\./);
		assert.ok(Date.now() - started < 15_000, `took ${Date.now() - started} ms`);
	});
});

test('commands run with quotes, Ukrainian names and exit codes, and never wait for the keyboard', async () => {
	await inFolder(async (cwd, run) => {
		await mkdir(join(cwd, 'під папка'));
		await writeFile(join(cwd, 'a b.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)));\n');
		assert.equal((await run({ command: `${node} "a b.mjs" "x && y" "їжак"` })).output, 'Exit code 0.\n["x && y","їжак"]');
		assert.match((await run({ command: process.platform === 'win32' ? 'dir /b' : 'ls' })).output, /під папка/);
		assert.match((await run({ command: process.platform === 'win32' ? 'cd' : 'pwd', cwd: 'під папка' })).output, /під папка$/);
		assert.deepEqual(await run({ command: `${node} -e "process.exit(4)"` }), { output: 'Exit code 4.', isError: true });
		assert.match((await run({ command: `${node} -e "process.stdin.on('end', () => console.log('end')).resume()"`, timeoutSec: 10 })).output, /Exit code 0\.\nend/);
		assert.match((await run({ command: 'echo 1', cwd: 'missing' })).output, /There is no folder missing/);
		const lines = await run({ command: 'echo 1\necho 2' });
		assert.match(lines.output, process.platform === 'win32' ? /one line only/ : /1\n2/);
	});
});

test('a dev server is stopped early and the user is told to start it', async () => {
	const { runsCommands } = await import('../dist/shell.js');
	await inFolder(async (cwd) => {
		await writeFile(join(cwd, 'package.json'), JSON.stringify({ scripts: { dev: 'node -e "console.log(4321); setInterval(() => {}, 1000)"' } }));
		const quick = runsCommands(shell, { maxOutput: 1000, commandTimeoutSec: 4 });
		const result = await quick.run({ command: 'npm run dev' }, { cwd, signal: new AbortController().signal });
		assert.match(result.output, /^Stopped after 4 s\. It runs until somebody stops it.*their own terminal\.\n[\s\S]*4321$/);
	});
});

test('of a long output the start and the end are kept', () => {
	const kept = outputKeeper(400);
	kept.add('first line\n');
	for (let i = 0; i < 1000; i++) kept.add(`line ${i}\n`);
	kept.add('3 tests failed\n');
	const text = kept.text();
	assert.match(text, /^first line\n/);
	assert.match(text, /characters cut here/);
	assert.match(text, /3 tests failed$/);
	assert.ok(text.length < 500);
	const short = outputKeeper(400);
	short.add('a\nb\n');
	assert.equal(short.text(), 'a\nb');
});
