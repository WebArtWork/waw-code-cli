/**
 * Text of Office documents (docx, xlsx, pptx) for files.read. They are zip archives of XML, so Node's own zlib is
 * enough and nothing is installed. Layout, pictures and formulas are left out.
 */
import { readFile, stat } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import type { Tool, ToolContext } from '@wawjs/ai-core';
import { confine } from '@wawjs/ai-workspace';

const MAX_FILE = 30 * 1024 * 1024;
/** Unpacked size of one part: a small archive must not fill the memory. */
const MAX_PART = 60 * 1024 * 1024;

/** The parts of a zip archive, unpacked when asked for. */
function unzip(zip: Buffer): Map<string, () => string> {
	const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
	if (end < 0) throw new Error('it is not a valid document');
	const parts = new Map<string, () => string>();
	let at = zip.readUInt32LE(end + 16);
	for (let left = zip.readUInt16LE(end + 10); left > 0 && zip.readUInt32LE(at) === 0x02014b50; left--) {
		const [method, size, nameLength, extra, comment, local] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
		const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
		parts.set(name, () => {
			const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
			const data = zip.subarray(start, start + size);
			return (method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_PART })).toString('utf8');
		});
		at += 46 + nameLength + extra + comment;
	}
	return parts;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (xml: string) =>
	xml
		.replace(/<[^>]*>/g, '')
		.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (whole, hex?: string, dec?: string, name?: string) => {
			if (name) return ENTITIES[name.toLowerCase()] ?? whole;
			const code = hex ? parseInt(hex, 16) : Number(dec);
			return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
		});
/** Paragraphs of Word (w:) or PowerPoint (a:) XML, one line each; table cells are split by tabs. */
const paragraphs = (xml: string) =>
	plain(
		xml
			.replace(/>\s+</g, '><')
			.replace(/<(?:w|a):(?:tab|br|cr)(?:\s[^>]*)?\/>/g, (tag) => (tag.includes(':tab') ? '\t' : '\n'))
			.replace(/<\/w:p>(?=<\/w:tc>)/g, '')
			.replace(/<\/w:tc>/g, '\t')
			.replace(/<\/(?:w:p|a:p|w:tr)>/g, '\n'),
	).trim();
const byNumber = (a: string, b: string) => Number(/(\d+)\.xml$/.exec(a)?.[1]) - Number(/(\d+)\.xml$/.exec(b)?.[1]);

function sheets(parts: Map<string, () => string>): string {
	const shared = [...(parts.get('xl/sharedStrings.xml')?.() ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]!));
	const names = [...(parts.get('xl/workbook.xml')?.() ?? '').matchAll(/<sheet\s[^>]*?name="([^"]*)"/g)].map((m) => plain(m[1]!));
	const files = [...parts.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort(byNumber);
	return files
		.map((file, i) => {
			const rows = [...parts.get(file)!().matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
				const cells: string[] = [];
				for (const [, attributes = '', body = ''] of row[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
					// r="C7": the column, so an empty cell in between keeps its place.
					const letters = /\br="([A-Z]{1,3})\d+"/.exec(attributes)?.[1];
					const column = letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : cells.length;
					const value = plain(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? /<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? '');
					cells[column] = /\bt="s"/.test(attributes) ? (shared[Number(value)] ?? '') : value;
				}
				return Array.from(cells, (cell) => cell ?? '').join('\t');
			});
			return `## Sheet ${names[i] ?? i + 1}\n${rows.join('\n')}`;
		})
		.join('\n\n');
}

export function documentText(file: Buffer, extension: string): string {
	const parts = unzip(file);
	if (extension === 'docx') return paragraphs(parts.get('word/document.xml')?.() ?? '');
	if (extension === 'xlsx') return sheets(parts);
	return [...parts.keys()]
		.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
		.sort(byNumber)
		.map((name, i) => `## Slide ${i + 1}\n${paragraphs(parts.get(name)!())}`)
		.join('\n\n');
}

/** files.read that also reads Office documents as text and names the right way to open a picture or a PDF. */
export function readsDocuments(tool: Tool, maxOutput: number): Tool {
	return {
		...tool,
		description: `${tool.description} It also gives the text of docx, xlsx and pptx documents.`,
		run: async (input: { path: string; offset?: number; limit?: number }, context: ToolContext) => {
			const extension = /\.([a-z0-9]+)$/i.exec(input.path)?.[1]?.toLowerCase() ?? '';
			if (/^(png|jpe?g|webp|gif|bmp)$/.test(extension)) return { output: `${input.path} is a picture. Look at it with image.look.`, isError: true };
			if (extension === 'pdf') return { output: `${input.path} is a PDF, which wawCode cannot read yet. Tell the user, and ask for a docx or text version or screenshots of the pages.`, isError: true };
			if (!/^(docx|xlsx|pptx)$/.test(extension)) return tool.run(input, context);
			const { absolute } = await confine(context.cwd, input.path);
			if ((await stat(absolute)).size > MAX_FILE) return { output: `${input.path} is larger than 30 MB.`, isError: true };
			let lines: string[];
			try {
				lines = documentText(await readFile(absolute), extension).split('\n');
			} catch (error) {
				return { output: `${input.path} could not be read: ${error instanceof Error ? error.message : String(error)}.`, isError: true };
			}
			const from = (input.offset ?? 1) - 1;
			const text = lines.slice(from, from + (input.limit ?? 1000)).join('\n');
			const rest = lines.length - from - (input.limit ?? 1000);
			const cut = text.length > maxOutput ? `${text.slice(0, maxOutput)}\n... (${text.length - maxOutput} more characters cut)` : text;
			return (cut.trim() || 'The document has no text.') + (rest > 0 ? `\n... (${rest} more lines; read with offset ${from + (input.limit ?? 1000) + 1})` : '');
		},
	};
}
