import { request as http, type IncomingMessage } from 'node:http';
import { request as https } from 'node:https';
import { Readable } from 'node:stream';

/**
 * `fetch` without a time limit of its own. The built-in one gives up after 5 silent minutes, and a local model on a
 * processor can need longer than that to read a prompt before its first word.
 */
export const patientFetch: typeof fetch = (input, init = {}) =>
	new Promise<Response>((done, refuse) => {
		const { signal } = init;
		if (signal?.aborted) return refuse(signal.reason);
		const url = new URL(input instanceof Request ? input.url : input);
		const call = (url.protocol === 'https:' ? https : http)(url, { method: init.method ?? 'GET', headers: Object.fromEntries(new Headers(init.headers)) }, (response) => {
			answer = response;
			const status = response.statusCode ?? 500;
			const empty = [204, 205, 304].includes(status);
			if (empty) response.resume();
			const headers = new Headers();
			for (const [name, value] of Object.entries(response.headers)) for (const one of [value ?? []].flat()) headers.append(name, one);
			done(new Response(empty ? null : (Readable.toWeb(response) as ReadableStream<Uint8Array>), { status, statusText: response.statusMessage ?? '', headers }));
		});
		let answer: IncomingMessage | undefined;
		// The reader of the answer gets the reason too, as with the built-in one.
		const stop = () => {
			refuse(signal!.reason);
			answer?.destroy(signal!.reason);
			call.destroy();
		};
		signal?.addEventListener('abort', stop, { once: true });
		call.on('close', () => signal?.removeEventListener('abort', stop));
		call.on('error', refuse);
		call.end(init.body as string | undefined);
	});
