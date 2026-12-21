import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectTools } from '../dist/projects.js';

const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' });

test('projects.status reports every repository in a folder, read-only', async () => {
	const root = await mkdtemp(join(tmpdir(), 'waw-projects-'));
	try {
		await mkdir(join(root, 'alpha'));
		await mkdir(join(root, 'beta'));
		await mkdir(join(root, 'plain'));
		for (const name of ['alpha', 'beta']) {
			git(join(root, name), 'init', '-q', '-b', 'dev');
			await writeFile(join(root, name, 'a.txt'), 'x');
			git(join(root, name), 'add', '.');
			git(join(root, name), 'commit', '-q', '-m', `first of ${name}`);
		}
		git(join(root, 'alpha'), 'tag', 'v1.0.0');
		await writeFile(join(root, 'beta', 'b.txt'), 'y');
		const [status] = projectTools();
		assert.deepEqual(status.access, ['read']);
		const out = await status.run({}, { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: root });
		assert.match(out, /alpha: branch dev, clean, no upstream, last tag v1\.0\.0\n {2}last commit: \w+ first of alpha/);
		assert.match(out, /beta: branch dev, 1 uncommitted change, no upstream, last tag -/);
		assert.ok(!out.includes('plain:'), 'a folder that is not a repository is skipped');
		assert.match(out, /nothing was fetched/);
		const one = await status.run({ path: 'alpha' }, { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: root });
		assert.match(one, /^alpha: branch dev/);
		await assert.rejects(Promise.resolve(status.run({ path: '..' }, { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: root })));
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('project.inspect describes one project before editing, without credentials', async () => {
	const root = await mkdtemp(join(tmpdir(), 'waw-inspect-'));
	try {
		const app = join(root, 'app');
		await mkdir(join(app, 'src'), { recursive: true });
		git(app, 'init', '-q', '-b', 'dev');
		git(app, 'remote', 'add', 'origin', 'https://user:secret-token@github.com/Org/app.git');
		await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'demo', version: '1.2.3', scripts: { build: 'ng build', test: 'vitest', 'test:e2e': 'playwright test', other: 'x' }, dependencies: { '@wawjs/ngx-ui': '^0.5.0', rxjs: '^7' } }));
		await writeFile(join(app, 'pnpm-lock.yaml'), '');
		await writeFile(join(app, 'AGENTS.md'), 'rules');
		await writeFile(join(app, 'src', 'AGENTS.md'), 'closer rules');
		await writeFile(join(app, 'a.txt'), 'x');
		git(app, 'add', '.');
		git(app, 'commit', '-q', '-m', 'first');
		await writeFile(join(app, 'b.txt'), 'y');
		const inspect = projectTools().find((t) => t.name === 'project.inspect');
		assert.deepEqual(inspect.access, ['read']);
		const ctx = { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: root };
		const out = await inspect.run({ path: 'app/src' }, ctx);
		assert.match(out, /repository: app \(app\)/);
		assert.match(out, /branch: dev, 1 uncommitted change/);
		assert.match(out, /remote: https:\/\/github\.com\/Org\/app\.git/);
		assert.ok(!out.includes('secret-token'), 'a token in the remote never reaches the model');
		assert.match(out, /package: demo 1\.2\.3, manager: pnpm/);
		assert.match(out, /scripts: build: ng build \| test: vitest \| test:e2e: playwright test\n/);
		assert.match(out, /@wawjs packages: @wawjs\/ngx-ui@\^0\.5\.0\n/);
		assert.match(out, /guides to read first \(closest first\): app\/src\/AGENTS\.md, app\/AGENTS\.md/);
		const plain = await inspect.run({ path: '.' }, ctx);
		assert.match(plain, /not inside a git repository/);
		await assert.rejects(Promise.resolve(inspect.run({ path: '..' }, ctx)));
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
