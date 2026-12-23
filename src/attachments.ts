/**
 * What a person attaches to a message in the app: folders, files, documents and pictures of this computer.
 *
 * The agent API carries text only, so the app ends the message with a block of paths:
 *
 *   <attached>
 *   - folder: C:/work/shop
 *   - file: C:/docs/brief.docx
 *   - image: C:/pictures/screen.png
 *   </attached>
 *
 * Attaching is the permission: the file, git and command tools then also work in an attached folder and on an
 * attached file, by full path, although it is outside the workspace. Nothing else outside the workspace opens, and
 * writes, deletes and commands still ask first. Only messages of the person count, never tool results or web pages.
 */
import { existsSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve, dirname } from 'node:path';
import type { Agent, Provider, Tool, ToolContext } from '@wawjs/ai-core';
import { isDocument } from './documents.js';

export interface Attachment {
	kind: 'folder' | 'file' | 'image';
	path: string;
}

/** Only at the very end of a message, where the app puts it. */
const BLOCK = /(?:^|\n)<attached>\n((?:- (?:folder|file|image): [^\n]+\n)+)<\/attached>\s*$/;

export function parseAttachments(text: string): Attachment[] {
	const block = BLOCK.exec(text.replace(/\r\n/g, '\n'));
	if (!block) return [];
	return block[1]!
		.trim()
		.split('\n')
		.map((line) => /^- (folder|file|image): (.+)$/.exec(line)!)
		.map((match) => ({ kind: match[1] as Attachment['kind'], path: match[2]!.trim() }))
		.filter((item) => isAbsolute(item.path));
}

/** The person's own words: without the block and the lines the app shows for each attachment. */
const message = (text: string) => text.replace(/\r\n/g, '\n').replace(BLOCK, '').replace(/^📎 .*$/gm, '').trim();

/** The block as the model reads it: what each thing is and which tool opens it. */
function explain(text: string): string {
	const items = parseAttachments(text);
	if (!items.length) return text;
	const lines = items.map(({ kind, path }) => {
		if (kind === 'folder') return `- the folder ${path}: work in it with the files, git and shell tools, always with full paths that start with ${path}`;
		if (kind === 'image') return `- the picture ${path}: look at it with image.look before you answer`;
		return `- the ${isDocument(path) ? 'document' : 'file'} ${path}: read it with files.read by this full path`;
	});
	// The request comes last: after a list of paths a small model answered about the list and not about the request.
	const said = message(text);
	return `The user attached:\n${lines.join('\n')}${said ? `\n\nThe user's request, about what is attached:\n${said}` : ''}`;
}

/** Whether `target` is the folder `root` or lies in it. */
export const isInside = (root: string, target: string) => {
	const rel = relative(root, target);
	return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** What each session may open outside its workspace, and what a picture is looked at for: the model and the message. */
export class AttachmentStore {
	readonly #items = new Map<string, Attachment[]>();
	readonly #about = new Map<string, { model: string; text: string }>();

	set(sessionId: string, items: Attachment[], model: string, text: string): void {
		this.#items.set(sessionId, items);
		this.#about.set(sessionId, { model, text });
	}

	delete(sessionId: string): void {
		this.#items.delete(sessionId);
		this.#about.delete(sessionId);
	}

	about(sessionId: string): { model?: string; text?: string } {
		return this.#about.get(sessionId) ?? {};
	}

	/**
	 * The full path behind a short one that models write instead: the name of something attached (`shop/cart.js`), or a
	 * path that exists in exactly one attached folder (`cart.js`). What the workspace has under that name comes first.
	 */
	named(sessionId: string, path: string, cwd: string): string {
		const [first, ...rest] = path.replace(/^\.[\\/]/, '').split(/[\\/]/);
		if (!first || isAbsolute(path) || existsSync(resolve(cwd, first))) return path;
		const item = this.#items.get(sessionId)?.findLast((one) => basename(one.path) === first);
		if (item) return resolve(item.path, ...rest);
		const folders = new Set((this.#items.get(sessionId) ?? []).filter((one) => one.kind === 'folder').map((one) => resolve(one.path)));
		const found = [...folders].map((folder) => resolve(folder, path)).filter((full) => existsSync(full));
		return found.length === 1 ? found[0]! : path;
	}

	/** The folder that a full path may be opened from, when the person attached it or a folder above it. */
	rootFor(sessionId: string, path: string): string | undefined {
		if (!isAbsolute(path)) return undefined;
		const target = resolve(path);
		for (const item of this.#items.get(sessionId) ?? []) {
			const attached = resolve(item.path);
			if (item.kind === 'folder' ? isInside(attached, target) : relative(attached, target) === '') return item.kind === 'folder' ? attached : dirname(attached);
		}
		return undefined;
	}
}

/** Tools whose folder is in `path`, or in `cwd` for commands. Their answers hold paths relative to that folder. */
const LISTS = new Set(['files.list', 'files.glob', 'files.search']);

/** The same tool, that also accepts the full path of something attached: it then runs with that folder as its workspace. */
export function openToAttachments(tool: Tool, store: AttachmentStore): Tool {
	const key = tool.name === 'shell.run' ? 'cwd' : 'path';
	if (!tool.input.properties?.[key]) return tool;
	return {
		...tool,
		run: async (input: Record<string, unknown>, context: ToolContext) => {
			const given = typeof input[key] === 'string' ? store.named(context.sessionId, input[key], context.cwd) : undefined;
			const root = given === undefined ? undefined : store.rootFor(context.sessionId, given);
			if (!root) return tool.run(input, context);
			const result = await tool.run({ ...input, [key]: given }, { ...context, cwd: root });
			if (!LISTS.has(tool.name) || typeof result !== 'string') return result;
			// files.search answers from the attached folder, the other two from the folder asked about.
			return `In ${(tool.name === 'files.search' ? root : String(given)).replace(/\\/g, '/')} (put this before the paths below):\n${result}`;
		},
	};
}

/** Before each turn: what this session's person attached so far, also in messages from before a restart. */
export function withAttachments(agent: Agent, store: AttachmentStore): Agent {
	const send = agent.send.bind(agent);
	agent.send = async function* (sessionOrId, text, options) {
		const id = typeof sessionOrId === 'string' ? sessionOrId : sessionOrId.id;
		const session = (await agent.sessions.get(id)) ?? (typeof sessionOrId === 'string' ? undefined : sessionOrId);
		const said = (session?.messages ?? []).filter((m) => m.role === 'user').flatMap((m) => m.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])));
		store.set(id, [...said, text].flatMap(parseAttachments), session?.model ?? '', message(text));
		return yield* send(sessionOrId, text, options);
	};
	return agent;
}

/** The provider reads each block as plain instructions; the saved message keeps the block the app knows. */
export function explainAttachments(provider: Provider): Provider {
	const chat: Provider['chat'] = (request) =>
		provider.chat({
			...request,
			messages: request.messages.map((message) =>
				message.role === 'user' ? { ...message, content: message.content.map((part) => (part.type === 'text' ? { ...part, text: explain(part.text) } : part)) } : message,
			),
		});
	return Object.create(provider, { chat: { value: chat, enumerable: true } }) as Provider;
}
