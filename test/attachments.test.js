import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { MemoryProjectStore, MemorySessionStore } from '@wawjs/ai-core';
import { scriptedProvider, textStep, toolStep } from '@wawjs/ai-core/testing';
import { buildAgent } from '../dist/agent.js';
import { explainAttachments, parseAttachments } from '../dist/attachments.js';
import { documentText } from '../dist/documents.js';
import { imageTool } from '../dist/image.js';

const block = (...lines) => `<attached>\n${lines.map((l) => `- ${l}\n`).join('')}</attached>`;

/** A zip archive of text parts, enough for the document reader. */
function zip(parts) {
	const local = [];
	const central = [];
	let offset = 0;
	for (const [name, text] of Object.entries(parts)) {
		const data = deflateRawSync(Buffer.from(text));
		const head = Buffer.alloc(30);
		head.writeUInt32LE(0x04034b50, 0);
		head.writeUInt16LE(name.length, 26);
		const entry = Buffer.alloc(46);
		entry.writeUInt32LE(0x02014b50, 0);
		entry.writeUInt16LE(8, 10);
		entry.writeUInt32LE(data.length, 20);
		entry.writeUInt16LE(name.length, 28);
		entry.writeUInt32LE(offset, 42);
		local.push(head, Buffer.from(name), data);
		central.push(entry, Buffer.from(name));
		offset += 30 + name.length + data.length;
	}
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(Object.keys(parts).length, 10);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...local, ...central, end]);
}

