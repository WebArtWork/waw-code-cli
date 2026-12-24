/**
 * image.look: answers a question about a picture. The agent API and its providers carry text only, so the picture
 * goes to a model that sees in a call of its own: the session's model when it can, else another downloaded one.
 */
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { DEFAULT_MODEL } from '@wawjs/ai-anthropic';
import { defineTool, type Tool } from '@wawjs/ai-core';
import { listModels, resolveHost } from '@wawjs/ai-ollama';
import { confine } from '@wawjs/ai-workspace';
import { localContext } from './config.js';
import { explainKey } from './key.js';

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp' };
const MAX_IMAGE = 20 * 1024 * 1024;
/** A small model can repeat itself without end while it describes a picture, so its answer has a limit. */
const MAX_ANSWER = 350;
/**
 * How to answer, apart from the question: next to it a small model took "write what is written here" for these words
 * and not for the picture. Short, because a local model writes a few words a second.
 */
const RULES =
	'You read pictures for a developer. The user sends a picture and a question about it. "Here", "this" and "what is written" always mean the picture. Answer only from what the picture shows, in the language of the question, in at most 80 words, and quote its important visible text word for word. When the message asks about other things too, leave them out. No headings, no emoji.';
const DESCRIBE = 'What does this picture show, what is written on it, and does anything look wrong?';

export interface Look {
	image: string;
	mime: string;
	question: string;
	/** The session's model, when it is not the provider's default. */
	model?: string;
	signal: AbortSignal;
}

async function answer(url: string, init: RequestInit): Promise<any> {
	const response = await fetch(url, init);
	const body = (await response.json().catch(() => ({}))) as { error?: string | { message?: string } };
	if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : (body.error?.message ?? `the model answered ${response.status}`));
	return body;
}
const post = (body: unknown, signal: AbortSignal): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });

async function lookWithOllama({ image, question, model, signal }: Look): Promise<string> {
	const host = resolveHost(undefined);
	const sees = async (name: string) => ((await answer(`${host}/api/show`, post({ model: name }, signal)).catch(() => ({}))).capabilities ?? []).includes('vision');
	const candidates = [...new Set([...(model && model !== 'auto' ? [model] : []), ...(await listModels()).map((m) => m.name)])];
	for (const name of candidates) {
		if (!(await sees(name))) continue;
		// The same context size and keep-alive as the chat, so Ollama does not load the model a second time.
		const body = { model: name, stream: false, think: false, keep_alive: '30m', options: { num_ctx: localContext(), num_predict: MAX_ANSWER }, messages: [{ role: 'system', content: RULES }, { role: 'user', content: question, images: [image] }] };
		const reply = await answer(`${host}/api/chat`, post(body, signal));
		return `${reply.message?.content ?? ''}${reply.done_reason === 'length' ? '\n(The answer was cut off here. Ask about one part of the picture for more.)' : ''}`;
	}
	throw new Error('no downloaded model can see pictures. Download one that can, for example qwen3.5:4b');
}

/** Through the SDK of the chat's provider, so a picture needs no other sign-in: a key, a token or an `ant auth login` profile. */
async function lookWithClaude({ image, mime, question, model, signal }: Look): Promise<string> {
	const { default: Anthropic } = await import('@anthropic-ai/sdk');
	try {
		const source = { type: 'base64' as const, media_type: mime as 'image/png', data: image };
		const reply = await new Anthropic().messages.create({ model: model && model !== 'auto' ? model : DEFAULT_MODEL, max_tokens: 4096, system: RULES, messages: [{ role: 'user', content: [{ type: 'image', source }, { type: 'text', text: question }] }] }, { signal });
		return reply.content.map((part) => (part.type === 'text' ? part.text : '')).join('');
	} catch (error) {
		throw explainKey(error);
	}
}

export function imageTool(provider: string, about: (sessionId: string) => { model?: string; text?: string }, look = provider === 'ollama' ? lookWithOllama : lookWithClaude): Tool {
	return defineTool<{ path: string; question?: string }>({
		name: 'image.look',
		description: 'Looks at a picture (png, jpg, webp, gif, bmp) such as a screenshot or a photo and answers a question about it. Without a question it describes the picture and writes out its text.',
		input: {
			type: 'object',
			properties: { path: { type: 'string', minLength: 1, description: 'The picture.' }, question: { type: 'string', description: 'What to find out: pass the question of the user, it is much faster than a full description.' } },
			required: ['path'],
			additionalProperties: false,
		},
		access: ['read'],
		run: async ({ path, question }, ctx) => {
			const { absolute } = await confine(ctx.cwd, path);
			const mime = MIME[extname(absolute).toLowerCase()];
			if (!mime) return { output: `${path} is not a picture.`, isError: true };
			const file = await stat(absolute).catch(() => undefined);
			if (!file?.isFile()) return { output: `There is no picture ${path} in the workspace. Find the right path with files.glob.`, isError: true };
			if (!file.size) return { output: `${path} is empty.`, isError: true };
			if (file.size > MAX_IMAGE) return { output: `${path} is larger than 20 MB.`, isError: true };
			// Without a question of its own the picture is looked at for what the person wrote: a small model often forgets it.
			const { model, text: said } = about(ctx.sessionId);
			try {
				const text = await look({ image: (await readFile(absolute)).toString('base64'), mime, question: question?.trim() || said || DESCRIBE, ...(model ? { model } : {}), signal: ctx.signal });
				return text.trim() || { output: 'The model said nothing about the picture.', isError: true };
			} catch (error) {
				return { output: `The picture could not be looked at: ${(error instanceof Error ? error.message : String(error)).replace(/\.$/, '')}.`, isError: true };
			}
		},
	});
}
