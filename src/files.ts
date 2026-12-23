/**
 * The workspace's file tools made forgiving where a real folder or a small model needs it: a missing file is said in
 * words, files in the Windows (1251) and UTF-16 encodings are read and never damaged by an edit, and an edit that copied
 * the line numbers of files.read still finds its text.
 */
import { isUtf8 } from 'node:buffer';
import { readFile, stat } from 'node:fs/promises';
import type { Tool, ToolContext } from '@wawjs/ai-core';
import { confine } from '@wawjs/ai-workspace';
import { isDocument } from './documents.js';

/** Whether the bytes hold signs that no text has. */
const isBinary = (bytes: Buffer) => /[\x00-\x08\x0e-\x1a]/.test(bytes.subarray(0, 8000).toString('latin1'));

/** The text of a file that is not UTF-8, and the name of its encoding; undefined for UTF-8 and binary files. */
export function decodeText(bytes: Buffer): { text: string; encoding: string } | undefined {
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'UTF-16' };
	if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'UTF-16' };
	if (isUtf8(bytes) || isBinary(bytes)) return undefined;
	return { text: new TextDecoder('windows-1251').decode(bytes), encoding: 'windows-1251' };
}

/** What stands in front of each line in the answer of files.read. */
const NUMBER = /^ {0,4}\d{1,5} {2}/;
const withoutNumbers = (text: string) => {
	const lines = text.split('\n');
	return lines.every((line) => NUMBER.test(line) || !line.trim()) && lines.some((line) => NUMBER.test(line)) ? lines.map((line) => line.replace(NUMBER, '')).join('\n') : undefined;
};

type Input = { path?: string; offset?: number; limit?: number; oldText?: string; newText?: string };

const isError = (result: Awaited<ReturnType<Tool['run']>>): result is { output: string; isError: true } => typeof result !== 'string' && result.isError === true;

export function forgivingFiles(tool: Tool, maxOutput: number): Tool {
	if (!tool.name.startsWith('files.')) return tool;
	const run = async (input: Input, context: ToolContext) => {
		const { path = '' } = input;
		// Text put into a Word or PDF file makes a file that no program opens, or destroys the one that was there.
		if ((tool.name === 'files.write' || tool.name === 'files.edit') && isDocument(path) && !/\.rtf$/i.test(path)) {
			return { output: `${path} is a document, not a text file: files.write and files.edit would break it. Nothing was changed. Offer the user the text as .md or .html, or a script that makes the document with a library.`, isError: true };
		}
		if ((tool.name !== 'files.read' && tool.name !== 'files.edit') || isDocument(path) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(path)) return tool.run(input, context);
		const { absolute } = await confine(context.cwd, path || '.');
		const info = await stat(absolute);
		const bytes = info.isFile() && info.size <= 20 * 1024 * 1024 ? await readFile(absolute) : undefined;
		const other = bytes && decodeText(bytes);
		if (tool.name === 'files.edit') {
			if (bytes && !other && !isUtf8(bytes)) return { output: `${path} is a binary file and cannot be edited as text.`, isError: true };
			if (other) return { output: `${path} is in the ${other.encoding} encoding, and an edit would damage it. Tell the user, and offer to write it again as UTF-8 with files.write.`, isError: true };
			const result = await tool.run(input, context);
			const [oldText, newText] = [withoutNumbers(input.oldText ?? ''), withoutNumbers(input.newText ?? '')];
			if (!isError(result) || oldText === undefined || !result.output.startsWith('oldText was not found')) return result;
			return tool.run({ ...input, oldText, newText: newText ?? input.newText }, context);
		}
		if (!other) return tool.run(input, context);
		const { offset = 1, limit = 1000 } = input;
		const lines = other.text.split(/\r?\n/);
		const shown = lines.slice(offset - 1, offset - 1 + limit);
		const text = shown.map((line, i) => `${String(offset + i).padStart(5)}  ${line}`).join('\n');
		const rest = lines.length - (offset - 1 + shown.length);
		return `(${path} is in the ${other.encoding} encoding)\n${text.slice(0, maxOutput)}${text.length > maxOutput ? `\n... (${text.length - maxOutput} more characters cut)` : ''}${rest > 0 ? `\n... (${rest} more lines; read with offset ${offset + shown.length})` : ''}`;
	};
	return {
		...tool,
		run: async (input: Input, context: ToolContext) => {
			try {
				return await run(input, context);
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
				return { output: `There is no ${tool.name === 'files.list' ? 'folder' : 'file or folder'} ${input.path} in the workspace. Find the right path with files.glob or files.list.`, isError: true };
			}
		},
	};
}
