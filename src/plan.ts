/**
 * plan.set, plan.done and plan.show: a small to-do list per session, so a large task is done as a series of small
 * steps, one at a time. A small model that sees "step 3 of 5, do only this" drifts far less than one holding a
 * whole task in its head.
 *
 * A step may name its check, a command. Such a step is done only when that command really ran in this step, after
 * the last file change, in the folder it is about, and ended with exit code 0: the store watches the tool results
 * itself and does not take the model's word. A later command that may have changed files counts as a change too.
 * A step whose files were changed closes by itself when its check passes, as a small model often forgets plan.done.
 * A step that cannot be checked is closed as "not verified" with a reason and stays visible as such.
 * The list is saved in the data folder, so a task goes on after a restart without repeating finished steps.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineTool, type Tool } from '@wawjs/ai-core';
import { isInside } from './attachments.js';

export interface PlanStep {
	text: string;
	files?: string[];
	/** The command that must exit with 0 before the step counts as done. */
	check?: string;
	state: 'open' | 'done' | 'unverified';
	/** What proved the step, or why it could not be checked. */
	note?: string;
}

interface Run {
	/** The full path of the folder it ran in. */
	folder: string;
	at: number;
	ok: boolean;
	summary: string;
}

/** What the tools of one session did, in order. Kept in memory: after a restart a check simply runs again. */
interface Watch {
	clock: number;
	stepStart: number;
	lastChange: number;
	/** The command that may have made the last change, when no file tool did. */
	changedBy?: string;
	/** The session's workspace folder. */
	cwd: string;
	/** Files changed in the current step, by full path. */
	changed: Set<string>;
	/** A passed check just closed a step by itself, so the plan.done that may follow is about that step. */
	closedItself: boolean;
	/** By command, the last run in each folder, the latest one at the end. */
	runs: Map<string, Run[]>;
}

