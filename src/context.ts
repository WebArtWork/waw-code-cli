/**
 * Keeps a conversation inside the context of a local model. Ollama refuses a prompt that is longer, and as the long
 * answer of a tool stays in the session, every later message would be refused too. The saved session is not changed:
 * only what the model reads gets shorter, the oldest tool answers first, never the person's last message.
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

const size = (message: Message) => message.content.reduce((sum, part) => sum + 8 + countTokens(part.type === 'text' ? part.text : part.type === 'tool_result' ? part.output : JSON.stringify(part)), 0);
const cutTo = (text: string, characters: number, why: string) => (text.length > characters + 200 ? `${text.slice(0, characters)}\n... (${text.length - characters} more characters ${why})` : text);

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
	// The newest answer is what the model works with now, so it goes last and only by as much as needed.
	const newest = fitted.findLastIndex((message) => message.role === 'tool');
	for (let characters = 16_000; newest >= 0 && total() > room && characters >= 500; characters = Math.floor(characters * 0.75)) cut(newest, characters, 'do not fit; read a smaller part with offset and limit, or search for what you need');
	return fitted;
}

/** The provider that never sends more than `context` tokens. */
export function fitsContext(provider: Provider, context: number): Provider {
	const chat: Provider['chat'] = (request) => {
		// Instructions and tool definitions are plain English: about 3.7 characters a token, measured with qwen3.5.
		const fixed = Math.ceil((request.system.length + JSON.stringify(request.tools).length) / 3.5);
		return provider.chat({ ...request, messages: fitMessages(request.messages, Math.max(context - fixed - REPLY, 1000)) });
	};
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
