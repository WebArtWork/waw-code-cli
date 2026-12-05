import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubTools } from '../dist/github.js';

const ctx = { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: '.' };

function fakeFetch(routes) {
	const calls = [];
	const fn = async (url, init) => {
		calls.push({ url: String(url), headers: init.headers });
		const route = routes.find(([part]) => String(url).includes(part));
		if (!route) return new Response('{}', { status: 404 });
		const [, status, body] = route;
		return new Response(JSON.stringify(body), { status });
	};
	return { fn, calls };
}

const tool = (tools, name) => tools.find((t) => t.name === name);

test('the GitHub tools are read-only network tools', () => {
	const tools = githubTools();
	assert.deepEqual(tools.map((t) => t.name).sort(), ['github.branches', 'github.commits', 'github.compare', 'github.file', 'github.issues', 'github.prs', 'github.releases', 'github.repos', 'github.runs']);
	for (const t of tools) assert.deepEqual(t.access, ['network']);
});

test('runs, prs, branches, compare and releases are formatted', async () => {
	const { fn, calls } = fakeFetch([
		['/actions/runs', 200, { workflow_runs: [{ name: 'Electron release', event: 'push', head_branch: 'v0.3.0', status: 'completed', conclusion: 'success', created_at: '2026-12-05T10:00:00Z', head_sha: 'abcdef123', html_url: 'https://github.com/o/r/actions/runs/1' }] }],
		['/pulls', 200, [{ number: 7, title: 'Add dev flow', state: 'open', head: { ref: 'dev' }, base: { ref: 'master' }, user: { login: 'kris' }, updated_at: '2026-12-05T09:00:00Z', html_url: 'https://github.com/o/r/pull/7' }]],
		['/branches', 200, [{ name: 'master', protected: true, commit: { sha: '1234567890' } }, { name: 'dev', commit: { sha: 'abcdef0000' } }]],
		['/compare/master...dev', 200, { ahead_by: 2, behind_by: 0, status: 'ahead', commits: [{ sha: 'aaaaaaa1', commit: { message: 'feat: one\n\nbody' } }] }],
		['/releases', 200, [{ tag_name: 'v0.3.0', name: 'wawCode 0.3.0', published_at: '2026-12-05T10:05:00Z', assets: [{}, {}], html_url: 'https://github.com/o/r/releases/v0.3.0' }]],
	]);
	const tools = githubTools({ fetch: fn, token: () => undefined });
	const runs = await tool(tools, 'github.runs').run({ repo: 'o/r', branch: 'v0.3.0' }, ctx);
	assert.match(runs, /Electron release {2}push on v0\.3\.0 {2}completed\/success/);
	assert.match(calls[0].url, /\/repos\/o\/r\/actions\/runs\?per_page=10&branch=v0\.3\.0$/);
	assert.match(await tool(tools, 'github.prs').run({ repo: 'o/r' }, ctx), /#7 Add dev flow {2}\[open\] dev -> master {2}by kris/);
	const branches = await tool(tools, 'github.branches').run({ repo: 'o/r' }, ctx);
	assert.match(branches, /master \(protected\)/);
	assert.match(branches, /^dev /m);
	assert.match(await tool(tools, 'github.compare').run({ repo: 'o/r', base: 'master', head: 'dev' }, ctx), /dev is 2 ahead and 0 behind master \(ahead\)\.\naaaaaaa feat: one/);
	assert.match(await tool(tools, 'github.releases').run({ repo: 'o/r' }, ctx), /v0\.3\.0 {2}wawCode 0\.3\.0 .* 2 files/);
});

test('the token is sent as a header to the API and a missing repo is reported, not thrown', async () => {
	const { fn, calls } = fakeFetch([]);
	const tools = githubTools({ fetch: fn, token: 'secret-token' });
	const missing = await tool(tools, 'github.prs').run({ repo: 'o/nope' }, ctx);
	assert.equal(missing.isError, true);
	assert.match(missing.output, /answered 404/);
	assert.equal(calls[0].headers.Authorization, 'Bearer secret-token');
	assert.ok(!missing.output.includes('secret-token'), 'the token is never printed');
	const bad = await tool(tools, 'github.prs').run({ repo: 'not a repo' }, ctx);
	assert.equal(bad.isError, true);
	assert.equal(calls.length, 1, 'an invalid repository makes no request');
});

test('without a token a 404 says a private repository needs one', async () => {
	const { fn, calls } = fakeFetch([]);
	const missing = await tool(githubTools({ fetch: fn, token: () => undefined }), 'github.runs').run({ repo: 'o/private' }, ctx);
	assert.match(missing.output, /needs a token in GITHUB_TOKEN/);
	assert.equal(calls[0].headers.Authorization, undefined);
});

test('repos, file, commits and issues are formatted', async () => {
	const text = 'name: Deploy\non:\n  push:\n';
	const { fn, calls } = fakeFetch([
		['/orgs/WebArtWork/repos', 200, [{ full_name: 'WebArtWork/waw-code-cli', default_branch: 'master', pushed_at: '2026-12-05T09:00:00Z', description: 'wawCode agent' }]],
		['/contents/.github/workflows/deploy.yml', 200, { encoding: 'base64', content: Buffer.from(text).toString('base64') }],
		['/contents/skills', 200, [{ type: 'dir', name: 'ngx-angular' }, { type: 'file', name: 'README.md' }]],
		['/commits', 200, [{ sha: 'abcdef123', commit: { message: 'feat: one\n\nbody', author: { name: 'Kris', date: '2026-12-05T08:00:00Z' } } }]],
		['/issues', 200, [{ number: 3, title: 'A bug', state: 'open', labels: [{ name: 'bug' }], user: { login: 'kris' }, updated_at: '2026-12-05T07:00:00Z', html_url: 'u' }, { number: 4, title: 'A PR', pull_request: {}, state: 'open' }]],
	]);
	const tools = githubTools({ fetch: fn, token: () => undefined });
	assert.match(await tool(tools, 'github.repos').run({ owner: 'WebArtWork' }, ctx), /WebArtWork\/waw-code-cli {2}default master {2}pushed .*\n {2}wawCode agent/);
	assert.equal(await tool(tools, 'github.file').run({ repo: 'o/r', path: '.github/workflows/deploy.yml', ref: 'dev' }, ctx), text);
	assert.match(calls.at(-1).url, /deploy\.yml\?ref=dev$/);
	assert.equal(await tool(tools, 'github.file').run({ repo: 'o/r', path: 'skills' }, ctx), 'ngx-angular/\nREADME.md');
	assert.equal((await tool(tools, 'github.file').run({ repo: 'o/r', path: '../x' }, ctx)).isError, true);
	assert.match(await tool(tools, 'github.commits').run({ repo: 'o/r', branch: 'dev' }, ctx), /abcdef1 feat: one {2}by Kris/);
	const issues = await tool(tools, 'github.issues').run({ repo: 'o/r' }, ctx);
	assert.match(issues, /#3 A bug {2}\[open\] bug/);
	assert.ok(!issues.includes('A PR'), 'pull requests are not issues');
});
