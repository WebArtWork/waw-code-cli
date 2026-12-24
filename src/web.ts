/**
 * web.fetch: reads one web page or text file over http(s), for documentation and release notes. Read-only
 * (`network` access): a GET request, no cookies and no headers of the user. Addresses of this computer
 * and of private networks are refused, so the model cannot be sent to local services.
 */
import { lookup } from 'node:dns/promises';
import { defineTool, type Tool } from '@wawjs/ai-core';

export interface WebOptions {
	/** For tests. Default: the global fetch. */
	fetch?: typeof fetch;
	/** The addresses of a host name. Default: DNS, or nothing when `fetch` is given. */
	addresses?: (host: string) => Promise<string[]>;
	maxOutput?: number;
}

/** True for localhost, loopback, link-local and private network hosts. */
export function isPrivateHost(host: string): boolean {
	const name = host.toLowerCase().replace(/^\[|\]$/g, '');
	if (name === 'localhost' || name.endsWith('.localhost') || name.endsWith('.local') || name.endsWith('.internal')) return true;
	if (name === '::1' || name === '::' || /^f[cd][0-9a-f]{2}:/.test(name) || /^fe[89ab][0-9a-f]:/.test(name)) return true;
	// An IPv4 address written as IPv6: ::ffff:127.0.0.1, which a URL shows as ::ffff:7f00:1.
	const mapped = /^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(name);
	if (mapped) {
		const [high, low] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
		return isPrivateHost(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
	}
	const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(name);
	if (!v4) return false;
	const [a, b] = [Number(v4[1]), Number(v4[2])];
	return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '\u00ab', raquo: '\u00bb', copy: '\u00a9', hellip: '\u2026', ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', bull: '\u2022', rarr: '\u2192', larr: '\u2190', times: '\u00d7' };
const entity = (whole: string, code: string) => {
	if (!code.startsWith('#')) return NAMED[code] ?? whole;
	const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
	return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point).replace('\u00a0', ' ') : whole;
};

/** The readable text of an HTML page: its main part when it names one, without scripts, styles, menus and tags. */
export function htmlToText(html: string): string {
	const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html)?.[1];
	return (main && main.length > 200 ? main : html)
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<(script|style|noscript|svg|head|nav)\b[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<\/(p|div|li|h[1-6]|tr|pre|section|article)>|<br\s*\/?>/gi, '\n')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, entity)
		.replace(/[ \t]+/g, ' ')
		.replace(/ ?\n ?/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** The body as text in the encoding the server or the page names; at most `limit` bytes are read. */
async function bodyText(response: Response, limit = 5_000_000): Promise<string> {
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		chunks.push(chunk as Uint8Array);
		size += (chunk as Uint8Array).length;
		if (size > limit) break;
	}
	const bytes = Buffer.concat(chunks);
	const named = /charset=["']?([\w-]+)/i.exec(response.headers.get('content-type') ?? '')?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 2048).toString('latin1'))?.[1];
	try {
		return new TextDecoder(named ?? 'utf-8').decode(bytes);
	} catch {
		return bytes.toString('utf8');
	}
}

const MAX_REDIRECTS = 5;

export function webTools(options: WebOptions = {}): Tool[] {
	const max = options.maxOutput ?? 20_000;
	const addresses = options.addresses ?? (options.fetch ? async () => [] : async (host: string) => (await lookup(host, { all: true })).map((found) => found.address));
	/** Why an address must not be read; asked again for every redirect, as a public page may send on to a private one. */
	const refusal = async (target: URL): Promise<string | undefined> => {
		if (target.protocol !== 'https:' && target.protocol !== 'http:') return 'Only http and https addresses can be read.';
		const found = isPrivateHost(target.hostname) ? [target.hostname] : await addresses(target.hostname).catch(() => []);
		return found.some(isPrivateHost) ? 'Addresses of this computer or a private network are not read.' : undefined;
	};
	return [
		defineTool<{ url: string }>({
			name: 'web.fetch',
			description:
				'Reads one web page or text file over http(s) and returns its text (HTML is turned into plain text, long pages are cut). Use it for documentation, release notes and package pages when the answer is not in the workspace. Read-only; addresses of this computer or a private network are refused.',
			input: { type: 'object', properties: { url: { type: 'string', description: 'A full http:// or https:// address.' } }, required: ['url'], additionalProperties: false },
			access: ['network'],
			run: async ({ url }, ctx) => {
				let target: URL;
				try {
					target = new URL(url);
				} catch {
					return { isError: true, output: `"${url}" is not a full address. Give one that starts with https://.` };
				}
				let response: Response;
				try {
					const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(30_000)]);
					for (let hop = 0; ; hop++) {
						const refused = await refusal(target);
						if (refused) return { isError: true, output: refused };
						response = await (options.fetch ?? fetch)(target, {
							headers: { 'User-Agent': 'waw-code', Accept: 'text/html,text/plain,application/json,*/*;q=0.5' },
							redirect: 'manual',
							signal,
						});
						const next = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
						if (!next) break;
						if (hop >= MAX_REDIRECTS) return { isError: true, output: `${target.host} redirects too many times.` };
						target = new URL(next, target);
					}
				} catch (error) {
					const { message, cause } = error as Error & { cause?: { code?: string } };
					return { isError: true, output: `Could not reach ${target.host}: ${cause?.code ?? message}` };
				}
				if (!response.ok) return { isError: true, output: `${target.host} answered ${response.status} ${response.statusText}.` };
				const type = response.headers.get('content-type') ?? '';
				if (/^(image|audio|video)\/|zip|octet-stream|pdf/i.test(type)) return { isError: true, output: `That is ${type}, not text.` };
				const body = await bodyText(response);
				const title = /html/i.test(type) ? htmlToText(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? '') : '';
				const text = /html/i.test(type) ? `${title ? `Title: ${title}\n\n` : ''}${htmlToText(body)}` : body;
				return text.length > max ? `${text.slice(0, max)}\n... (${text.length - max} more characters cut)` : text;
			},
		}),
	];
}
