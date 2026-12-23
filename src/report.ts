/**
 * The work report: after a turn that changed files or ran commands, wawCode itself (not the model) adds what
 * really happened, taken from the tool results: files, commands with their exit codes, commits, refused actions.
 * A model can forget or misread a failed test; this block cannot, so a failure is always visible in the answer.
 */
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { Agent, Provider } from '@wawjs/ai-core';
import type { PlanStep, PlanStore } from './plan.js';

type TurnEvent = Awaited<ReturnType<Agent['run']>>['events'][number];

/** The first line of the block. */
export const REPORT_TITLE = '**Work report** (from the tool results)';

const MAX_LINES = 12;
const FILE_VERBS: Record<string, string> = { 'files.write': 'written', 'files.edit': 'edited', 'files.delete': 'deleted' };
/** Tools besides files and shell.run whose outcome belongs in the report. */
const ACTIONS = new Set(['git.commit', 'git.push', 'git.branch', 'github.clone']);

/** Words of an answer that says something was run or changed, in English and Ukrainian. */
const CLAIM =
	/\bI(?:'ve| have)? (?:just )?(?:ran|run|executed|edited|changed|fixed|created|deleted|committed|pushed)\b|(?<!\p{L})(?:запустив|запустила|виконав|виконала|змінив|змінила|виправив|виправила|створив|створила|видалив|видалила|закомітив|закомітила|запушив|запушила)(?!\p{L})/iu;

const oneLine = (value: unknown, max = 160) => {
	const text = String(value ?? '').replace(/\s+/g, ' ').trim();
	return text.length > max ? `${text.slice(0, max)}...` : text;
};
const code = (value: unknown) => `\`${oneLine(value).replace(/`/g, "'")}\``;
const list = (lines: string[]) => (lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `- ... ${lines.length - MAX_LINES} more`] : lines);

interface Outcome {
	/** The call's place in the turn. */
	at: number;
	ok: boolean;
	line: string;
}

