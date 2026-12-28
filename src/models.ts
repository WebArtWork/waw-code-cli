import type { Provider } from '@wawjs/ai-core';
import { listModels, resolveHost } from '@wawjs/ai-ollama';

/** Web Art Work's own models, the best first: https://github.com/WebArtWork/waw-llm-qwen. Phi is not offered any more, but still used where it is the only one. */
export const WAW_MODELS = ['waw-llm-qwen:4-35b', 'waw-llm-qwen:3.5-9b', 'waw-llm-qwen:3.5-4b', 'waw-llm-qwen:3.5-2b', 'waw-llm-qwen:3.5-0.8b', 'waw-llm-phi:4-mini'];

const downloaded = async () => (await listModels()).map((model) => model.name);

/** Stop does not wait for an Ollama that does not answer. */
function orStopped<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
	if (!signal) return work;
	return new Promise<T>((done, refuse) => {
		const stop = () => refuse(signal.reason);
		if (signal.aborted) stop();
		else signal.addEventListener('abort', stop, { once: true });
		work.then(done, refuse).finally(() => signal.removeEventListener('abort', stop));
	});
}

/**
 * Uses a waw LLM that is downloaded when nobody chose a model. Without one the provider picks, or offers to download,
 * a model that fits this computer.
 */
export function prefersWaw(provider: Provider, installed: () => Promise<string[]> = downloaded): Provider {
	const pick = () => {
		return downloadedWaw(installed).catch(() => undefined);
	};
	const chat: Provider['chat'] = async function* (request) {
		if (request.model && request.model !== 'auto') return yield* provider.chat(request);
		const model = await orStopped(pick(), request.signal);
		const answer = provider.chat({ ...request, ...(model ? { model } : {}) })[Symbol.asyncIterator]();
		// Without a waw LLM the provider looks for a model of its own first, and does not hear Stop meanwhile.
		for (let next = await orStopped(answer.next(), request.signal); !next.done; next = await answer.next()) yield next.value;
	};
	const setup: Provider['setup'] = async (io) => {
		if (!(await pick())) await provider.setup?.(io);
	};
	return Object.create(provider, { chat: { value: chat, enumerable: true }, setup: { value: setup, enumerable: true } }) as Provider;
}

/** The line of waw-llm-qwen's instructions that the notes about the version's weaknesses follow. */
export const NOTES_MARKER = 'Known weaknesses of this version:';
export const hasNotes = (model: string | undefined): model is string => model?.startsWith('waw-llm-qwen:') === true;

/** The waw LLM that is used when nobody chose a model; undefined when none is downloaded. */
export async function downloadedWaw(installed: () => Promise<string[]> = downloaded): Promise<string | undefined> {
	const names = await installed();
	return WAW_MODELS.find((name) => names.includes(name));
}

/** The waw LLM that `auto` means on this computer now; undefined without one, or when Ollama does not answer soon. */
export async function pickedWaw(installed: () => Promise<string[]> = downloaded): Promise<string | undefined> {
	return orStopped(downloadedWaw(installed), AbortSignal.timeout(2000)).catch(() => undefined);
}

/** What Ollama knows about a model on this computer. */
export async function showModel(model: string): Promise<{ system?: string; modelfile?: string }> {
	const response = await fetch(`${resolveHost()}/api/show`, { method: 'POST', body: JSON.stringify({ model }), signal: AbortSignal.timeout(5000) });
	if (!response.ok) throw new Error(`Ollama answered ${response.status}.`);
	return (await response.json()) as { system?: string; modelfile?: string };
}

/** The notes in a model's own instructions; empty when it has none. */
export function notesIn(system: string | undefined): string {
	const at = system?.lastIndexOf(`\n${NOTES_MARKER}\n`) ?? -1;
	return at < 0 ? '' : system!.slice(at + NOTES_MARKER.length + 2).trim();
}

/**
 * Adds the notes of a waw LLM Qwen to the instructions: Ollama leaves out a model's own ones when a request has
 * others, as every request of wawCode does. It goes where the model is already picked, and around `fitsContext`, which
 * counts them. Without an answer from Ollama the chat goes on without notes and the next request asks again.
 */
export function withNotes(provider: Provider, show: typeof showModel = showModel): Provider {
	const known = new Map<string, Promise<string>>();
	// Kept while it runs too, so that chats that start together ask once; a failed one is asked again.
	const read = (model: string) => {
		let notes = known.get(model);
		if (!notes) {
			notes = show(model).then(({ system }) => notesIn(system));
			known.set(model, notes);
			notes.catch(() => known.delete(model));
		}
		return notes;
	};
	const chat: Provider['chat'] = async function* (request) {
		const model = request.model ?? provider.model;
		const notes = hasNotes(model)
			? await orStopped(
					read(model).catch(() => ''),
					request.signal,
				)
			: '';
		yield* provider.chat(notes ? { ...request, system: `${request.system}\n\n${NOTES_MARKER}\n${notes}` } : request);
	};
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}

/** What an installation from the time of the Claude API key may still have in its settings. */
export const isClaudeModel = (name: string | undefined) => /^claude-/i.test(name ?? '');

/** A session saved with a Claude model goes on with the local one. */
export function forgetsClaude(provider: Provider): Provider {
	const chat: Provider['chat'] = ({ model, ...request }) => provider.chat({ ...request, ...(model && !isClaudeModel(model) ? { model } : {}) });
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
