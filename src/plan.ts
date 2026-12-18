/**
 * plan.set and plan.done: a small to-do list per session, so a large task is done as a series of small steps,
 * one at a time. A small model that sees "step 3 of 5, do only this" drifts far less than one holding a whole
 * task in its head. The list lives in memory and the model can read it back from every tool answer.
 */
import { defineTool, type Tool } from '@wawjs/ai-core';

interface Plan {
	steps: { text: string; done: boolean }[];
}

const MAX_STEPS = 12;
const plans = new Map<string, Plan>();

function show(plan: Plan): string {
	const lines = plan.steps.map((step, i) => `${step.done ? '[x]' : '[ ]'} ${i + 1}. ${step.text}`);
	const current = plan.steps.findIndex((step) => !step.done);
	return current < 0
		? `${lines.join('\n')}\nAll steps are done. Report the result.`
		: `${lines.join('\n')}\nNow do only step ${current + 1}, check it, then call plan.done.`;
}

export function planTools(): Tool[] {
	return [
		defineTool<{ steps: string[] }>({
			name: 'plan.set',
			description:
				'Writes the plan of a large task as 3 to 7 small steps (one change plus its check each). Call it first when a task needs more than about three edits or touches several files. It replaces any earlier plan of this session.',
			input: {
				type: 'object',
				properties: { steps: { type: 'array', items: { type: 'string' }, description: 'The steps, in order, each short and concrete.' } },
				required: ['steps'],
				additionalProperties: false,
			},
			access: ['read'],
			run: ({ steps }, { sessionId }) => {
				const clean = steps.map((s) => String(s).trim()).filter(Boolean).slice(0, MAX_STEPS);
				if (!clean.length) return { output: 'Give at least one step.', isError: true };
				const plan: Plan = { steps: clean.map((text) => ({ text, done: false })) };
				plans.set(sessionId, plan);
				return show(plan);
			},
		}),
		defineTool<{ note?: string }>({
			name: 'plan.done',
			description: 'Marks the current step of the plan as finished and shows the next one. Call it after each step, once its check passed, and never start the next step before.',
			input: { type: 'object', properties: { note: { type: 'string', description: 'One line: what was done.' } }, additionalProperties: false },
			access: ['read'],
			run: (_input, { sessionId }) => {
				const plan = plans.get(sessionId);
				if (!plan) return { output: 'There is no plan yet. Call plan.set first.', isError: true };
				const current = plan.steps.find((step) => !step.done);
				if (current) current.done = true;
				return show(plan);
			},
		}),
	];
}

/** For tests: forget the plans. */
export const clearPlans = () => plans.clear();