test('only a block at the end of a message with full paths is an attachment', () => {
	const full = join(tmpdir(), 'a b.txt');
	assert.deepEqual(parseAttachments(`Look\n\n${block(`file: ${full}`)}`), [{ kind: 'file', path: full }]);
	assert.deepEqual(parseAttachments(`${block(`file: ${full}`)}\nmore text`), []);
	assert.deepEqual(parseAttachments(block('file: relative.txt')), []);
	const seen = [];
	explainAttachments({ chat: (r) => seen.push(r.messages[0].content[0].text) }).chat({ messages: [{ role: 'user', content: [{ type: 'text', text: `Hi\n\n${block(`image: ${full}`)}` }] }] });
	assert.match(seen[0], /^The user attached:\n- the picture .*image\.look.*\n\nThe user's request, about what is attached:\nHi$/);
	assert.doesNotMatch(seen[0], /<attached>/);
});

test('attaching opens exactly that folder and that file, changes still ask, also after a restart', async () => {
	const base = await mkdtemp(join(tmpdir(), 'waw-attach-'));
	try {
		for (const dir of ['work', 'shop', 'shop-secret', 'docs']) await mkdir(join(base, dir));
		await writeFile(join(base, 'shop', 'a.js'), 'let a = 1;\n');
		await writeFile(join(base, 'shop-secret', 'key.txt'), 'SECRET');
		await writeFile(join(base, 'docs', 'brief.txt'), 'the brief');
		await writeFile(join(base, 'docs', 'other.txt'), 'SECRET');
		const at = (...p) => join(base, ...p);
		const sessions = new MemorySessionStore();
		const asked = [];
		const run = async (text, steps, session) => {
			const agent = buildAgent({ provider: scriptedProvider([...steps, textStep('ok')]), sessions, projects: new MemoryProjectStore(), cwd: at('work') });
			const result = await agent.run(text, { ...(session ? { session } : {}), approve: async (r) => (asked.push(r.tool), { approved: true }) });
			return { id: result.session.id, out: Object.fromEntries(result.events.filter((e) => e.type === 'tool_result').map((e) => [e.callId, e])) };
		};
		const first = await run(`Fix it\n\n${block(`folder: ${at('shop').replace(/\\/g, '/')}`, `file: ${at('docs', 'brief.txt')}`)}`, [
			toolStep('files.list', { path: at('shop') }, 'list'),
			toolStep('files.edit', { path: at('shop', 'a.js'), oldText: '1', newText: '2' }, 'edit'),
			toolStep('shell.run', { command: `"${process.execPath}" -p "process.cwd()"`, cwd: at('shop') }, 'shell'),
			toolStep('files.read', { path: at('docs', 'brief.txt') }, 'brief'),
			toolStep('files.read', { path: 'shop/a.js' }, 'name'),
			toolStep('files.read', { path: 'a.js' }, 'inFolder'),
			toolStep('files.read', { path: 'brief.txt' }, 'fileName'),
			toolStep('files.read', { path: '../docs/other.txt' }, 'outside'),
			toolStep('project.inspect', { path: 'shop' }, 'inspect'),
			toolStep('project.inspect', { path: 'nowhere' }, 'nowhere'),
			toolStep('files.read', { path: 'shop/../docs/other.txt' }, 'nameUp'),
			toolStep('files.read', { path: at('docs', 'other.txt') }, 'other'),
			toolStep('files.read', { path: at('shop-secret', 'key.txt') }, 'sibling'),
			toolStep('files.read', { path: `${at('shop')}/../docs/other.txt` }, 'up'),
		]);
		assert.match(first.out.list.output, /^In .*shop \(put this.*\na\.js/);
		assert.equal(await readFile(at('shop', 'a.js'), 'utf8'), 'let a = 2;\n');
		assert.match(first.out.shell.output, /^Exit code 0\.\n.*shop$/);
		assert.match(first.out.brief.output, /the brief/);
		assert.match(first.out.name.output, /let a = 2/, 'the bare name of an attached folder');
		assert.match(first.out.inFolder.output, /let a = 2/, 'a path inside the only attached folder that has it');
		assert.match(first.out.fileName.output, /the brief/);
		assert.ok(!first.out.inspect.isError);
		assert.match(first.out.nowhere.output, /There is no folder nowhere/);
		for (const id of ['nameUp', 'outside', 'other', 'sibling', 'up']) assert.ok(first.out[id].isError && !first.out[id].output.includes('SECRET'), id);
		assert.deepEqual(asked, ['files.edit', 'shell.run']);

		const later = await run('And now?', [toolStep('files.read', { path: at('shop', 'a.js') }, 'again')], first.id);
		assert.match(later.out.again.output, /let a = 2/);
		const stranger = await run('Hi', [toolStep('files.read', { path: at('shop', 'a.js') }, 'no')]);
		assert.equal(stranger.out.no.isError, true, 'another session does not get it');
	} finally {
		await rm(base, { recursive: true, force: true });
	}
});

test('sheets and slides moved by the author keep their own names and order', async () => {
	const cell = (v) => `<row r="1"><c r="A1"><v>${v}</v></c></row>`;
	const rel = (id, type, target) => `<Relationship Target="${target}" Type="http://x/${type}" Id="${id}"/>`;
	const xlsx = zip({
		'xl/workbook.xml': '<sheets><sheet name="March" sheetId="2" r:id="rId2"/><sheet r:id="rId9" sheetId="3" name="Chart"/><sheet name="January" sheetId="1" r:id="rId1"/></sheets>',
		'xl/_rels/workbook.xml.rels': rel('rId1', 'worksheet', 'worksheets/sheet1.xml') + rel('rId2', 'worksheet', '/xl/worksheets/sheet2.xml') + rel('rId9', 'chartsheet', 'chartsheets/sheet1.xml'),
		'xl/worksheets/sheet1.xml': cell(1),
		'xl/worksheets/sheet2.xml': cell(3),
		'xl/chartsheets/sheet1.xml': '<chartsheet/>',
	});
	assert.equal(await documentText(xlsx, 'xlsx'), '## Sheet March\n3\n\n## Sheet Chart\n(no cells)\n\n## Sheet January\n1');
	const unlinked = zip({ 'xl/workbook.xml': '<sheets><sheet name="March" sheetId="2"/></sheets>', 'xl/worksheets/sheet1.xml': cell(1) });
	assert.equal(await documentText(unlinked, 'xlsx'), '## Sheet 1\n1', 'without the links no name is guessed');
	const slide = (t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`;
	const pptx = zip({
		'ppt/presentation.xml': '<p:sldIdLst><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst>',
		'ppt/_rels/presentation.xml.rels': rel('rId2', 'slide', 'slides/slide1.xml') + rel('rId3', 'slide', 'slides/slide2.xml'),
		'ppt/slides/slide1.xml': slide('last'),
		'ppt/slides/slide2.xml': slide('first'),
	});
	assert.equal(await documentText(pptx, 'pptx'), '## Slide 1\nfirst\n\n## Slide 2\nlast');
});

test('documents are read as text', async () => {
	const docx = zip({ 'word/document.xml': '<w:body><w:p><w:r><w:t>Ціна &amp; строк</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:t>A</w:t></w:p></w:tc><w:tc><w:p><w:t>B</w:t></w:p></w:tc></w:tr></w:tbl></w:body>' });
	assert.equal(await documentText(docx, 'docx'), 'Ціна & строк\nA\tB');
	const xlsx = zip({
		'xl/workbook.xml': '<sheets><sheet name="Prices" sheetId="1" r:id="rId1"/></sheets>',
		'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
		'xl/sharedStrings.xml': '<sst><si><t>Tea</t></si></sst>',
		'xl/worksheets/sheet1.xml': '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"/><c r="C1"><v>12.5</v></c></row>',
	});
	assert.equal(await documentText(xlsx, 'xlsx'), '## Sheet Prices\nTea\t\t12.5');
	const slide = (t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`;
	assert.equal(await documentText(zip({ 'ppt/slides/slide10.xml': slide('ten'), 'ppt/slides/slide2.xml': slide('two') }), 'pptx'), '## Slide 1\ntwo\n\n## Slide 2\nten');
	await assert.rejects(documentText(Buffer.from('nope'), 'docx'), /not a valid document/);
});

test('OpenDocument, RTF and PDF are read as text', async () => {
	const odt = zip({ 'content.xml': '<office:body><office:text><text:h>Назва</text:h>\n <text:p>a<text:s text:c="2"/>b &amp; c</text:p></office:text></office:body>' });
	assert.equal(await documentText(odt, 'odt'), 'Назва\na  b & c');
	const ods = zip({ 'content.xml': '<office:body><table:table table:name="Ціни"><table:table-row><table:table-cell><text:p>Чай</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell><text:p>12</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16000"/></table:table-row></table:table></office:body>' });
	assert.equal(await documentText(ods, 'ods'), '## Ціни\nЧай\t\t\t12');
	const cell = (v, more = '') => `<table:table-cell${more}><text:p>${v}</text:p></table:table-cell>`;
	const sheet = (rows) => documentText(zip({ 'content.xml': `<office:body><table:table table:name="S">${rows}</table:table></office:body>` }), 'ods');
	const times = (n) => ` table:number-columns-repeated="${n}"`;
	assert.equal(await sheet(`<table:table-row>${cell(10, times(3))}${cell(20)}</table:table-row>`), '## S\n10\t10\t10\t20', 'equal neighbours keep the columns after them');
	assert.equal(await sheet(`<table:table-row>${cell('a')}<table:table-cell${times(60)}/>${cell('b')}</table:table-row>`), `## S\na${'\t'.repeat(61)}b`);
	assert.equal(await sheet(`<table:table-row>${cell('merged')}<table:covered-table-cell${times(2)}/>${cell('b')}</table:table-row>`), '## S\nmerged\t\t\tb');
	assert.equal(await sheet(`<table:table-row table:number-rows-repeated="2">${cell(7)}</table:table-row><table:table-row>${cell(8)}</table:table-row><table:table-row table:number-rows-repeated="1048000"><table:table-cell${times(16384)}/></table:table-row>`), '## S\n7\n7\n8');
	const full = await sheet(`<table:table-row table:number-rows-repeated="1048576">${cell(0, times(16384))}</table:table-row>`);
	assert.ok(full.length < 1_100_000);
	assert.match(full, /\(the same \d+ more times\)/);
	const rtf = String.raw`{\rtf1\ansi\ansicpg1251{\fonttbl{\f0 Arial;}}{\*\generator X;}\f0 \'cf\'f0\'e8\'e2\'b3\'f2\par \u1062?\u1110?\u1085?\u1072? \{5\}}`;
	assert.equal(await documentText(Buffer.from(rtf, 'latin1'), 'rtf'), 'Привіт\nЦіна {5}');
	const page = (content) => {
		const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${content.length}>>stream\n${content}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
		let out = '%PDF-1.4\n';
		const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return start; });
		const xref = out.length;
		return Buffer.from(`${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
	};
	assert.equal(await documentText(page('BT /F1 12 Tf 20 200 Td (Total 42) Tj ET'), 'pdf'), '## Page 1\nTotal 42');
	await assert.rejects(documentText(page(''), 'pdf'), /probably a scan/);
	await assert.rejects(documentText(Buffer.from('nope'), 'pdf'));
});

test('image.look sends the picture and the session model to a model that sees', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'waw-image-'));
	try {
		await writeFile(join(dir, 'shot.PNG'), 'png');
		await writeFile(join(dir, 'a.txt'), 'x');
		const calls = [];
		const tool = imageTool('ollama', () => ({ model: 'm1', text: 'Which port?' }), async (look) => (calls.push(look), 'A red button.'));
		const ctx = { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: dir };
		assert.equal(await tool.run({ path: 'shot.PNG', question: 'What color?' }, ctx), 'A red button.');
		assert.deepEqual([calls[0].image, calls[0].mime, calls[0].model, calls[0].question], [Buffer.from('png').toString('base64'), 'image/png', 'm1', 'What color?']);
		await tool.run({ path: 'shot.PNG' }, ctx);
		assert.equal(calls[1].question, 'Which port?', 'without a question the message counts');
		assert.equal((await tool.run({ path: 'a.txt' }, ctx)).isError, true);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a local model gets the rules apart from the question, so it does not take them for what is written', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'waw-image-'));
	const real = globalThis.fetch;
	let sent;
	try {
		await writeFile(join(dir, 'a.png'), 'picture');
		globalThis.fetch = async (url, init) => {
			if (String(url).endsWith('/api/chat')) sent = JSON.parse(init.body);
			const body = String(url).endsWith('/api/show') ? { capabilities: ['vision'] } : { models: [], message: { content: 'Hana' }, done_reason: 'length' };
			return new Response(JSON.stringify(body));
		};
		const tool = imageTool('ollama', () => ({ model: 'm1', text: 'Write what is written here' }));
		const answer = await tool.run({ path: 'a.png' }, { sessionId: 's', callId: 'c', cwd: dir, signal: AbortSignal.timeout(5000) });
		assert.match(answer, /^Hana\n\(The answer was cut off/);
		assert.deepEqual(sent.messages.map((m) => m.role), ['system', 'user']);
		assert.equal(sent.messages[1].content, 'Write what is written here');
	} finally {
		globalThis.fetch = real;
		await rm(dir, { recursive: true, force: true });
	}
});

test('a picture goes to Claude with the sign-in of the chat, not only with a key', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'waw-image-'));
	const real = globalThis.fetch;
	const names = Object.keys(process.env).filter((name) => name.startsWith('ANTHROPIC_'));
	const saved = Object.fromEntries([...names, 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_CONFIG_DIR'].map((name) => [name, process.env[name]]));
	const sent = [];
	try {
		for (const name of names) delete process.env[name];
		process.env.ANTHROPIC_CONFIG_DIR = join(dir, 'none');
		await writeFile(join(dir, 'a.png'), 'picture');
		globalThis.fetch = async (url, init) => {
			sent.push({ headers: new Headers(init.headers), body: JSON.parse(init.body) });
			return new Response(JSON.stringify({ content: [{ type: 'text', text: 'A red button.' }] }), { headers: { 'content-type': 'application/json' } });
		};
		const run = (model) => imageTool('anthropic', () => ({ model })).run({ path: 'a.png' }, { sessionId: 's', callId: 'c', cwd: dir, signal: AbortSignal.timeout(5000) });
		const refused = await run('claude-x');
		assert.equal(refused.isError, true);
		assert.match(refused.output, /ANTHROPIC_API_KEY.*ant auth login.*=ollama\.$/);
		assert.equal(sent.length, 0);

		process.env.ANTHROPIC_AUTH_TOKEN = 'test-token';
		assert.equal(await run('claude-x'), 'A red button.');
		assert.equal(sent[0].headers.get('authorization'), 'Bearer test-token');
		assert.equal(sent[0].body.model, 'claude-x');
		assert.equal(sent[0].body.messages[0].content[0].source.data, Buffer.from('picture').toString('base64'));
		await run(undefined);
		assert.match(sent[1].body.model, /^claude-/, 'without a model of the session the default one looks');

		// A profile, as "ant auth login" leaves it.
		delete process.env.ANTHROPIC_AUTH_TOKEN;
		const config = join(dir, 'config');
		await mkdir(join(config, 'configs'), { recursive: true });
		await writeFile(join(config, 'saved.json'), JSON.stringify({ version: '1.0', access_token: 'profile-token', expires_at: Math.floor(Date.now() / 1000) + 3600 }), { mode: 0o600 });
		await writeFile(join(config, 'configs', 'default.json'), JSON.stringify({ version: '1.0', authentication: { type: 'user_oauth', credentials_path: join(config, 'saved.json') } }));
		process.env.ANTHROPIC_CONFIG_DIR = config;
		assert.equal(await run('claude-x'), 'A red button.');
		assert.equal(sent[2].headers.get('authorization'), 'Bearer profile-token');
	} finally {
		globalThis.fetch = real;
		for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
		await rm(dir, { recursive: true, force: true });
	}
});
