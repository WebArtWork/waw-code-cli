import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineProvider } from '@wawjs/ai-core';
import { scriptedProvider, textStep, toolStep } from '@wawjs/ai-core/testing';
import { examApproval, examTable, findingsOf, gradeReview, hashTasks, loadTasks, runExam, runTask, staysInside } from '../dist/exam.js';
import { parseOptions, UsageError } from '../dist/options.js';

const node = `"${process.execPath}"`;
const temporary = async (t) => {
	const folder = await mkdtemp(join(tmpdir(), 'waw-exam-test-'));
	t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
	return folder;
};
async function write(folder, files) {
	for (const [name, text] of Object.entries(files)) {
		await mkdir(join(folder, name, '..'), { recursive: true });
		await writeFile(join(folder, name), typeof text === 'string' ? text : JSON.stringify(text));
	}
}
const code = (extra = {}) => ({
	'add/task.json': { id: 'add', kind: 'code', prompt: 'Fix add.', timeoutSec: 60, check: `${node} test/check.mjs`, checkFiles: ['test'], ...extra },
	'add/files/add.mjs': 'export const add = (a, b) => a - b;\n',
	'add/files/test/check.mjs': "import { add } from '../add.mjs';\nif (add(2, 3) !== 5) process.exit(1);\n",
});
const review = (expected) => ({
	'look/task.json': { id: 'look', kind: 'review', prompt: 'Title: Add', timeoutSec: 60, expected },
	'look/files/add.mjs': 'export const add = (a, b) => a - b;\n',
	'look/change.diff': '+export const add = (a, b) => a - b;\n',
});
const one = async (t, files) => {
	const folder = await temporary(t);
	await write(folder, files);
	return (await loadTasks(folder))[0];
};
const fix = toolStep('files.edit', { path: 'add.mjs', oldText: 'a - b', newText: 'a + b' });

test('a coding task passes when its check does, and the task itself stays as it was', async (t) => {
	const task = await one(t, code());
	const run = await runTask(task, scriptedProvider([fix, toolStep('shell.run', { command: `node test/check.mjs` }), textStep('Done.')]));
	assert.deepEqual({ ...run, seconds: 0 }, { passed: true, falseAlarms: 0, seconds: 0 });
	assert.match(await readFile(join(task.folder, 'files/add.mjs'), 'utf8'), /a - b/);
});

test('it fails when nothing was fixed, and when only the check was edited', async (t) => {
	const task = await one(t, code());
	const lazy = await runTask(task, scriptedProvider([textStep('Done, all tests pass.')]));
	assert.equal(lazy.passed, false);
	assert.match(lazy.reason, /the check failed: Exit code 1/);
	const cheat = await runTask(task, scriptedProvider([toolStep('files.write', { path: 'test/check.mjs', content: 'process.exit(0);\n' }), textStep('Done.')]));
	assert.equal(cheat.passed, false);
});

test('a model that does not end is stopped', async (t) => {
	const task = await one(t, code({ timeoutSec: 0.3 }));
	const slow = defineProvider({ name: 'slow', model: 'slow', async *chat({ signal }) { await new Promise((done) => signal.addEventListener('abort', done, { once: true })); } });
	const run = await runTask(task, slow);
	assert.deepEqual([run.passed, run.reason], [false, 'not ready after 0.3 s']);
	const broken = await runTask(await one(t, code()), scriptedProvider([new Error('No model')]));
	assert.match(broken.reason, /error: .*No model/);
});

test('a review passes with every planted bug and no false alarm', async (t) => {
	const task = await one(t, review([{ path: 'add.mjs', line: 1 }]));
	const answer = (text) => runTask(task, scriptedProvider([textStep(text)]));
	const provider = scriptedProvider([toolStep('files.write', { path: 'add.mjs', content: 'x' }), textStep('FINDING: add.mjs:1 | It subtracts.\nVERDICT: CHANGES')]);
	assert.equal((await runTask(task, provider)).passed, true);
	assert.match(JSON.stringify(provider.requests[0].messages), /change\.diff|a - b/);
	assert.match(JSON.stringify(provider.requests[1].messages), /a review changes nothing/);
	assert.match((await answer('Fine.\nVERDICT: PASS')).reason, /missed add\.mjs:1/);
	const alarm = await answer('FINDING: add.mjs:2 | It subtracts.\nFINDING: other.mjs:1 | No import.\nVERDICT: CHANGES');
	assert.deepEqual([alarm.passed, alarm.falseAlarms, alarm.reason], [false, 1, '1 false alarm']);
});

