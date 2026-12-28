import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outputKeeper } from '../dist/shell.js';
import { toolsFor } from '../dist/tools.js';

const shell = toolsFor('other', {}).find((t) => t.name === 'shell.run');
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

// CI runs this on Linux. On Windows the parent of such a program is gone and nothing ties it to the command.
test('a program left in the background by a shell that already ended is stopped too', { skip: process.platform === 'win32' }, async () => {
	const alive = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
	await inFolder(async (cwd, run) => {
		await writeFile(join(cwd, 'left.mjs'), 'console.log(process.pid); setTimeout(() => {}, 30_000);\n');
		const listeners = process.listenerCount('SIGTERM');
		const { output } = await run({ command: `${node} left.mjs &`, timeoutSec: 2 });
		assert.match(output, /^Stopped after 2 s\.\n\d+$/);
		await new Promise((done) => setTimeout(done, 300));
		assert.equal(alive(Number(output.split('\n')[1])), false);
		assert.equal(process.listenerCount('SIGTERM'), listeners, 'no listener stays behind');
	});
});

test('Ctrl+C ends wawCode and the command it runs', { skip: process.platform === 'win32' }, async () => {
	const { spawn } = await import('node:child_process');
	await inFolder(async (cwd) => {
		await writeFile(join(cwd, 'left.mjs'), 'console.log(process.pid); setTimeout(() => {}, 30_000);\n');
		const tools = new URL('../dist/tools.js', import.meta.url).href;
		await writeFile(join(cwd, 'host.mjs'), `import { toolsFor } from '${tools}';\nconst shell = toolsFor('other', {}).find((t) => t.name === 'shell.run');\nawait shell.run({ command: 'node left.mjs > pid.txt' }, { cwd: process.cwd(), signal: new AbortController().signal });\n`);
		const host = spawn(process.execPath, ['host.mjs'], { cwd });
		const { readFile } = await import('node:fs/promises');
		let pid = 0;
		for (let i = 0; i < 100 && !pid; i++) {
			await new Promise((done) => setTimeout(done, 100));
			pid = Number(await readFile(join(cwd, 'pid.txt'), 'utf8').catch(() => 0));
		}
		assert.ok(pid);
		const ended = new Promise((done) => host.on('exit', (_code, signal) => done(signal)));
		host.kill('SIGINT');
		assert.equal(await ended, 'SIGINT');
		await new Promise((done) => setTimeout(done, 300));
		assert.throws(() => process.kill(pid, 0), 'the command is gone too');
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
