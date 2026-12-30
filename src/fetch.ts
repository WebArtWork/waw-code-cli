import { request as http, type IncomingMessage } from 'node:http';
import { request as https } from 'node:https';
import { Readable } from 'node:stream';

/**
 * `fetch` without a time limit of its own. The built-in one gives up after 5 silent minutes, and a local model on a
 * processor can need longer than that to read a prompt before its first word.
 */
export const patientFetch: typeof fetch = async (input, init = {}) => {
	let url = new URL(input instanceof Request ? input.url : input);
	let method = init.method ?? 'GET';
	let body = init.body as string | undefined;
	const headers = new Headers(init.headers);
	// Nothing here unpacks an answer, so none may come packed.
	headers.set('accept-encoding', 'identity');
	for (let hop = 0; ; hop++) {
		const response = await send(url, { method, headers, body, signal: init.signal });
		const to = [301, 302, 303, 307, 308].includes(response.status) ? response.headers.get('location') : null;
		if (!to) return response;
		await response.body?.cancel();
		if (hop === MAX_REDIRECTS) throw new TypeError('Too many redirects.');
		const next = new URL(to, url);
		if (!/^https?:$/.test(next.protocol)) throw new TypeError('A redirect to an address that is not HTTP.');
		if (response.status < 307 && method !== 'GET' && method !== 'HEAD' && (response.status === 303 || method === 'POST')) {
			method = 'GET';
			body = undefined;
			for (const name of ['content-type', 'content-length', 'content-encoding']) headers.delete(name);
		}
		// Another server must not get the credentials of this one.
		if (next.origin !== url.origin) for (const name of ['authorization', 'cookie', 'proxy-authorization']) headers.delete(name);
		url = next;
	}
};

const MAX_REDIRECTS = 5;

/** The signal counts until everything is read, also after the connection has closed. */
function untilRead(source: ReadableStream<Uint8Array>, signal?: AbortSignal | null): ReadableStream<Uint8Array> {
	const reader = source.getReader();
	let stop: () => void;
	const end = () => signal?.removeEventListener('abort', stop);
	return new ReadableStream<Uint8Array>(
		{
			start(controller) {
				stop = () => controller.error(signal!.reason);
				signal?.addEventListener('abort', stop, { once: true });
			},
			async pull(controller) {
				const { done, value } = await reader.read().catch((error: unknown) => {
					end();
					throw error;
				});
				if (signal?.aborted) return;
				if (!done) return controller.enqueue(value);
				end();
				controller.close();
			},
			cancel(reason) {
				end();
				return reader.cancel(reason);
			},
		},
		{ highWaterMark: 0 },
	);
}

interface Sent {
	method: string;
	headers: Headers;
	body?: string;
	signal?: AbortSignal | null;
}

const send = (url: URL, { method, headers: sent, body, signal }: Sent) =>
	new Promise<Response>((done, refuse) => {
		if (signal?.aborted) return refuse(signal.reason);
		const call = (url.protocol === 'https:' ? https : http)(url, { method, headers: Object.fromEntries(sent) }, (response) => {
			answer = response;
			const status = response.statusCode ?? 500;
			const empty = [204, 205, 304].includes(status);
			if (empty) response.resume();
			const headers = new Headers();
			for (const [name, value] of Object.entries(response.headers)) for (const one of [value ?? []].flat()) headers.append(name, one);
			done(new Response(empty ? null : untilRead(Readable.toWeb(response) as ReadableStream<Uint8Array>, signal), { status, statusText: response.statusMessage ?? '', headers }));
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
		call.end(body);
	});
