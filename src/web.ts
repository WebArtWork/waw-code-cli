/**
 * web.fetch: reads one web page or text file over http(s), for documentation and release notes. Read-only
 * (`network` access): a GET request, no cookies and no headers of the user. Addresses of this computer
 * and of private networks are refused, so the model cannot be sent to local services.
 */
import { defineTool, type Tool } from '@wawjs/ai-core';

export interface WebOptions {
	/** For tests. Default: the global fetch. */
	fetch?: typeof fetch;
	maxOutput?: number;
}

/** True for localhost, loopback, link-local and private network hosts. */
export function isPrivateHost(host: string): boolean {
	const name = host.toLowerCase().replace(/^\[|\]$/g, '');
	if (name === 'localhost' || name.endsWith('.localhost') || name.endsWith('.local') || name.endsWith('.internal')) return true;
	if (name === '::1' || name === '::' || /^f[cd][0-9a-f]{2}:/.test(name) || /^fe80:/.test(name)) return true;
	const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(name);
	if (!v4) return false;
	const [a, b] = [Number(v4[1]), Number(v4[2])];
	return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** The readable text of an HTML page: scripts, styles and tags removed, spaces collapsed. */
export function htmlToText(html: string): string {
	return html
		.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<\/(p|div|li|h[1-6]|tr|pre|section|article)>|<br\s*\/?>/gi, '\n')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/g, ' ')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/[ \t]+/g, ' ')
		.replace(/ ?\n ?/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

export function webTools(options: WebOptions = {}): Tool[] {
	const max = options.maxOutput ?? 20_000;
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
				if (target.protocol !== 'https:' && target.protocol !== 'http:') return { isError: true, output: 'Only http and https addresses can be read.' };
				if (isPrivateHost(target.hostname)) return { isError: true, output: 'Addresses of this computer or a private network are not read.' };
				let response: Response;
				try {
					response = await (options.fetch ?? fetch)(target, { headers: { 'User-Agent': 'waw-code', Accept: 'text/html,text/plain,application/json,*/*;q=0.5' }, signal: ctx.signal });
				} catch (error) {
					return { isError: true, output: `Could not reach ${target.host}: ${(error as Error).message}` };
				}
				if (!response.ok) return { isError: true, output: `${target.host} answered ${response.status} ${response.statusText}.` };
				const type = response.headers.get('content-type') ?? '';
				if (/^(image|audio|video)\/|zip|octet-stream|pdf/i.test(type)) return { isError: true, output: `That is ${type}, not text.` };
				const body = await response.text();
				const text = /html/i.test(type) ? htmlToText(body) : body;
				return text.length > max ? `${text.slice(0, max)}\n... (${text.length - max} more characters cut)` : text;
			},
		}),
	];
}