const MAX_STEPS = 12;
const CHANGES = new Set(['files.write', 'files.edit', 'files.delete']);
/** Commands that only show something. Every other one may change files, and nobody can tell from outside whether it did. */
const READS = /^(?:git (?:status|diff|log|show|rev-parse|ls-files|blame)|ls|dir|cat|type|head|tail|wc|grep|findstr|pwd|cd|echo|where|which|(?:node|npm|git) (?:-v|--version)|npm (?:ls|list|view))(?= |$)/;
const mayChange = (command: string) => !READS.test(command) || /[;&|<>`$\n]|--output/.test(command);

const normalPath = (path: unknown) => String(path ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
/** A step names `cart.js`, the edit in an attached folder has its full path: the same file, whole names compared. */
const sameFile = (a: string, b: string) => a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
/** A command without what may be written differently (spaces, a trailing `2>&1`), and the folder its leading `cd folder &&` names. */
function parse(command: string): { command: string; folder?: string } {
	const [, a, b, c, rest] = /^\s*cd\s+(?:\/d\s+)?(?:"([^"]*)"|'([^']*)'|([^\s&"']+))\s*&&([\s\S]*)$/i.exec(command) ?? [];
	const folder = a ?? b ?? c;
	return { command: (rest ?? command).trim().replace(/\s*2>&1$/, '').replace(/\s+/g, ' '), ...(folder ? { folder } : {}) };
}

/** The full path of what a model named, in a session that works in `cwd`. */
export type Locate = (sessionId: string, path: string, cwd: string) => string;

export class PlanStore {
	readonly #plans = new Map<string, PlanStep[]>();
	readonly #watches = new Map<string, Watch>();

	/**
	 * @param dir Where plans are saved, one JSON file per session. Without it they live in memory.
	 * @param locate Finds short names of attached files; by default a path is relative to the workspace.
	 */
	constructor(
		readonly dir?: string,
		readonly locate: Locate = (_sessionId, path, cwd) => resolve(cwd, path),
	) {}

	#file(sessionId: string): string | undefined {
		return this.dir && /^[\w-]+$/.test(sessionId) ? join(this.dir, `${sessionId}.json`) : undefined;
	}

	watch(sessionId: string): Watch {
		let watch = this.#watches.get(sessionId);
		if (!watch) this.#watches.set(sessionId, (watch = { cwd: process.cwd(), clock: 0, stepStart: 0, lastChange: 0, changed: new Set(), closedItself: false, runs: new Map() }));
		return watch;
	}

	/** The input of a call with full paths. Asked before the call runs: a deleted file cannot be found by its short name. */
	located(sessionId: string, input: Record<string, unknown>): Record<string, unknown> {
		const { cwd } = this.watch(sessionId);
		const full = (path: unknown) => (typeof path === 'string' && path ? this.locate(sessionId, normalPath(path), cwd) : undefined);
		return { ...input, path: full(input.path), cwd: full(input.cwd) };
	}

	/** Every tool result of a session comes through here, before the next tool runs. */
	observe(sessionId: string, tool: string, input: Record<string, unknown>, output: string, isError: boolean): void {
		const watch = this.watch(sessionId);
		if (tool === 'shell.run' && /^(Exit code |Stopped after |Cancelled|Could not run)/.test(output)) {
			const [head = '', ...body] = output.split('\n');
			const last = body.map((line) => line.trim()).filter(Boolean).at(-1);
			const { command, folder } = parse(String(input.command ?? ''));
			const from = String(this.located(sessionId, input).cwd ?? watch.cwd);
			// The check itself does not count as a change, wherever it ran: it is what the step is measured with.
			const check = this.get(sessionId)?.find((step) => step.state === 'open')?.check;
			if (!output.startsWith('Could not run') && mayChange(command) && command !== parse(check ?? '').command) {
				watch.lastChange = ++watch.clock;
				watch.changedBy = command;
			}
			const run = { folder: folder ? resolve(from, folder) : from, at: ++watch.clock, ok: !isError, summary: `${head}${last ? ` ${last.slice(0, 160)}` : ''}` };
			watch.runs.set(command, [...(watch.runs.get(command) ?? []).filter((other) => relative(other.folder, run.folder)), run]);
			this.#closeIfProven(sessionId, watch);
		} else if (!isError && (CHANGES.has(tool) || (tool === 'git.branch' && input.name))) {
			watch.lastChange = ++watch.clock;
			delete watch.changedBy;
			if (CHANGES.has(tool)) watch.changed.add(normalPath(this.located(sessionId, input).path));
		}
	}

	get(sessionId: string): PlanStep[] | undefined {
		const known = this.#plans.get(sessionId);
		const file = this.#file(sessionId);
		if (known || !file) return known;
		try {
			const saved = JSON.parse(readFileSync(file, 'utf8')) as { steps?: PlanStep[] };
			if (!Array.isArray(saved.steps)) return undefined;
			this.#plans.set(sessionId, saved.steps);
			return saved.steps;
		} catch {
			// No plan yet, or a file that cannot be read: the model writes a new one.
			return undefined;
		}
	}

	save(sessionId: string, steps: PlanStep[]): void {
		this.#plans.set(sessionId, steps);
		const watch = this.watch(sessionId);
		watch.stepStart = watch.clock;
		watch.changed.clear();
		watch.closedItself = false;
		const file = this.#file(sessionId);
		if (!file || !this.dir) return;
		mkdirSync(this.dir, { recursive: true });
		// Written aside and renamed, so a stop in the middle never leaves half a plan.
		writeFileSync(`${file}.tmp`, JSON.stringify({ steps }, null, '\t'));
		renameSync(`${file}.tmp`, file);
	}

	/**
	 * Closes the current step as soon as its check passed, because a small model often forgets plan.done. Only when
	 * something was changed in this step, and every file the step names: a check that passes early proves nothing.
	 */
	#closeIfProven(sessionId: string, watch: Watch): void {
		const steps = this.get(sessionId);
		const at = steps?.findIndex((step) => step.state === 'open') ?? -1;
		const step = steps?.[at];
		if (!steps || !step?.check || !watch.changed.size || step.files?.some((file) => ![...watch.changed].some((changed) => sameFile(changed, normalPath(file))))) return;
		const proof = this.verify(sessionId, step);
		if (!proof.ok) return;
		this.save(sessionId, steps.map((s, i) => (i === at ? { ...s, state: 'done', note: proof.text } : s)));
		watch.closedItself = true;
	}

	/** True once, right after a step closed by itself and before anything else was changed or run. */
	takeClosedItself(sessionId: string): boolean {
		const watch = this.watch(sessionId);
		const closed = watch.closedItself && watch.clock === watch.stepStart;
		watch.closedItself = false;
		return closed;
	}

	delete(sessionId: string): void {
		this.#plans.delete(sessionId);
		this.#watches.delete(sessionId);
		const file = this.#file(sessionId);
		if (file) rmSync(file, { force: true });
	}

	/**
	 * Where the check of a step counts: the folder it names with `cd folder &&`. A check that names none counts in a
	 * folder that holds every file of the step (or every file changed in it), so the tests of another project do not.
	 */
	#proves(sessionId: string, step: PlanStep, folder: string): boolean {
		const { cwd, changed } = this.watch(sessionId);
		const named = parse(step.check ?? '').folder;
		if (named) return relative(this.locate(sessionId, named, cwd), folder) === '';
		const files = step.files?.flatMap((file) => {
			const known = [...changed].filter((path) => sameFile(path, normalPath(file)));
			return known.length ? known : [this.locate(sessionId, normalPath(file), cwd)];
		}) ?? [...changed];
		return files.length ? files.every((file) => isInside(folder, resolve(file))) : relative(cwd, folder) === '';
	}

	/** Why the check of a step does not count yet, or its result when it does. */
	verify(sessionId: string, step: PlanStep): { ok: boolean; text: string } {
		const watch = this.watch(sessionId);
		const { check = '' } = step;
		const { command, folder } = parse(check);
		const runs = (watch.runs.get(command) ?? []).filter((run) => run.at > watch.stepStart);
		const run = runs.filter((one) => this.#proves(sessionId, step, one.folder)).at(-1);
		const elsewhere = runs.at(-1);
		if (elsewhere && (!run || (run.at < watch.lastChange && run.at < elsewhere.at))) {
			const right = folder ? `${this.locate(sessionId, folder, watch.cwd)}. Run it there.` : 'the folder of this step. Run it in the folder that holds the files of the step.';
			return { ok: false, text: `its check \`${check}\` ran in ${elsewhere.folder}, not in ${right}` };
		}
		if (!run) return { ok: false, text: `its check \`${check}\` did not run in this step. Run it with shell.run first.` };
		if (!run.ok) return { ok: false, text: `its check \`${check}\` failed: ${run.summary} Fix the cause and run it again.` };
		if (run.at < watch.lastChange) return { ok: false, text: `${watch.changedBy ? `\`${watch.changedBy.slice(0, 160)}\` ran after \`${check}\` and may have changed files` : `files changed after \`${check}\` ran`}. Run the check again.` };
		return { ok: true, text: `\`${check}\`: ${run.summary}` };
	}
}