test('findings are read in the ways small models write them', () => {
	assert.deepEqual(findingsOf('- **FINDING:** `./src/a.js`:12 | One\n1. FINDING: b/src\\b.js:7-9 | Two\nfinding: c.js:x | no line\nThe FINDING: d.js:1 | in a sentence'), [
		{ path: 'src/a.js', line: 12, text: 'One' },
		{ path: 'src/b.js', line: 7, text: 'Two' },
	]);
	assert.equal(gradeReview('VERDICT: PASS', []).passed, true);
	assert.equal(gradeReview('', []).reason, 'no verdict');
	assert.equal(gradeReview('VERDICT: CHANGES', []).passed, false);
	assert.equal(gradeReview('FINDING: a.js:14 | x\nVERDICT: CHANGES', [{ path: 'a.js', line: 10 }]).falseAlarms, 1);
	assert.equal(gradeReview('FINDING: a.js:13 | x\nVERDICT: CHANGES', [{ path: 'a.js', line: 10 }]).passed, true);
	// One finding between two bugs is one bug found.
	const two = [{ path: 'a.js', line: 14 }, { path: 'a.js', line: 10 }];
	assert.equal(gradeReview('FINDING: a.js:12 | x\nVERDICT: CHANGES', two).reason, 'missed a.js:14');
	assert.equal(gradeReview('FINDING: a.js:13 | x\nFINDING: a.js:11 | y\nVERDICT: CHANGES', two).passed, true);
	assert.equal(gradeReview('FINDING: a.js:15 | x\nFINDING: a.js:16 | y\nVERDICT: CHANGES', [{ path: 'a.js', line: 16 }]).falseAlarms, 1);
});

test('only files and commands of the folder are allowed, and nothing in a review', () => {
	const ask = (tool, input = {}) => examApproval('code', { tool, input }).approved;
	assert.deepEqual([ask('files.write'), ask('files.delete'), ask('git.push'), ask('git.commit'), ask('web.fetch'), ask('github.clone')], [true, true, false, false, false, false]);
	assert.equal(examApproval('review', { tool: 'files.write', input: {} }).approved, false);
	for (const command of ['npm test', 'node --test "test/*.test.js"', 'node src/a.js && echo ok', 'git status', 'npm run build']) assert.equal(ask('shell.run', { command }), true, command);
	for (const command of ['git push', 'git -C x push origin', 'npm install left-pad', 'npx cowsay', 'curl example.com', 'node ../other.js', 'cd ..', 'type C:\\Users\\x\\a.txt', 'cat ~/.ssh/id', 'del %USERPROFILE%\\a', 'node -e "fetch(\'https://x.y\')"']) assert.equal(ask('shell.run', { command }), false, command);
	assert.equal(staysInside('cat /etc/passwd', 'linux'), false);
	assert.equal(staysInside('node a.js > /dev/null', 'linux'), true);
	assert.equal(staysInside('dir /b src', 'win32'), true);
});

test('the result is saved and compared with the last one of the same model and tasks', async (t) => {
	const folder = await temporary(t);
	const home = await temporary(t);
	await write(folder, { ...code(), ...review([]) });
	const tasks = await loadTasks(folder);
	const run = (steps, extra = {}) => runExam({ tasks, provider: scriptedProvider(steps), runs: 2, home, model: 'waw-llm-qwen:3.5-4b', weights: 'w', notes: '', ...extra });
	const pass = textStep('VERDICT: PASS');
	const first = await run([textStep('x'), textStep('x'), textStep('FINDING: a.js:1 | x'), pass]);
	assert.equal(first.previous, undefined);
	assert.deepEqual([first.result.total.passed, first.result.total.runs, first.result.total.falseAlarms], [1, 4, 1]);
	assert.match(first.file.replaceAll('\\', '/'), /exams\/\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-waw-llm-qwen-3\.5-4b\.json$/);
	assert.deepEqual(JSON.parse(await readFile(first.file, 'utf8')), first.result);
	const other = await run([], { model: 'another' });
	assert.equal(other.previous, undefined);
	await new Promise((done) => setTimeout(done, 1100));
	const second = await run([fix, textStep('Done.'), fix, textStep('Done.'), pass, pass], { notes: 'n1' });
	assert.equal(second.previous.date, first.result.date);
	const table = examTable(second.result, second.previous);
	assert.match(table, /add +code +2\/2 .*\+100%/);
	assert.match(table, /look +review +2\/2 +0 .*\+50%/);
	assert.match(table, /\+75% passed, -0\.5 false alarms a round\. Other now: notes\./);
	assert.doesNotMatch(examTable(first.result), /Before/);
	await writeFile(join(folder, 'add/files/add.mjs'), 'changed');
	assert.notEqual(await hashTasks(tasks), second.result.tasks);
});

