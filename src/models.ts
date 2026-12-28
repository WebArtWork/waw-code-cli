import type { Provider } from '@wawjs/ai-core';
import { listModels } from '@wawjs/ai-ollama';

/** Web Art Work's own models, the better one with tools first: https://github.com/WebArtWork/waw-llm-qwen and waw-llm-phi. */
export const WAW_MODELS = ['waw-llm-qwen:3.5-4b', 'waw-llm-phi:4-mini'];

const downloaded = async () => (await listModels()).map((model) => model.name);

/**
 * Uses a waw LLM that is downloaded when nobody chose a model. Without one the provider picks, or offers to download,
 * a model that fits this computer.
 */
export function prefersWaw(provider: Provider, installed: () => Promise<string[]> = downloaded): Provider {
	const pick = async (signal?: AbortSignal) => {
		signal?.throwIfAborted();
		const names = await new Promise<string[]>((done, refuse) => {
			// Stop does not wait for an Ollama that does not answer.
			const stop = () => refuse(signal!.reason);
			signal?.addEventListener('abort', stop, { once: true });
			void installed()
				.catch((): string[] => [])
				.then(done)
				.finally(() => signal?.removeEventListener('abort', stop));
		});
		return WAW_MODELS.find((name) => names.includes(name));
	};
	const chat: Provider['chat'] = async function* (request) {
		const model = request.model && request.model !== 'auto' ? request.model : await pick(request.signal);
		yield* provider.chat({ ...request, ...(model ? { model } : {}) });
	};
	const setup: Provider['setup'] = async (io) => {
		if (!(await pick())) await provider.setup?.(io);
	};
	return Object.create(provider, { chat: { value: chat, enumerable: true }, setup: { value: setup, enumerable: true } }) as Provider;
}

/** What an installation from the time of the Claude API key may still have in its settings. */
export const isClaudeModel = (name: string | undefined) => /^claude-/i.test(name ?? '');

/** A session saved with a Claude model goes on with the local one. */
export function forgetsClaude(provider: Provider): Provider {
	const chat: Provider['chat'] = ({ model, ...request }) => provider.chat({ ...request, ...(model && !isClaudeModel(model) ? { model } : {}) });
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
