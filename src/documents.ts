/**
 * Text of documents for files.read: PDF (with unpdf), Word, Excel and PowerPoint, OpenDocument and RTF. The Office
 * formats are zip archives of XML, so Node's own zlib is enough for them. Layout, pictures and formulas are left out.
 */
import { readFile, stat } from 'node:fs/promises';
import { posix } from 'node:path';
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

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/**
 * The sheets of a workbook or the slides of a presentation in the author's order. The main part lists them by link id,
 * and only its links say which file each one is: after a tab or a slide was moved, the numbers in the file names differ.
 */
function linked(parts: Map<string, () => string>, main: string, tag: RegExp): { name?: string; file?: string }[] {
	const { dir, base } = posix.parse(main);
	const links = new Map<string | undefined, string>();
	for (const [link] of (parts.get(`${dir}/_rels/${base}.rels`)?.() ?? '').matchAll(/<Relationship\s[^>]*>/g)) {
		const target = attribute(link, 'Target') ?? '';
		links.set(attribute(link, 'Id'), target.startsWith('/') ? target.slice(1) : posix.join(dir, target));
	}
	if (!links.size) return [];
	return [...(parts.get(main)?.() ?? '').matchAll(tag)].map(([item]) => ({ name: attribute(item, 'name'), file: links.get(attribute(item, '\\w+:id')) }));
}

function sheets(parts: Map<string, () => string>): string {
	const shared = [...(parts.get('xl/sharedStrings.xml')?.() ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]!));
	const listed = linked(parts, 'xl/workbook.xml', /<sheet\s[^>]*>/g);
	// Without the links the names cannot be matched to the files, so the sheets are only numbered.
	const all = listed.length ? listed : [...parts.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort(byNumber).map((file) => ({ name: undefined, file }));
	return all
		.map(({ name, file }, i) => {
			const rows = [...(parts.get(file ?? '')?.() ?? '').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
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
			return `## Sheet ${name === undefined ? i + 1 : plain(name)}\n${rows.join('\n') || '(no cells)'}`;
		})
		.join('\n\n');
}

/** Characters that repeated cells and rows of one document may add: a sheet can say that a row repeats a million times. */
const MAX_REPEATED = 1_000_000;

/** Writer, Calc and Impress: paragraphs, tables with tabs, sheets and slides with a heading. */
function openDocument(parts: Map<string, () => string>): string {
	const body = /<office:body>([\s\S]*)<\/office:body>/.exec(parts.get('content.xml')?.() ?? '')?.[1] ?? '';
	let slide = 0;
	let room = MAX_REPEATED;
	/** Equal neighbours are written once with a count. What does not fit is said, not dropped. */
	const repeated = (xml: string, count: number, end: string) => {
		const times = Math.min(count, Math.max(Math.floor(room / xml.length), 1));
		room -= xml.length * (times - 1);
		return xml.repeat(times) + (times < count ? `(the same ${count - times} more times)${end}` : '');
	};
	return plain(
		body
			.replace(/>\n\s*</g, '><')
			.replace(/<table:table\s[^>]*?table:name="([^"]*)"[^>]*>/g, '\n## $1\n$&')
			.replace(/<draw:page\b[^>]*>/g, () => `\n## Slide ${++slide}\n`)
			.replace(/<text:tab\b[^>]*\/>/g, '\t')
			.replace(/<text:line-break\b[^>]*\/>/g, '\n')
			.replace(/<text:s\b([^>]*)\/>/g, (_, attributes: string) => ' '.repeat(Math.min(Number(/text:c="(\d+)"/.exec(attributes)?.[1] ?? 1), 100)))
			// Empty cells at the end only fill the row to the edge of the sheet; others keep the columns after them in place.
			// A covered cell is the hidden part of a merged one.
			.replace(/(?:<table:(?:covered-)?table-cell\b[^>]*\/>)+(?=<\/table:table-row>)/g, '')
			.replace(/<table:(?:covered-)?table-cell\b([^>]*)\/>/g, (_, attributes: string) => repeated('\t', Number(/number-columns-repeated="(\d+)"/.exec(attributes)?.[1] ?? 1), '\t'))
			.replace(/<table:((?:covered-)?table-cell)\b[^>]*?number-columns-repeated="(\d+)"[^>]*>[\s\S]*?<\/table:\1>/g, (cell, _, count: string) => repeated(cell, Number(count), '\t'))
			.replace(/<table:table-row\b[^>]*?number-rows-repeated="(\d+)"[^>]*>[\s\S]*?<\/table:table-row>/g, (row, count: string) => (plain(row).trim() ? repeated(row, Number(count), '\n') : row))
			.replace(/<\/text:(?:p|h)>(?=<\/table:(?:covered-)?table-cell>)/g, '')
			.replace(/<\/table:(?:covered-)?table-cell>/g, '\t')
			.replace(/<\/(?:text:p|text:h|table:table-row)>/g, '\n'),
	)
		.replace(/[ \t]+$/gm, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Groups of an RTF file that hold no text of the document. */
const RTF_HIDDEN = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'object', 'themedata', 'listtable', 'listoverridetable', 'rsidtbl', 'generator']);
const RTF_TEXT: Record<string, string> = { par: '\n', line: '\n', row: '\n', sect: '\n', page: '\n', cell: '\t', tab: '\t', emdash: '\u2014', endash: '\u2013', bullet: '\u2022', lquote: '\u2018', rquote: '\u2019', ldblquote: '\u201c', rdblquote: '\u201d' };

