import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scriptedProvider, textStep, toolStep } from '@wawjs/ai-core/testing';
import { buildAgent } from '../dist/agent.js';
import { PlanStore, planTools } from '../dist/plan.js';

const ctx = { sessionId: 's_1', callId: 'c', signal: new AbortController().signal, cwd: '.' };
const setup = (dir) => {
	const store = new PlanStore(dir);
	const [set, done, show] = planTools(store);
	return {
		store,
		set: (steps) => set.run({ steps }, ctx),
		done: (input = {}) => done.run(input, ctx),
		show: () => show.run({}, ctx),
		ran: (command, ok = true) => store.observe('s_1', 'shell.run', { command }, ok ? 'Exit code 0.\nok' : 'Exit code 1.\n1 failed', !ok),
		edited: () => store.observe('s_1', 'files.edit', { path: 'a.js' }, 'Edited a.js', false),
	};
};

test('a step with a check closes only after the check passed in this step, after the last change', () => {
	const p = setup();
	assert.match(p.set([{ text: 'fix add', files: ['a.js'], check: 'npm test' }, { text: 'fix sub', check: 'npm test' }]), /files: a\.js\), run its check `npm test`/);
	assert.match(p.done({ note: 'tests pass' }).output, /did not run in this step/);
	p.ran('npm test', false);
	assert.match(p.done().output, /failed: Exit code 1\. 1 failed/);
	p.ran('npm test');
	p.edited();
	assert.match(p.done().output, /files changed after/);
	p.ran('cd "my app" && npm test');
	assert.match(p.done().output, /ran in .*my app, not in the folder of this step/, 'the tests of another folder prove nothing');
	p.ran(' npm  test 2>&1');
	assert.match(p.done(), /\[x\] 1\. fix add\n\[ \] 2\. fix sub/);
	assert.match(p.done().output, /did not run in this step/, 'the pass of step 1 does not prove step 2');
	p.ran('npm test || true');
	assert.equal(p.done().isError, true, 'another command is not the check');
});

test('a command that may have changed files after the check makes it run again', () => {
	const p = setup();
	p.set([{ text: 'one', check: 'npm test' }, 'two']);
	p.ran('npm test');
	p.ran('node codemod.mjs');
	assert.match(p.done().output, /`node codemod\.mjs` ran after `npm test` and may have changed files\. Run the check again/);
	p.ran('npm test');
	p.ran('sed -i s/a/b/ a.js', false);
	assert.equal(p.done().isError, true, 'a failed command may have changed something too');
	p.ran('npm test');
	p.ran('git status > a.js');
	assert.equal(p.done().isError, true, 'the output went into a file');
	p.ran('npm test');
	for (const reads of ['git status', 'cd shop && git diff', 'dir', 'node --version']) p.ran(reads);
	assert.match(p.done(), /\[x\] 1\. one/, 'looking changes nothing');
});

test('a step that cannot be checked stays visible as not verified', () => {
	const p = setup();
	p.set([{ text: 'deploy', check: 'npm run e2e' }]);
	assert.match(p.done({ unverified: 'no browser here' }), /\[!\] 1\. deploy \(NOT VERIFIED: no browser here\)\nNo steps are left.*not verified/);
	p.ran('npm run e2e');
	p.set([{ text: 'deploy', check: 'npm run e2e' }]);
	p.ran('npm run e2e');
	assert.match(p.done({ unverified: 'not needed' }), /\[x\] 1\. deploy\n/, 'a passed check wins');
	assert.equal(p.set(Array.from({ length: 13 }, (_, i) => `step ${i}`)).isError, true, 'too many steps are refused, not cut');
});

test('the plan survives a restart and goes away with its session', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'waw-plan-'));
	try {
		const p = setup(dir);
		p.set([{ text: 'one', check: 'npm test' }, 'two']);
		p.ran('npm test');
		p.done();
		const again = setup(dir);
		assert.match(again.show(), /\[x\] 1\. one\n\[ \] 2\. two\nNow do only step 2/);
		again.store.delete('s_1');
		assert.equal(setup(dir).show().isError, true);
		await writeFile(join(dir, 's_1.json'), '{broken');
		assert.equal(setup(dir).show().isError, true, 'a broken file is no plan, not a crash');
		assert.equal(new PlanStore(dir).get('../x'), undefined);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a passed check closes the step the model forgot, only once its files were changed', () => {
	const p = setup();
	p.set([{ text: 'one', files: ['./a.js', 'b.js'], check: 'npm test' }, 'two', 'three']);
	p.ran('npm test');
	assert.match(p.show(), /\[ \] 1/, 'nothing was changed yet');
	p.edited();
	p.ran('npm test');
	assert.match(p.show(), /\[ \] 1/, 'b.js is still to be changed');
	p.store.observe('s_1', 'files.write', { path: 'b.js' }, 'Created b.js', false);
	assert.match(p.show(), /\[ \] 1/, 'the check is older than the change');
	p.ran('npm test');
	assert.match(p.show(), /\[x\] 1\. one\n\[ \] 2\. two/);
	assert.match(p.done(), /\[x\] 1\. one\n\[ \] 2\. two/, 'the plan.done that follows is about step 1, not step 2');
	assert.match(p.done(), /\[x\] 2\. two\n\[ \] 3/);
});

