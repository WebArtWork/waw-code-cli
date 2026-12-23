import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { config } from '../dist/config.js';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);
const cli = (args, env = {}) => run(process.execPath, ['dist/cli.js', ...args], { cwd: projectRoot, env: { ...process.env, ...env } });

test('the command prints help and its version', async () => {
	const help = await cli(['--help']);
	assert.match(help.stdout, /^waw-code: a coding agent/);
	assert.match(help.stdout, /--serve \[--port N\]/);
	assert.match(help.stdout, /--workspaces <folder>/);
	const version = await cli(['--version']);
	assert.equal(version.stdout.trim(), config.version);
	await assert.rejects(cli(['--nope']), (e) => e.code === 2 && /Unknown option --nope/.test(e.stderr));
});

test('--sessions and --projects read the data folder', async () => {
	const home = await mkdtemp(join(tmpdir(), 'cli-home-'));
	try {
		assert.match((await cli(['--sessions', '--home', home])).stdout, /No sessions yet\./);
		assert.match((await cli(['--projects', '--home', home])).stdout, /No projects yet\./);
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});

test('--serve answers the wawCode app and wawServer: kept token, CORS, projects', async () => {
	const home = await mkdtemp(join(tmpdir(), 'cli-serve-'));
	const child = spawn(process.execPath, ['dist/cli.js', '--serve', '--port', '0', '--home', home, '--no-setup', '--cors', 'https://app.example'], {
		cwd: projectRoot,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	try {
		let out = '';
		const url = await new Promise((resolve, reject) => {
			child.stdout.on('data', (d) => {
				out += d;
				const match = /API: (http:\/\/127\.0\.0\.1:\d+)/.exec(out);
				if (match && /Allowed web apps/.test(out)) resolve(match[1]);
			});
			child.on('exit', (code) => reject(new Error(`exited with ${code}: ${out}`)));
		});
		assert.match(out, /Token: in .*token/, 'not printed into logs when there is no terminal');
		assert.match(out, /Allowed web apps: http:\/\/localhost:4200, https:\/\/code\.webart\.work, https:\/\/app\.example/);
		const token = (await readFile(join(home, 'token'), 'utf8')).trim();
		const call = (path, init = {}) => fetch(`${url}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', origin: 'http://localhost:4200' } });

		const info = await (await call('/v1/info')).json();
		assert.equal(info.agent.name, config.name);
		assert.equal(info.schemaVersion, '0.2');
		const created = await call('/v1/projects', { method: 'POST', body: JSON.stringify({ name: 'Demo' }) });
		assert.equal(created.status, 201);
		assert.equal(created.headers.get('access-control-allow-origin'), 'http://localhost:4200');
		const list = await (await call('/v1/projects')).json();
		assert.equal(list.projects[0].name, 'Demo');
		const projects = (await cli(['--projects', '--home', home])).stdout;
		assert.match(projects, /Demo  \(0 sessions\)/, 'the terminal sees what the app made');
	} finally {
		child.kill();
		await rm(home, { recursive: true, force: true }).catch(() => undefined);
	}
});

test('--serve with --workspaces works from that folder and creates it', async () => {
	const home = await mkdtemp(join(tmpdir(), 'cli-ws-'));
	const root = join(home, 'ws', 'waw-code');
	const child = spawn(process.execPath, ['dist/cli.js', '--serve', '--port', '0', '--home', join(home, 'h'), '--workspaces', root, '--no-setup'], { cwd: projectRoot, stdio: ['ignore', 'pipe', 'pipe'] });
	try {
		let out = '';
		await new Promise((resolve, reject) => {
			child.stdout.on('data', (d) => {
				out += d;
				if (/Project folders/.test(out)) resolve();
			});
			child.on('exit', (code) => reject(new Error(`exited with ${code}: ${out}`)));
		});
		const { stat } = await import('node:fs/promises');
		assert.equal((await stat(root)).isDirectory(), true);
	} finally {
		child.kill();
		await rm(home, { recursive: true, force: true }).catch(() => undefined);
	}
});

test('mistakes on the command line are explained in words', async () => {
	const home = await mkdtemp(join(tmpdir(), 'cli-words-'));
	const env = { WAW_CODE_HOME: home, WAW_CODE_PROVIDER: '', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' };
	try {
		await assert.rejects(cli([''], env), (e) => e.code === 2 && /The task is empty/.test(e.stderr));
		await assert.rejects(cli(['--port='], env), (e) => e.code === 2 && /--port/.test(e.stderr));
		await assert.rejects(cli(['--resume', 'nope'], env), (e) => e.code === 2 && /No session nope/.test(e.stderr));
		const { createServer } = await import('node:net');
		const busy = createServer().listen(0, '127.0.0.1');
		await new Promise((resolve) => busy.once('listening', resolve));
		try {
			await assert.rejects(cli(['--serve', '--no-setup', '--port', String(busy.address().port)], env), (e) => /is taken/.test(e.stderr) && !/EADDRINUSE/.test(e.stderr));
		} finally {
			busy.close();
		}
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});

test('a missing Claude key names both ways on, for a message and for the setup', async () => {
	const { explainsKey } = await import('../dist/agent.js');
	const sdk = new Error('Could not resolve authentication method. Expected one of apiKey, authToken');
	const provider = explainsKey({ name: 'anthropic', model: 'm', async *chat() { throw sdk; }, async setup() { throw sdk; } });
	assert.equal(provider.name, 'anthropic');
	const wanted = /ANTHROPIC_API_KEY.*WAW_CODE_PROVIDER=ollama/;
	await assert.rejects(async () => { for await (const _ of provider.chat({})); }, wanted);
	await assert.rejects(provider.setup({}), wanted);
	const other = explainsKey({ name: 'a', model: 'm', async *chat() { throw new Error('rate limit'); } });
	await assert.rejects(async () => { for await (const _ of other.chat({})); }, /^Error: rate limit$/);
});
