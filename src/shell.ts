/**
 * shell.run with what a chat needs on a real computer: Stop and the timeout end the command with everything it
 * started (on Windows a killed cmd.exe leaves its children running, and the turn would wait for them), the output is
 * UTF-8 on Windows too, nothing waits for keyboard input, and of a long output the end is kept, where a build or a test
 * says how it went.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { StringDecoder } from 'node:string_decoder';
import type { Tool, ToolContext } from '@wawjs/ai-core';
import { confine } from '@wawjs/ai-workspace';

const run = promisify(execFile);
const windows = process.platform === 'win32';
/**
 * cmd.exe answers in an old code page, where Ukrainian names are unreadable, and it takes a new one only at its start:
 * so one cmd sets UTF-8 and starts another for the command. The command goes in through a variable with delayed
 * expansion (!NAME!), so the first cmd does not read the quotes, & and > in it.
 */
const CMD = ['/v:on', '/d', '/s', '/c', '"chcp 65001 >nul & cmd /v:off /d /s /c "!WAW_CODE_COMMAND!""'];
/** How long a stopped command may take to close its output before the answer goes back without it. */
const CLOSE_MS = 3000;

async function descendants(pid: number): Promise<number[]> {
	const { stdout } = await run('pgrep', ['-P', String(pid)]).catch(() => ({ stdout: '' }));
	const children = stdout.split('\n').filter(Boolean).map(Number);
	return [...(await Promise.all(children.map(descendants))).flat(), ...children];
}

/** Commands that serve or watch until somebody stops them; each works long enough here to show that it starts. */
const ENDLESS = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve|watch)\b|\bng\s+serve\b|\bnodemon\b|\s--watch\b|\bvite(?:\s+(?:dev|preview))?\s*$/;
const ENDLESS_SEC = 30;

/**
 * On Linux and macOS a command runs in a process group of its own. A program it leaves in the background stays in that
 * group when the shell has already ended, while a search through parent processes no longer finds it.
 */
function killGroup(pid: number): void {
	try {
		process.kill(-pid, 'SIGKILL');
	} catch {
		// Nothing of the command is left.
	}
}

/** The groups of the commands that run now. Ctrl+C in a terminal reaches only wawCode's own group, so it is passed on. */
const groups = new Set<number>();
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
const killGroups = () => groups.forEach(killGroup);
function onSignal(signal: NodeJS.Signals): void {
	killGroups();
	// Nobody else listens: wawCode ends as it would without this listener.
	const alone = process.listenerCount(signal) === 1;
	watchGroups(false);
	if (alone) process.kill(process.pid, signal);
}
function watchGroups(on: boolean): void {
	const change = on ? 'on' : 'off';
	process[change]('exit', killGroups);
	for (const signal of SIGNALS) process[change](signal, onSignal);
}
function track(pid: number): () => void {
	if (!groups.size) watchGroups(true);
	groups.add(pid);
	return () => {
		if (groups.delete(pid) && !groups.size) watchGroups(false);
	};
}

/** Stops a command and every process it started. */
async function killTree(child: ChildProcess): Promise<void> {
	if (child.pid === undefined) return;
	if (windows) await run('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).catch(() => undefined);
	else {
		// Also by parent: a program can leave the group.
		for (const pid of await descendants(child.pid)) {
			try {
				process.kill(pid, 'SIGKILL');
			} catch {
				// It ended by itself in the meantime.
			}
		}
		killGroup(child.pid);
	}
	child.kill('SIGKILL');
}

/** The start and the end of a long text, with a line that says how much is missing in the middle. */
export function outputKeeper(max: number): { add(text: string): void; text(): string } {
	const first = Math.floor(max / 4);
	const last = max - first;
	let head = '';
	let tail = '';
	let cut = 0;
	const trim = () => {
		cut += tail.length - last;
		tail = tail.slice(-last);
	};
	return {
		add(text) {
			const room = Math.max(first - head.length, 0);
			head += text.slice(0, room);
			tail += text.slice(room);
			if (tail.length > last * 2) trim();
		},
		text() {
			if (tail.length > last) trim();
			return (cut ? `${head}\n... (${cut} characters cut here)\n${tail}` : head + tail).trim();
		},
	};
}

/** The workspace's shell.run with its description and input, and the running done here. */
export function runsCommands(tool: Tool, options: { maxOutput: number; commandTimeoutSec: number }): Tool {
	return {
		...tool,
		description: `${tool.description} Nobody can type into it. A command that does not end by itself, such as a dev server or a watcher, is stopped after timeoutSec (default ${options.commandTimeoutSec}, a dev server or a watcher always after ${ENDLESS_SEC}): give the user the command to run in their own terminal instead.`,
		run: async ({ command, cwd = '.', timeoutSec }: { command: string; cwd?: string; timeoutSec?: number }, { signal, cwd: root }: ToolContext) => {
			const { absolute } = await confine(root, cwd);
			if (!(await stat(absolute).catch(() => undefined))?.isDirectory()) return { output: `There is no folder ${cwd} in the workspace.`, isError: true };
			if (windows && command.trim().includes('\n')) return { output: 'cmd.exe runs one line only. Join the commands with && or write them to a script file with files.write and run that.', isError: true };
			if (signal.aborted) return { output: 'Cancelled.', isError: true };
			// Also when the model asks for longer: a small one copies the default from the description.
			const endless = ENDLESS.test(command);
			const limit = Math.min(timeoutSec ?? options.commandTimeoutSec, endless ? ENDLESS_SEC : Infinity);
			return new Promise<{ output: string; isError: boolean }>((resolve) => {
				const child = spawn(windows ? (process.env.ComSpec ?? 'cmd.exe') : '/bin/sh', windows ? CMD : ['-c', command], {
					cwd: absolute,
					windowsVerbatimArguments: windows,
					windowsHide: true,
					detached: !windows,
					stdio: ['ignore', 'pipe', 'pipe'],
					env: { ...process.env, ...(windows ? { WAW_CODE_COMMAND: command, PYTHONIOENCODING: process.env.PYTHONIOENCODING ?? 'utf-8' } : {}) },
				});
				const untrack = windows || child.pid === undefined ? () => undefined : track(child.pid);
				const kept = outputKeeper(options.maxOutput);
				for (const stream of [child.stdout, child.stderr]) {
					const decoder = new StringDecoder('utf8');
					stream.on('data', (chunk: Buffer) => kept.add(decoder.write(chunk)));
				}
				let stopped = '';
				let settled = false;
				const settle = (head: string, isError: boolean) => {
					if (settled) return;
					settled = true;
					untrack();
					clearTimeout(timer);
					signal.removeEventListener('abort', onAbort);
					const body = kept.text();
					resolve({ output: body ? `${head}\n${body}` : head, isError });
				};
				const stop = (head: string) => {
					if (stopped) return;
					stopped = head;
					void killTree(child).then(() => setTimeout(() => settle(stopped, true), CLOSE_MS).unref());
				};
				const onAbort = () => stop('Cancelled.');
				const timer = setTimeout(() => stop(`Stopped after ${limit} s.${endless ? ' It runs until somebody stops it, so it is off now: tell the user to run it in their own terminal.' : ''}`), limit * 1000);
				signal.addEventListener('abort', onAbort, { once: true });
				child.on('error', (error) => settle(`Could not run the command: ${error.message}`, true));
				child.on('close', (code) => settle(stopped || `Exit code ${code}.`, Boolean(stopped) || code !== 0));
			});
		},
	};
}