/** The report of one turn, or '' when nothing was changed, run or refused (and the answer does not claim it was). */
export function workReport(events: readonly TurnEvent[], steps: readonly PlanStep[] = []): string {
	const inputs = new Map<string, Record<string, unknown>>();
	// One entry per file, command or action: only its last outcome counts, so a test fixed and run again is a pass.
	const files = new Map<string, Outcome>();
	const failedFiles = new Map<string, Outcome>();
	const commands = new Map<string, Outcome>();
	const actions = new Map<string, Outcome>();
	const refused = new Map<string, Outcome>();
	let lastChange = -1;
	let planned = false;

	events.forEach((event, at) => {
		if (event.type === 'tool_call') inputs.set(event.callId, event.input as Record<string, unknown>);
		if (event.type !== 'tool_result') return;
		const input = inputs.get(event.callId) ?? {};
		const { tool, output } = event;
		const ok = !event.isError;
		if (tool.startsWith('plan.') && ok) planned = true;
		const verb = FILE_VERBS[tool];
		if (tool !== 'shell.run' && !verb && !ACTIONS.has(tool)) return;

		// The call never started; the model gets the reason and calls again.
		if (!ok && output.startsWith('The input is not valid')) return;

		const what = tool === 'shell.run' ? input.command : (input.path ?? input.message ?? input.name ?? input.repo ?? '');
		const key = `${tool} ${JSON.stringify(input)}`;
		if (!ok && output.startsWith('The user denied ')) {
			refused.set(key, { at, ok, line: `- ${tool}${what ? ` ${code(what)}` : ''}` });
			return;
		}
		// The same call approved later is no longer refused.
		refused.delete(key);

		if (verb) {
			const path = String(input.path ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
			if (ok) {
				files.set(path, { at, ok, line: `- ${code(path)} ${verb}` });
				failedFiles.delete(path);
				lastChange = at;
			} else failedFiles.set(path, { at, ok, line: `- ${tool} ${code(path)}: ${oneLine(output)}` });
			return;
		}
		if (tool === 'shell.run') {
			const [head = '', ...body] = output.split('\n');
			// Anything else means the command never started.
			if (!/^(Exit code |Stopped after |Cancelled|Could not run)/.test(head)) return;
			const last = body.map((l) => l.trim()).filter(Boolean).at(-1);
			const folder = input.cwd && input.cwd !== '.' ? ` in ${code(input.cwd)}` : '';
			const result = head.replace(/\.$/, '').replace(/^E/, 'e').replace(/^S/, 's');
			commands.set(`${String(input.cwd ?? '.')} ${String(input.command)}`, {
				at,
				ok,
				line: `${code(input.command)}${folder}: ${result}${ok || !last ? '' : `, last line: ${code(last)}`}`,
			});
			return;
		}
		if (tool === 'git.branch' && !input.name) return;
		actions.set(tool === 'git.commit' && ok ? `${tool} ${at}` : tool, { at, ok, line: `- ${tool}: ${ok ? '' : 'FAILED, '}${oneLine(output)}` });
	});

	const failed = [...commands.values()].filter((c) => !c.ok).map((c) => `- ${c.line}`);
	const passed = [...commands.values()].filter((c) => c.ok).map((c) => `- ${c.line}${c.at < lastChange ? ' (files changed after this run)' : ''}`);
	// Steps still open, or closed without a check, must not look finished.
	const worked = planned || files.size > 0 || commands.size > 0 || actions.size > 0;
	const plan = steps.flatMap((step, i) => {
		if (!worked || step.state === 'done' || (step.state === 'unverified' && !planned)) return [];
		return [`- ${step.state === 'open' ? 'not done' : 'not verified'}: ${i + 1}. ${oneLine(step.text)}${step.state === 'unverified' ? ` (${step.note})` : ''}`];
	});
	const sections: [string, string[]][] = [
		['FAILED commands', failed],
		['Changes that did not work', [...failedFiles.values()].map((f) => f.line)],
		['Refused by the user, not done', [...refused.values()].map((r) => r.line)],
		['Plan steps not finished or not verified', plan],
		['Files', [...files.values()].map((f) => f.line)],
		['Commands', passed],
		['Git', [...actions.values()].map((a) => a.line)],
	];
	const used = sections.filter(([, lines]) => lines.length);
	if (!used.length) {
		// A small model sometimes writes "I ran the tests" without calling anything. Then say what is true.
		const said = events.map((e) => (e.type === 'text' ? e.delta : '')).join('');
		const called = events.some((e) => e.type === 'tool_call');
		return !called && CLAIM.test(said) ? `${REPORT_TITLE}\n\nNothing was run or changed in this turn: no tool was called.` : '';
	}
	if (files.size && !commands.size) used.push(['Checks', ['- none: no command was run after the changes']]);
	return [REPORT_TITLE, ...used.map(([title, lines]) => `${title}:\n${list(lines).join('\n')}`)].join('\n\n');
}

/**
 * Makes every turn of the agent (terminal, one task and HTTP API) end with its work report: as a text event for
 * whoever listens, and in the saved session, so it is still there when the session is opened again. The plan store
 * sees every tool result on the way, so plan.done can tell whether a check really passed.
 */
export function withWorkReport(agent: Agent, plans?: PlanStore): Agent {
	const send = agent.send.bind(agent);
	agent.send = async function* (sessionOrId, text, options) {
		const turn = send(sessionOrId, text, options);
		const events: TurnEvent[] = [];
		const inputs = new Map<string, Record<string, unknown>>();
		if (plans) {
			const session = typeof sessionOrId === 'string' ? await agent.sessions.get(sessionOrId) : sessionOrId;
			if (session) plans.watch(session.id).cwd = resolve(await agent.workingFolder(session).catch(() => agent.cwd));
		}
		try {
			for (;;) {
				const next = await turn.next();
				if (next.done) return next.value;
				const event = next.value;
				events.push(event);
				if (event.type === 'tool_call' && plans) inputs.set(event.callId, plans.located(event.sessionId, event.input as Record<string, unknown>));
				if (event.type === 'tool_result') plans?.observe(event.sessionId, event.tool, inputs.get(event.callId) ?? {}, event.output, event.isError);
				const report = event.type === 'done' ? workReport(events, plans?.get(event.sessionId)) : '';
				if (event.type !== 'done' || !report) {
					yield event;
					continue;
				}
				const end = await turn.next();
				if (!end.done) throw new Error('The turn went on after its done event.');
				const session = end.value;
				let { seq } = event;
				let message = session.messages.at(-1);
				if (message?.role !== 'assistant') {
					message = { id: `m_${randomUUID().replace(/-/g, '').slice(0, 12)}`, role: 'assistant', content: [], createdAt: new Date().toISOString() };
					session.messages.push(message);
					yield { schemaVersion: event.schemaVersion, sessionId: event.sessionId, seq: seq++, type: 'message_start', messageId: message.id };
				}
				const delta = message.content.length ? `\n\n${report}` : report;
				message.content.push({ type: 'text', text: delta });
				session.updatedAt = new Date().toISOString();
				await agent.sessions.save(session);
				yield { schemaVersion: event.schemaVersion, sessionId: event.sessionId, seq: seq++, type: 'text', delta };
				yield { ...event, seq };
				return session;
			}
		} finally {
			// Whoever listens may stop early: close the turn, so the session is not left busy.
			await turn.return(undefined as never);
		}
	};
	return agent;
}

/**
 * The provider without the reports: they are for the person, and a model that finds them in its own earlier answers
 * starts to write such blocks itself. It still has every tool result they were made from.
 */
export function withoutReports(provider: Provider): Provider {
	const chat: Provider['chat'] = (request) =>
		provider.chat({
			...request,
			messages: request.messages.flatMap((message) => {
				if (message.role !== 'assistant') return [message];
				const content = message.content.filter((part) => part.type !== 'text' || !part.text.trimStart().startsWith(REPORT_TITLE));
				if (content.length === message.content.length) return [message];
				return content.length ? [{ ...message, content }] : [];
			}),
		});
	// Everything else (name, model, setup, models) stays the provider's own, live.
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