test('a file named in a step is the same file by its full path', () => {
	const store = new PlanStore();
	store.save('s', [{ text: 'a', files: ['cart.js'], check: 'npm test', state: 'open' }]);
	store.observe('s', 'files.edit', { path: 'C:\\work\\shop\\old-cart.js' }, 'Edited', false);
	store.observe('s', 'shell.run', { command: 'npm test' }, 'Exit code 0.', false);
	assert.equal(store.get('s')[0].state, 'open', 'another file whose name ends the same');
	store.observe('s', 'files.edit', { path: 'C:\\work\\shop\\cart.js' }, 'Edited', false);
	store.observe('s', 'shell.run', { command: 'cd C:/work/shop && npm test' }, 'Exit code 0.', false);
	assert.equal(store.get('s')[0].state, 'done');
});

test('a check counts only in the folder it is about', () => {
	const store = new PlanStore();
	const step = (check, files) => store.save('s', [{ text: 'a', check, ...(files ? { files } : {}), state: 'open' }]);
	const edit = (path) => store.observe('s', 'files.edit', { path }, 'Edited', false);
	const run = (command, cwd, ok = true) => store.observe('s', 'shell.run', { command, ...(cwd ? { cwd } : {}) }, ok ? 'Exit code 0.' : 'Exit code 1.', !ok);
	const state = () => store.get('s')[0].state;

	step('cd shop && npm test');
	edit('shop/a.js');
	run('npm test', 'other-project');
	run('cd other-project && npm test');
	run('npm test');
	run('cd test && npm test', 'shop');
	assert.equal(state(), 'open', 'other folders do not prove the shop');
	assert.match(store.verify('s', store.get('s')[0]).text, /ran in .*test, not in .*shop/);
	run('npm test', './shop');
	assert.equal(state(), 'done', 'cwd and cd name the same folder');

	step('npm test');
	edit('shop/a.js');
	run('npm test', 'other-project');
	assert.equal(state(), 'open', 'a check without a folder: not where the changed file is');
	run('npm test', 'shop', false);
	run('npm test', 'other-project');
	assert.match(store.verify('s', store.get('s')[0]).text, /failed/, 'a pass elsewhere does not hide the failure');
	run('cd /d "shop" && npm test');
	assert.equal(state(), 'done');

	step('npm test', ['shop/a.js', 'lib/b.js']);
	edit('shop/a.js');
	edit('lib/b.js');
	run('npm test', 'shop');
	assert.equal(state(), 'open', 'the other half of the step is not checked there');
	run('npm test');
	assert.equal(state(), 'done');
});

test('in a real turn a check in an attached folder counts there and not in the workspace', async () => {
	const home = await mkdtemp(join(tmpdir(), 'waw-plan-folder-'));
	try {
		const [work, shop] = [join(home, 'work'), join(home, 'else', 'shop')];
		for (const folder of [work, shop]) {
			await mkdir(folder, { recursive: true });
			await writeFile(join(folder, 'check.mjs'), "console.log('ok');\n");
		}
		await writeFile(join(shop, 'old.js'), '1\n');
		const check = `"${process.execPath}" check.mjs`;
		const provider = scriptedProvider([
			toolStep('plan.set', { steps: [{ text: 'first', files: ['old.js'], check }, { text: 'second', check: `cd shop && ${check}` }] }, 'c1'),
			toolStep('files.delete', { path: 'old.js' }, 'c2'),
			toolStep('shell.run', { command: check }, 'c3'),
			toolStep('plan.done', {}, 'c4'),
			toolStep('shell.run', { command: check, cwd: 'shop' }, 'c5'),
			toolStep('plan.done', {}, 'c6'),
			toolStep('shell.run', { command: check, cwd: shop }, 'c7'),
			toolStep('plan.done', {}, 'c8'),
			textStep('Ready.'),
		]);
		const agent = buildAgent({ provider, home, cwd: work });
		const result = await agent.run(`clean up\n<attached>\n- folder: ${shop.replace(/\\/g, '/')}\n</attached>`, { approve: async () => ({ approved: true }) });
		const outputs = Object.fromEntries(result.events.filter((e) => e.type === 'tool_result').map((e) => [e.callId, e]));
		assert.equal(outputs.c3.isError, false, outputs.c3.output);
		assert.match(outputs.c4.output, /not in the folder of this step/);
		assert.match(outputs.c6.output, /\[x\] 1\. first\n\[ \] 2/);
		assert.match(outputs.c8.output, /\[x\] 2\. second/);
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});

test('in a real turn the agent cannot close a step on its word, and the report names what is open', async () => {
	const home = await mkdtemp(join(tmpdir(), 'waw-plan-agent-'));
	try {
		const check = `"${process.execPath}" check.mjs`;
		await writeFile(join(home, 'check.mjs'), "console.log('ok');\n");
		const provider = scriptedProvider([
			toolStep('plan.set', { steps: [{ text: 'first', check }, { text: 'second', check: 'npm run e2e' }, { text: 'third' }] }, 'c1'),
			toolStep('plan.done', { note: 'done, trust me' }, 'c2'),
			toolStep('shell.run', { command: check }, 'c3'),
			toolStep('plan.done', {}, 'c4'),
			toolStep('plan.done', { unverified: 'no browser' }, 'c5'),
			textStep('All done.'),
		]);
		const agent = buildAgent({ provider, home, cwd: home });
		const result = await agent.run('big task', { approve: async () => ({ approved: true }) });
		const outputs = Object.fromEntries(result.events.filter((e) => e.type === 'tool_result').map((e) => [e.callId, e]));
		assert.deepEqual([outputs.c2.isError, outputs.c4.isError], [true, false]);
		assert.match(result.text, /Plan steps not finished or not verified:\n- not verified: 2\. second \(no browser\)\n- not done: 3\. third/);
		const file = join(home, 'plans', `${result.session.id}.json`);
		assert.ok(existsSync(file));
		await agent.deleteSession(result.session.id);
		assert.ok(!existsSync(file), 'the plan is deleted with its session');
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});
