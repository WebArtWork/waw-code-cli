import type { Provider } from '@wawjs/ai-core';
import { listModels } from '@wawjs/ai-ollama';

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
	const pick = async () => {
		const names = await installed().catch((): string[] => []);
		return WAW_MODELS.find((name) => names.includes(name));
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

/** The waw LLM that `auto` means on this computer now; undefined without one, or when Ollama does not answer soon. */
export async function pickedWaw(installed: () => Promise<string[]> = downloaded): Promise<string | undefined> {
	const names = await orStopped(installed(), AbortSignal.timeout(2000)).catch((): string[] => []);
	return WAW_MODELS.find((name) => names.includes(name));
}

/** What an installation from the time of the Claude API key may still have in its settings. */
export const isClaudeModel = (name: string | undefined) => /^claude-/i.test(name ?? '');

/** A session saved with a Claude model goes on with the local one. */
export function forgetsClaude(provider: Provider): Provider {
	const chat: Provider['chat'] = ({ model, ...request }) => provider.chat({ ...request, ...(model && !isClaudeModel(model) ? { model } : {}) });
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
