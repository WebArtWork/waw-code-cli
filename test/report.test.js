import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryProjectStore, MemorySessionStore } from '@wawjs/ai-core';
import { scriptedProvider, textStep, toolStep } from '@wawjs/ai-core/testing';
import { buildAgent } from '../dist/agent.js';
import { REPORT_TITLE, withoutReports, workReport } from '../dist/report.js';

let n = 0;
const call = (tool, input, output, isError = false) => {
	const callId = `c${n++}`;
	return [{ type: 'tool_call', callId, tool, input }, { type: 'tool_result', callId, tool, output, isError }];
};
const report = (...calls) => workReport(calls.flat());

test('a failed command stays visible, with its exit code and last line', () => {
	const out = report(call('files.edit', { path: 'a.js' }, 'Edited a.js'), call('shell.run', { command: 'npm test' }, 'Exit code 1.\nrunning\n2 tests failed', true));
	assert.match(out, /FAILED commands:\n- `npm test`: exit code 1, last line: `2 tests failed`/);
	assert.match(out, /Files:\n- `a\.js` edited/);
});

test('a command that passes when run again is not a failure', () => {
	const out = report(call('shell.run', { command: 'npm test' }, 'Exit code 1.', true), call('files.edit', { path: 'a.js' }, 'Edited'), call('shell.run', { command: 'npm test' }, 'Exit code 0.\nok'));
	assert.doesNotMatch(out, /FAILED|changed after/);
	assert.match(out, /Commands:\n- `npm test`: exit code 0/);
});

test('a check older than the last change, or no check at all, is said', () => {
	assert.match(report(call('shell.run', { command: 'npm test' }, 'Exit code 0.'), call('files.write', { path: 'b.js' }, 'Created')), /exit code 0 \(files changed after this run\)/);
	assert.match(report(call('files.write', { path: 'b.js' }, 'Created')), /Checks:\n- none/);
});

test('refused actions, failed edits and git results are listed; reading alone gives no report', () => {
	const out = report(
		call('files.delete', { path: 'x' }, 'The user denied files.delete. Do not try', true),
		call('files.edit', { path: 'y' }, 'oldText was not found in y.', true),
		call('git.commit', { message: 'fix: a' }, 'Committed abc123 fix: a'),
		call('git.push', {}, 'no such remote', true),
	);
	assert.match(out, /Refused by the user, not done:\n- files\.delete `x`/);
	assert.match(out, /Changes that did not work:\n- files\.edit `y`: oldText was not found/);
	assert.match(out, /- git\.commit: Committed abc123 fix: a\n- git\.push: FAILED, no such remote/);
	assert.equal(report(call('files.read', { path: 'a' }, 'text'), call('shell.run', {}, 'The input is not valid: command', true)), '');
});

test('an answer that claims work without any tool call is corrected', () => {
	const text = (delta) => workReport([{ type: 'text', delta }]);
	assert.match(text('Я запустив команду `npm test`.'), /no tool was called/);
	assert.match(text('I ran the tests and all pass.'), /no tool was called/);
	assert.equal(text('Run `npm test` to check it.'), '');
	assert.equal(text('Привіт! Чим допомогти?'), '');
	assert.equal(report(call('files.edit', {}, 'The input is not valid: input.path is required.', true)), '');
});

test('the report reaches the answer, the events and the saved session even when the model claims success', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'waw-report-'));
	try {
		await writeFile(join(dir, 'check.mjs'), "console.error('add is wrong'); process.exit(3);\n");
		const command = `"${process.execPath}" check.mjs`;
		const sessions = new MemorySessionStore();
		const agent = buildAgent({ provider: scriptedProvider([toolStep('shell.run', { command }, 'c1'), textStep('Everything passes.'), textStep('Hello.')]), sessions, projects: new MemoryProjectStore(), cwd: dir });
		const result = await agent.run('check it', { approve: async () => ({ approved: true }) });
		assert.match(result.text, /^Everything passes\./);
		assert.match(result.text, /FAILED commands:\n.*exit code 3, last line: `add is wrong`/);
		assert.deepEqual(result.events.map((e) => e.seq), result.events.map((_, i) => i), 'events stay numbered in order');
		assert.equal(result.events.at(-1).type, 'done');
		const saved = await sessions.get(result.session.id);
		assert.ok(JSON.stringify(saved.messages.at(-1)).includes(REPORT_TITLE));
		const next = await agent.run('hi', { session: result.session.id });
		assert.equal(next.text, 'Hello.', 'a turn without work has no report, and the session is not busy');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('the model never sees earlier reports, the rest of the provider stays its own', () => {
	const seen = [];
	const provider = { kind: 'provider', name: 'p', get model() { return 'live'; }, chat: (request) => (seen.push(request.messages), []) };
	const wrapped = withoutReports(provider);
	const text = (t) => ({ type: 'text', text: t });
	const user = { role: 'user', content: [text(REPORT_TITLE)] };
	wrapped.chat({ system: '', tools: [], messages: [user, { role: 'assistant', content: [text('Fixed.'), text(`\n\n${REPORT_TITLE}\nx`)] }, { role: 'assistant', content: [text(REPORT_TITLE)] }] });
	assert.deepEqual(seen[0], [user, { role: 'assistant', content: [text('Fixed.')] }]);
	assert.deepEqual([wrapped.name, wrapped.model], ['p', 'live']);
});
