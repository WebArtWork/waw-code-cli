/**
 * Keeps a conversation inside the context of a local model. Ollama refuses a prompt that is longer, and as the long
 * answer of a tool stays in the session, every later message would be refused too. The saved session is not changed:
 * only what the model reads gets shorter, the oldest tool answers first, never the person's last message. In a long
 * turn the texts the model itself wrote into files take the most, so they are shortened after that.
 */
import type { Provider } from '@wawjs/ai-core';

type Request = Parameters<Provider['chat']>[0];
type Message = Request['messages'][number];

/** Tokens of a text, on the safe side: Cyrillic takes about one token for two characters, code and English for three. */
export function countTokens(text: string): number {
	const wide = text.replace(/[\x00-\x7f]/g, '').length;
	return Math.ceil(wide / 2 + (text.length - wide) / 3);
}

/** Room for the model's own answer. */
const REPLY = 1500;
/** What is kept of an old tool answer. */
const KEEP = 300;

/** What the role, the tool's name and the rest around each part take: little, but a long turn has a hundred of them. */
const AROUND = 20;
const size = (message: Message) => message.content.reduce((sum, part) => sum + AROUND + countTokens(part.type === 'text' ? part.text : part.type === 'tool_result' ? part.output : JSON.stringify(part)), 0);
const cutTo = (text: string, characters: number, why: string) => (text.length > characters + 200 ? `${text.slice(0, characters)}\n... (${text.length - characters} more characters ${why})` : text);

/** Stands for a long text in an old call. Not a cut text: a model would write the cut one into the next file. */
const leftOut = (characters: number) => `[${characters} characters left out here to save space]`;
/** Whether a model copied such a stand-in instead of writing the text. */
export const isLeftOut = (text: unknown) => typeof text === 'string' && /^\s*\[\d+ characters left out here to save space\]\s*$/.test(text);

function shorterInput(value: unknown): unknown {
	if (typeof value === 'string') return value.length > KEEP ? leftOut(value.length) : value;
	if (Array.isArray(value)) return value.map(shorterInput);
	return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shorterInput(inner)])) : value;
}

const line = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 80);
/** One line for each call of these messages: what was called on what, and the start of its answer. */
function summary(messages: readonly Message[]): string[] {
	const answers = new Map(messages.flatMap((message) => message.content.flatMap((part) => (part.type === 'tool_result' ? [[part.callId, part.output] as const] : []))));
	return messages.flatMap((message) =>
		message.content.flatMap((part) => {
			if (part.type !== 'tool_call') return [];
			const { path, command, message: text, name } = part.input as Record<string, unknown>;
			return [`- ${part.tool} ${line(String(path ?? command ?? text ?? name ?? ''))}: ${line(answers.get(part.callId) ?? '')}`];
		}),
	);
}

/** The messages that fit `room` tokens. */
export function fitMessages(messages: readonly Message[], room: number): Message[] {
	const fitted = [...messages];
	const total = () => fitted.reduce((sum, message) => sum + size(message), 0);
	const lastUser = fitted.findLastIndex((message) => message.role === 'user');
	const cut = (at: number, characters: number, why: string) => {
		const message = fitted[at]!;
		fitted[at] = { ...message, content: message.content.map((part) => (part.type === 'tool_result' ? { ...part, output: cutTo(part.output, characters, why) } : part)) } as Message;
	};
	const answers = fitted.flatMap((message, at) => (message.role === 'tool' ? [at] : []));
	const old = 'left out to save space; call the tool again if you need them';
	for (const at of answers.slice(0, -1)) {
		if (total() <= room) return fitted;
		cut(at, KEEP, old);
	}
	// Whole earlier turns go next; a turn starts with a message of the person.
	let from = 0;
	while (total() > room && from < lastUser) {
		const next = fitted.findIndex((message, at) => at > 0 && message.role === 'user');
		if (next < 1) break;
		fitted.splice(0, next);
		from += next;
	}
	// What the model wrote earlier in this turn is in the files now.
	const calls = fitted.flatMap((message, at) => (message.role === 'assistant' && message.content.some((part) => part.type === 'tool_call') ? [at] : []));
	const shorten = (at: number) => {
		const message = fitted[at]!;
		fitted[at] = { ...message, content: message.content.map((part) => (part.type === 'tool_call' ? { ...part, input: shorterInput(part.input) } : part)) } as Message;
	};
	for (const at of calls.slice(0, -1)) {
		if (total() <= room) return fitted;
		shorten(at);
	}
	// The newest answer is what the model works with now, so it goes late and only by as much as needed.
	const newest = fitted.findLastIndex((message) => message.role === 'tool');
	for (let characters = 16_000; newest >= 0 && total() > room && characters >= 500; characters = Math.floor(characters * 0.75)) cut(newest, characters, 'do not fit; read a smaller part with offset and limit, or search for what you need');
	if (total() > room && calls.length) shorten(calls.at(-1)!);
	// Even short, dozens of calls do not fit: the oldest become one line each, so the model does not repeat them.
	const start = fitted.findLastIndex((message) => message.role === 'user') + 1;
	const last = calls.at(-1) ?? 0;
	const all = [...fitted];
	for (const at of calls.filter((call) => call > start)) {
		if (total() <= room) return fitted;
		const done = summary(all.slice(start, at));
		const note = (from: number): Message => ({ ...all[start]!, content: [{ type: 'text', text: `Done earlier in this turn, only the start of each answer:\n${from ? `- ${from} more calls before these\n` : ''}${done.slice(from).join('\n')}` }] }) as Message;
		fitted.splice(0, fitted.length, ...all.slice(0, start), note(0), ...all.slice(at));
		for (let from = 1; at === last && total() > room && from <= done.length; from++) fitted[start] = note(from);
	}
	return fitted;
}

/** The provider that never sends more than `context` tokens. */
export function fitsContext(provider: Provider, context: number): Provider {
	const chat: Provider['chat'] = async function* (request) {
		// Instructions and tool definitions are plain English: about 3.7 characters a token, measured with qwen3.5.
		const fixed = Math.ceil((request.system.length + JSON.stringify(request.tools).length) / 3.5);
		const room = Math.max(context - fixed - REPLY, 1000);
		const messages = fitMessages(request.messages, room);
		try {
			yield* provider.chat({ ...request, messages });
		} catch (error) {
			// The count is an estimate on the safe side, so the model is asked anyway and only its refusal is explained.
			const needed = messages.reduce((sum, message) => sum + size(message), 0);
			if (needed <= room || !(error instanceof Error) || !/context|too long|exceed/i.test(error.message)) throw error;
			throw new Error(`The message is too long for this model: about ${needed} tokens, and ${room} fit. Send a shorter one, attach the text as a file, or raise WAW_CODE_CTX (now ${context}).`, { cause: error });
		}
	};
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