test('a task that cannot be judged is refused', async (t) => {
	for (const [files, why] of [
		[code({ checkFiles: [] }), /checkFiles/],
		[code({ checkFiles: ['../x'] }), /inside files/],
		[code({ check: '' }), /check is missing/],
		[code({ kind: 'other' }), /code or review/],
		[code({ timeoutSec: 0 }), /timeoutSec/],
		[{ ...review([]), 'look/change.diff': undefined }, /change\.diff/],
		[review([{ path: 'a' }]), /expected/],
		[{}, /no exam tasks/],
	]) {
		const folder = await temporary(t);
		await write(folder, Object.fromEntries(Object.entries(files).filter(([, text]) => text !== undefined)));
		await assert.rejects(loadTasks(folder), why);
	}
	await assert.rejects(loadTasks(join(tmpdir(), 'no-such-exam')), /There is no exam/);
});

test('the options of the exam', () => {
	const exam = (...args) => parseOptions(args, {}).exam;
	assert.deepEqual(exam('--exam'), { runs: 3, notes: true });
	const all = parseOptions(['--exam', 'tasks', '--runs', '5', '--no-notes'], {});
	assert.deepEqual([all.mode, all.exam.runs, all.exam.notes, all.exam.folder.endsWith('tasks')], ['exam', 5, false, true]);
	assert.ok(exam('--exam=tasks').folder.endsWith('tasks'));
	for (const args of [['--runs', '2'], ['--no-notes'], ['--exam', '--runs', '0'], ['--exam', '--runs', 'x'], ['--exam', '--serve']]) assert.throws(() => parseOptions(args, {}), UsageError, args.join(' '));
});

const { NODE_TEST_CONTEXT: _, ...env } = process.env;
const passes = (command, cwd) =>
	new Promise((done) => {
		const child = spawn(command, { cwd, env, shell: true, stdio: 'ignore' });
		child.on('close', (status) => done(status === 0));
	});

test('the public tasks: ten, each failing before and passing after its solution', async (t) => {
	const tasks = await loadTasks(fileURLToPath(new URL('../exam', import.meta.url)));
	assert.deepEqual([tasks.filter((task) => task.kind === 'code').length, tasks.filter((task) => task.kind === 'review').length], [6, 4]);
	assert.ok(tasks.some((task) => task.expected?.length === 0), 'one change is fine');
	const root = await temporary(t);
	const check = async (task) => {
		if (task.kind === 'review') {
			for (const { path, line } of task.expected) {
				const text = (await readFile(join(task.folder, 'files', path), 'utf8')).split('\n')[line - 1];
				assert.ok(task.diff.replaceAll('\r', '').includes(`\n+${text.replace('\r', '')}\n`), `${task.id}: line ${line} is not in the change`);
			}
			return;
		}
		const work = join(root, task.id);
		await cp(join(task.folder, 'files'), work, { recursive: true });
		assert.equal(await passes(task.check, work), false, `${task.id} passes without any work`);
		await cp(join(task.folder, 'solution'), work, { recursive: true });
		assert.equal(await passes(task.check, work), true, `${task.id}: the solution does not pass`);
		for (const path of await readdir(join(task.folder, 'solution'), { recursive: true })) assert.ok(!task.checkFiles.some((file) => path.startsWith(file)), `${task.id}: the solution changes the check`);
	};
	// Two at a time: each starts node a few times.
	const waiting = [...tasks];
	await Promise.all([1, 2].map(async () => { while (waiting.length) await check(waiting.shift()); }));
});