const MARK = { open: '[ ]', done: '[x]', unverified: '[!]' };

function show(steps: PlanStep[]): string {
	const lines = steps.map((step, i) => {
		const note = step.state === 'unverified' ? ` (NOT VERIFIED: ${step.note})` : '';
		return `${MARK[step.state]} ${i + 1}. ${step.text}${note}`;
	});
	const current = steps.findIndex((step) => step.state === 'open');
	if (current < 0) {
		const open = steps.some((step) => step.state === 'unverified');
		return `${lines.join('\n')}\nNo steps are left. Report the result${open ? ' and name the steps marked [!] as not verified' : ''}.`;
	}
	const { files, check } = steps[current]!;
	return `${lines.join('\n')}\nNow do only step ${current + 1}${files?.length ? ` (files: ${files.join(', ')})` : ''}, ${check ? `run its check \`${check}\` with shell.run` : 'check it'}, then call plan.done.`;
}

const NO_PLAN = { output: 'There is no plan yet. Call plan.set first.', isError: true };

type StepInput = string | { text: string; files?: string[]; check?: string };

export function planTools(store: PlanStore = new PlanStore()): Tool[] {
	return [
		defineTool<{ steps: StepInput[] }>({
			name: 'plan.set',
			description:
				'Writes the plan of a large task as 3 to 7 small steps. Give each step its files and its check, a command that exits with 0 when the step is right. Call it first when a task needs more than about three edits or touches several files. It replaces any earlier plan of this session.',
			input: {
				type: 'object',
				properties: {
					steps: {
						type: 'array',
						description: 'The steps, in order.',
						items: {
							type: ['object', 'string'],
							properties: {
								text: { type: 'string', minLength: 1, description: 'The change, short and concrete.' },
								files: { type: 'array', items: { type: 'string' }, description: 'The files it changes.' },
								check: { type: 'string', description: 'The command that proves it, for example npm test, or cd shop && npm test for a project in a subfolder. Leave it out when no command can.' },
							},
							required: ['text'],
							additionalProperties: false,
						},
					},
				},
				required: ['steps'],
				additionalProperties: false,
			},
			access: ['read'],
			run: ({ steps }, { sessionId }) => {
				const clean = steps
					.map((step) => (typeof step === 'string' ? { text: step } : step))
					.map(({ text, files, check }): PlanStep => ({ text: text.trim(), ...(files?.length ? { files } : {}), ...(check?.trim() ? { check: check.trim() } : {}), state: 'open' }))
					.filter((step) => step.text);
				if (!clean.length) return { output: 'Give at least one step.', isError: true };
				if (clean.length > MAX_STEPS) return { output: `A plan has at most ${MAX_STEPS} steps, this one has ${clean.length}. Join small ones.`, isError: true };
				store.save(sessionId, clean);
				return show(clean);
			},
		}),
		defineTool<{ note?: string; unverified?: string }>({
			name: 'plan.done',
			description:
				'Closes the current step and shows the next one. A step with a check closes only after that command ran with exit code 0 since the last change. Only when the check cannot run or cannot be fixed, give the reason in unverified: the step is then marked as not verified.',
			input: {
				type: 'object',
				properties: { note: { type: 'string', description: 'One line: what was done.' }, unverified: { type: 'string', description: 'Why the step could not be checked.' } },
				additionalProperties: false,
			},
			access: ['read'],
			run: ({ note, unverified }, { sessionId }) => {
				const steps = store.get(sessionId);
				if (!steps) return NO_PLAN;
				if (store.takeClosedItself(sessionId) && !unverified) return show(steps);
				const at = steps.findIndex((step) => step.state === 'open');
				const current = steps[at];
				if (!current) return show(steps);
				const proof = current.check ? store.verify(sessionId, current) : undefined;
				let closed: PlanStep;
				if (proof?.ok) closed = { ...current, state: 'done', note: proof.text };
				else if (unverified?.trim()) closed = { ...current, state: 'unverified', note: unverified.trim().replace(/\s+/g, ' ').slice(0, 200) };
				else if (proof) return { output: `Step ${at + 1} is not done: ${proof.text}`, isError: true };
				else closed = { ...current, state: 'done', ...(note?.trim() ? { note: note.trim() } : {}) };
				const next = steps.map((step, i) => (i === at ? closed : step));
				store.save(sessionId, next);
				return show(next);
			},
		}),
		defineTool({
			name: 'plan.show',
			description: 'Shows the plan of this session and its current step. Use it to continue a task that was interrupted.',
			input: { type: 'object', properties: {}, additionalProperties: false },
			access: ['read'],
			run: (_input, { sessionId }) => {
				const steps = store.get(sessionId);
				return steps ? show(steps) : NO_PLAN;
			},
		}),
	];
}
