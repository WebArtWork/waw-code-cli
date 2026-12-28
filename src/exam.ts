/**
 * The exam: a fixed set of small tasks, run before and after a change of the model, its notes, the skills or the
 * rules, so that the difference is measured and not guessed. A task is a folder:
 *
 *   task.json    id, kind (code or review), prompt, timeoutSec; for code: check (a command) and checkFiles (what the
 *                check uses); for review: expected, the planted bugs as { path, line }
 *   files/       the small project it works on
 *   change.diff  the change to review (review)
 *
 * Every run works on a copy in a new temporary folder with its own data folder. Files and commands are approved only
 * there and everything else is refused. A command is judged by its text, which stops mistakes and not a hostile
 * model: this is no sandbox.
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import type { ApprovalRequest, Provider } from '@wawjs/ai-core';
import { workspaceTools } from '@wawjs/ai-workspace';
import { buildAgent, config } from './agent.js';
import { runsCommands } from './shell.js';

export interface Place {
	path: string;
	line: number;
}

export interface ExamTask {
	id: string;
	kind: 'code' | 'review';
	prompt: string;
	timeoutSec: number;
	check?: string;
	/** Restored from the task before the check, so the model cannot pass by editing the test. */
	checkFiles?: string[];
	expected?: Place[];
	diff?: string;
	folder: string;
}

export interface ExamRun {
	passed: boolean;
	/** Why it did not pass. */
	reason?: string;
	falseAlarms: number;
	seconds: number;
}

export interface ExamResult {
	date: string;
	version: string;
	model: string;
	/** The fingerprint of the model's weights, when Ollama says it. */
	weights: string;
	/** A hash of the notes the model got; empty without notes. */
	notes: string;
	/** A hash of the tasks: only results of the same tasks are compared. */
	tasks: string;
	runs: number;
	total: { passed: number; runs: number; falseAlarms: number; seconds: number };
	results: Array<{ id: string; kind: ExamTask['kind']; runs: ExamRun[] }>;
}

const CHECK_SEC = 120;
/** A finding this many lines away from the planted bug still means it. */
const NEAR = 3;

export const shortHash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

const inside = (root: string, path: string) => {
	const from = relative(root, path);
	return from !== '' && !isAbsolute(from) && from !== '..' && !from.startsWith(`..${sep}`);
};

/** Reads the tasks of a folder, in the order of their names, and refuses what could not be judged. */
export async function loadTasks(folder: string): Promise<ExamTask[]> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(() => {
		throw new Error(`There is no exam in ${folder}. The public tasks are in the exam folder of https://github.com/WebArtWork/waw-code-cli.`);
	});
	const tasks: ExamTask[] = [];
	for (const name of entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
		const root = join(folder, name);
		const wrong = (what: string) => new Error(`Exam task ${name}: ${what}.`);
		let task: ExamTask;
		try {
			task = { ...(JSON.parse(await readFile(join(root, 'task.json'), 'utf8')) as ExamTask), folder: root };
		} catch (error) {
			throw wrong(`task.json cannot be read (${(error as Error).message})`);
		}
		if (typeof task.id !== 'string' || !task.id) throw wrong('id is missing');
		if (tasks.some((other) => other.id === task.id)) throw wrong(`the id ${task.id} is there twice`);
		if (typeof task.prompt !== 'string' || !task.prompt.trim()) throw wrong('prompt is missing');
		if (!(task.timeoutSec > 0)) throw wrong('timeoutSec must be a number of seconds');
		if (!(await readdir(join(root, 'files')).catch(() => [])).length) throw wrong('files/ is empty');
		if (task.kind === 'code') {
			if (typeof task.check !== 'string' || !task.check.trim()) throw wrong('check is missing');
			if (!Array.isArray(task.checkFiles) || !task.checkFiles.length) throw wrong('checkFiles must name the files the check uses');
			if (task.checkFiles.some((path) => typeof path !== 'string' || !inside(root, resolve(root, path)))) throw wrong('checkFiles must be inside files/');
		} else if (task.kind === 'review') {
			if (!Array.isArray(task.expected) || task.expected.some((bug) => typeof bug?.path !== 'string' || !Number.isInteger(bug.line))) throw wrong('expected must be a list of { path, line }');
			task.diff = await readFile(join(root, 'change.diff'), 'utf8').catch(() => {
				throw wrong('change.diff is missing');
			});
		} else throw wrong('kind must be code or review');
		tasks.push(task);
	}
	if (!tasks.length) throw new Error(`There are no exam tasks in ${folder}.`);
	return tasks;
}

