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