function richText(rtf: string): string {
	if (!rtf.startsWith('{\\rtf')) throw new Error('it is not a valid document');
	let decoder = new TextDecoder('windows-1252');
	try {
		decoder = new TextDecoder(`windows-${/\\ansicpg(\d+)/.exec(rtf)?.[1] ?? 1252}`);
	} catch {
		// A code page this computer does not know: the default one.
	}
	let out = '';
	// uc: how many characters after a \u code repeat it for old readers.
	let state = { hidden: false, uc: 1 };
	const stack: (typeof state)[] = [];
	let skip = 0;
	const token = /\\'([0-9a-f]{2})|\\([a-z]+)(-?\d+)? ?|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n])/gi;
	for (const [, hex, word, number, symbol, brace, char] of rtf.matchAll(token)) {
		if (brace === '{') stack.push({ ...state });
		else if (brace === '}') state = stack.pop() ?? state;
		else if (symbol === '*') state.hidden = true;
		else if (word) {
			if (RTF_HIDDEN.has(word)) state.hidden = true;
			else if (word === 'uc') state.uc = Number(number ?? 1);
			else if (word === 'u' && !state.hidden) {
				out += String.fromCharCode((Number(number) + 65536) % 65536);
				skip = state.uc;
			} else if (!state.hidden) out += RTF_TEXT[word] ?? '';
		} else if (skip > 0 && (hex || char)) skip--;
		else if (!state.hidden) out += hex ? decoder.decode(Uint8Array.of(parseInt(hex, 16))) : symbol === '~' ? ' ' : (symbol && /[\\{}]/.test(symbol) ? symbol : (char ?? ''));
	}
	return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** Pages of a PDF. A scanned one has pictures of text only, and that is said instead of an empty answer. */
async function pdf(file: Buffer): Promise<string> {
	// Loaded only when a PDF is read: it is the one large part of this program.
	const { extractText, getDocumentProxy } = await import('unpdf');
	// verbosity 0: the library writes its warnings into the terminal otherwise.
	const { text } = await extractText(await getDocumentProxy(new Uint8Array(file), { verbosity: 0 }), { mergePages: false });
	if (!text.some((page) => page.trim())) throw new Error(`its ${text.length} pages hold no text, it is probably a scan. Ask the user for screenshots of the pages and look at them with image.look`);
	return text.map((page, n) => `## Page ${n + 1}\n${page.trim()}`).join('\n\n');
}

/**
 * Lines from `offset` on, whole ones, as many as fit into `max` characters. When lines are left out it says which,
 * because a model that does not know it saw only the start of a file says that the rest does not exist.
 */
export function someLines(lines: string[], { offset = 1, limit = 1000 }: { offset?: number; limit?: number }, max: number, format: (line: string, n: number) => string = (line) => line, other = ''): string {
	if (offset > lines.length) return `There are only ${lines.length} lines.`;
	const shown: string[] = [];
	let room = max;
	let cut = 0;
	for (let n = offset; n <= lines.length && shown.length < limit; n++) {
		const line = format(lines[n - 1]!, n);
		if (line.length > room && shown.length) break;
		cut = Math.max(line.length - room, 0);
		shown.push(line.slice(0, room));
		room = Math.max(room - line.length - 1, 0);
	}
	const last = offset + shown.length - 1;
	return `${shown.join('\n')}${cut ? `\n... (${cut} more characters of line ${last} cut)` : ''}${last < lines.length ? `\n... (this is only a part: lines ${offset} to ${last} of ${lines.length}. Read on with offset ${last + 1}${other})` : ''}`;
}

/** The formats read as text, by file extension. */
const KINDS: Record<string, 'pdf' | 'word' | 'excel' | 'powerpoint' | 'open' | 'rtf'> = {
	pdf: 'pdf',
	docx: 'word', docm: 'word', dotx: 'word',
	xlsx: 'excel', xlsm: 'excel', xltx: 'excel',
	pptx: 'powerpoint', pptm: 'powerpoint', ppsx: 'powerpoint',
	odt: 'open', ods: 'open', odp: 'open',
	rtf: 'rtf',
};
const NEWER: Record<string, string> = { doc: 'docx', xls: 'xlsx', ppt: 'pptx' };

export const isDocument = (path: string) => (/\.([a-z]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '') in KINDS;

export async function documentText(file: Buffer, extension: string): Promise<string> {
	const kind = KINDS[extension];
	if (kind === 'pdf') return pdf(file);
	if (kind === 'rtf') return richText(file.toString('latin1'));
	const parts = unzip(file);
	if (kind === 'open') return openDocument(parts);
	if (kind === 'word') return paragraphs(parts.get('word/document.xml')?.() ?? '');
	if (kind === 'excel') return sheets(parts);
	const listed = linked(parts, 'ppt/presentation.xml', /<p:sldId\s[^>]*>/g).map(({ file }) => file ?? '');
	const slides = listed.length ? listed : [...parts.keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort(byNumber);
	return slides
		.map((name, n) => `## Slide ${n + 1}\n${paragraphs(parts.get(name)?.() ?? '')}`)
		.join('\n\n');
}

/** files.read that also reads documents as text and names the right way to open a picture or an old document. */
export function readsDocuments(tool: Tool, maxOutput: number): Tool {
	return {
		...tool,
		description: `${tool.description} It also gives the text of documents: pdf, docx, xlsx, pptx, odt, ods, odp and rtf.`,
		run: async (input: { path: string; offset?: number; limit?: number }, context: ToolContext) => {
			const extension = /\.([a-z0-9]+)$/i.exec(input.path)?.[1]?.toLowerCase() ?? '';
			if (/^(png|jpe?g|webp|gif|bmp)$/.test(extension)) return { output: `${input.path} is a picture. Look at it with image.look.`, isError: true };
			const newer = NEWER[extension];
			if (newer) return { output: `${input.path} is in the old .${extension} format, which wawCode cannot read. Ask the user to save it as .${newer} or PDF.`, isError: true };
			if (!isDocument(input.path)) return tool.run(input, context);
			const { absolute } = await confine(context.cwd, input.path);
			if ((await stat(absolute)).size > MAX_FILE) return { output: `${input.path} is larger than 30 MB.`, isError: true };
			let lines: string[];
			try {
				lines = (await documentText(await readFile(absolute), extension)).split('\n');
			} catch (error) {
				return { output: `${input.path} could not be read: ${(error instanceof Error ? error.message : String(error)).replace(/\.$/, '')}.`, isError: true };
			}
			return someLines(lines, input, maxOutput).trim() || 'The document has no text.';
		},
	};
}