/** The same tasks give the same hash, also after a checkout with other line ends. */
export async function hashTasks(tasks: readonly ExamTask[]): Promise<string> {
	const hash = createHash('sha256');
	for (const task of tasks) {
		const files = (await readdir(task.folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
		for (const file of files.sort()) hash.update(`${task.id}/${relative(task.folder, file).replaceAll('\\', '/')}\n${(await readFile(file, 'utf8')).replaceAll('\r\n', '\n')}\n`);
	}
	return hash.digest('hex').slice(0, 16);
}

const NETWORK = /\bgit\s+(?:\S+\s+)*?(?:push|pull|fetch|clone|remote)\b|\b(?:curl|wget|ssh|scp|gh|npx|ollama)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:i|ci|install|add|publish|update|exec|login)\b|\bInvoke-WebRequest\b|https?:\/\//i;
const ELSEWHERE = /(?:^|[\s"'=(:\\/])\.\.(?:[\\/\s"']|$)|(?:^|[\s"'=(])(?:~|[a-z]:[\\/]|\\\\)|\$HOME|%\w+%|\$env:/i;

/** Whether a command seems to stay in the task's folder and off the network. */
export function staysInside(command: string, platform: string = process.platform): boolean {
	if (NETWORK.test(command) || ELSEWHERE.test(command)) return false;
	// An absolute path; on Windows a word such as /b is a switch of the command.
	const paths = platform === 'win32' ? /(?:^|[\s"'=(])\/[\w.-]+\//.test(command) : /(?:^|[\s"'=(<>])\/(?!dev\/null\b)/.test(command);
	return !paths;
}

/** Answers for the person: files and commands of a coding task, inside its folder, and nothing else. */
export function examApproval(kind: ExamTask['kind'], request: Pick<ApprovalRequest, 'tool' | 'input'>): { approved: boolean; reason?: string } {
	if (kind === 'review') return { approved: false, reason: 'a review changes nothing and runs nothing' };
	// The files tools and the folder of a command are confined to the workspace by the tools themselves.
	if (['files.write', 'files.edit', 'files.delete'].includes(request.tool)) return { approved: true };
	if (request.tool === 'shell.run' && staysInside(String((request.input as { command?: unknown })?.command ?? ''))) return { approved: true };
	return { approved: false, reason: 'the exam allows only files and commands inside this folder, without the network' };
}

export interface Finding extends Place {
	text: string;
}

const cleanPath = (path: string) => normalize(path.replace(/[`*"']/g, '').trim().replace(/^[ab]\//, '')).replaceAll('\\', '/');

/** The lines `FINDING: path:line | text` of a review, which the wawCode app asks for too. */
export function findingsOf(answer: string): Finding[] {
	return [...answer.matchAll(/^[^\w\n]*(?:\d+[.)][^\w\n]*)?FINDING:[*_\s]*(.+?):(\d+)(?:-\d+)?[`*\s]*\|\s*(.+)$/gim)].map(([, path, line, text]) => ({ path: cleanPath(path!), line: Number(line), text: text!.trim() }));
}

/** All planted bugs found and nothing else reported. */
export function gradeReview(answer: string, expected: readonly Place[]): Omit<ExamRun, 'seconds'> {
	const findings = findingsOf(answer);
	const same = (finding: Place, bug: Place) => finding.path === cleanPath(bug.path) && Math.abs(finding.line - bug.line) <= NEAR;
	// One finding stands for one bug. In the order of lines, the first free finding near a bug is always the right one to take.
	const free = findings.slice().sort((a, b) => a.line - b.line);
	const missed = expected
		.slice()
		.sort((a, b) => a.line - b.line)
		.filter((bug) => {
			const index = free.findIndex((finding) => same(finding, bug));
			if (index >= 0) free.splice(index, 1);
			return index < 0;
		});
	const falseAlarms = findings.filter((finding) => !expected.some((bug) => same(finding, bug))).length;
	const verdict = /^\W*VERDICT:\W*(PASS|CHANGES)\b/im.exec(answer)?.[1]?.toUpperCase();
	const reason = missed.length
		? `missed ${missed.map((bug) => `${bug.path}:${bug.line}`).join(', ')}`
		: falseAlarms
			? `${falseAlarms} false alarm${falseAlarms === 1 ? '' : 's'}`
			: !verdict
				? 'no verdict'
				: verdict === 'CHANGES' && !findings.length
					? 'asked for changes without a finding'
					: undefined;
	return { passed: !reason, ...(reason ? { reason } : {}), falseAlarms };
}

const reviewPrompt = (task: ExamTask) =>
	[
		task.prompt,
		'Review this change. Report real problems only: bugs, security issues, broken project rules. The folder has the files as they are after the change; read them when the change alone does not show enough. Change nothing and run nothing.',
		'Write one line for each problem, with the line number in the new file, for example:\nFINDING: src/cart.js:40 | The total ignores the discount.',
		'End with one line: "VERDICT: PASS" when nothing needs a change, otherwise "VERDICT: CHANGES".',
		`The change:\n\n${task.diff}`,
	].join('\n\n');

/** One run of one task. */
export async function runTask(task: ExamTask, provider: Provider): Promise<ExamRun> {
	const root = await mkdtemp(join(tmpdir(), 'waw-exam-'));
	const started = Date.now();
	const ended = (run: Omit<ExamRun, 'seconds'>): ExamRun => ({ ...run, seconds: Math.round((Date.now() - started) / 100) / 10 });
	try {
		const work = join(root, 'work');
		await cp(join(task.folder, 'files'), work, { recursive: true });
		const agent = buildAgent({ provider, home: join(root, 'home'), cwd: work });
		const timeout = AbortSignal.timeout(task.timeoutSec * 1000);
		const turn = await agent.run(task.kind === 'review' ? reviewPrompt(task) : task.prompt, { signal: timeout, approve: async (request) => examApproval(task.kind, request) });
		if (timeout.aborted) return ended({ passed: false, reason: `not ready after ${task.timeoutSec} s`, falseAlarms: 0 });
		if (turn.stopReason === 'error') {
			const error = turn.events.find((event) => event.type === 'error');
			return ended({ passed: false, reason: `error: ${error && 'message' in error ? error.message : 'the turn failed'}`, falseAlarms: 0 });
		}
		if (task.kind === 'review') {
			const answer = turn.events.map((event) => (event.type === 'text' ? event.delta : '')).join('');
			return ended(gradeReview(answer, task.expected!));
		}
		for (const path of task.checkFiles!) {
			await rm(join(work, path), { recursive: true, force: true });
			await cp(join(task.folder, 'files', path), join(work, path), { recursive: true });
		}
		const [shell] = workspaceTools(config.workspace).filter((tool) => tool.name === 'shell.run');
		const check = await runsCommands(shell!, { maxOutput: 2000, commandTimeoutSec: CHECK_SEC }).run({ command: task.check }, { sessionId: 'exam', callId: 'check', signal: new AbortController().signal, cwd: work });
		const failed = typeof check !== 'string' && check.isError;
		return ended({ passed: !failed, ...(failed ? { reason: `the check failed: ${check.output.split('\n')[0]}` } : {}), falseAlarms: 0 });
	} finally {
		// Windows keeps the folder of a program that has just ended for a moment.
		await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => undefined);
	}
}

export interface ExamOptions {
	tasks: ExamTask[];
	provider: Provider;
	runs: number;
	/** wawCode's data folder: results go to its exams/. */
	home: string;
	model: string;
	weights: string;
	notes: string;
	log?: (line: string) => void;
}

/** Runs all tasks, one at a time, and saves the result. */
export async function runExam({ tasks, provider, runs, home, model, weights, notes, log = () => undefined }: ExamOptions): Promise<{ result: ExamResult; file: string; previous?: ExamResult }> {
	const results: ExamResult['results'] = [];
	for (const task of tasks) {
		const done: ExamRun[] = [];
		for (let run = 1; run <= runs; run++) {
			const one = await runTask(task, provider);
			done.push(one);
			log(`${task.id} ${run}/${runs}: ${one.passed ? 'passed' : `failed, ${one.reason}`} (${one.seconds} s)`);
		}
		results.push({ id: task.id, kind: task.kind, runs: done });
	}
	const all = results.flatMap((task) => task.runs);
	const sum = (value: (run: ExamRun) => number) => all.reduce((total, run) => total + value(run), 0);
	const result: ExamResult = {
		date: new Date().toISOString(),
		version: config.version,
		model,
		weights,
		notes,
		tasks: await hashTasks(tasks),
		runs,
		total: { passed: sum((run) => Number(run.passed)), runs: all.length, falseAlarms: sum((run) => run.falseAlarms), seconds: Math.round(sum((run) => run.seconds)) },
		results,
	};
	const folder = join(home, 'exams');
	const previous = await lastResult(folder, result);
	await mkdir(folder, { recursive: true });
	const file = join(folder, `${result.date.slice(0, 19).replaceAll(':', '-')}-${model.replace(/[^\w.-]+/g, '-')}.json`);
	await writeFile(file, `${JSON.stringify(result, null, '\t')}\n`);
	return { result, file, ...(previous ? { previous } : {}) };
}

/** The latest earlier result of the same model on the same tasks. */
async function lastResult(folder: string, { model, tasks }: ExamResult): Promise<ExamResult | undefined> {
	const names = (await readdir(folder).catch(() => [])).filter((name) => name.endsWith('.json')).sort().reverse();
	for (const name of names) {
		const result = await readFile(join(folder, name), 'utf8').then((text) => JSON.parse(text) as ExamResult).catch(() => undefined);
		if (result?.model === model && result.tasks === tasks && Array.isArray(result.results)) return result;
	}
	return undefined;
}

/** The result as a table for the terminal, with the difference from an earlier one. */
export function examTable(result: ExamResult, previous?: ExamResult): string {
	const rate = (runs: ExamRun[]) => runs.filter((run) => run.passed).length / runs.length;
	const signed = (value: number, unit = '') => (value ? `${value > 0 ? '+' : ''}${value}${unit}` : '=');
	const change = (now: number, before: number | undefined) => (before === undefined ? '' : signed(Math.round((now - before) * 100), '%'));
	const alarms = (runs: ExamRun[]) => runs.reduce((total, run) => total + run.falseAlarms, 0);
	const time = (runs: ExamRun[]) => `${Math.round(runs.reduce((total, run) => total + run.seconds, 0) / runs.length)} s`;
	const every = result.results.flatMap((task) => task.runs);
	const everyBefore = previous?.results.flatMap((task) => task.runs);
	const rows = [
		['Task', 'Kind', 'Passed', 'False alarms', 'Time a run', ...(previous ? ['Before'] : [])],
		...result.results.map(({ id, kind, runs }) => {
			const before = previous?.results.find((task) => task.id === id)?.runs;
			return [id, kind, `${runs.filter((run) => run.passed).length}/${runs.length}`, kind === 'review' ? String(alarms(runs)) : '', time(runs), ...(previous ? [change(rate(runs), before && rate(before))] : [])];
		}),
		['Total', '', `${result.total.passed}/${result.total.runs}`, String(result.total.falseAlarms), time(every), ...(previous ? [change(rate(every), rate(everyBefore!))] : [])],
	];
	const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
	const lines = rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column]!)).join('  ').trimEnd());
	lines.splice(1, 0, '-'.repeat(widths.reduce((total, width) => total + width + 2, -2)));
	lines.splice(-1, 0, '');
	if (previous) {
		const differs = (['version', 'weights', 'notes'] as const).filter((name) => previous[name] !== result[name]);
		lines.push('', `Compared with ${previous.date.slice(0, 16).replace('T', ' ')} UTC: ${change(rate(every), rate(everyBefore!))} passed, ${signed(Math.round((result.total.falseAlarms / result.runs - previous.total.falseAlarms / previous.runs) * 10) / 10)} false alarms a round. ${differs.length ? `Other now: ${differs.join(', ')}.` : 'Same version, weights and notes.'}`);
	}
	return lines.join('\n');
}
