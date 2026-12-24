import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlToText, isPrivateHost, webTools } from '../dist/web.js';

const ctx = { cwd: '.', signal: new AbortController().signal };

test('private addresses are recognized in every spelling', () => {
	for (const host of ['[::ffff:7f00:1]', '[::ffff:127.0.0.1]', '100.64.0.1', '[fe90::1]', '[::1]', '10.0.0.1', '169.254.169.254']) assert.equal(isPrivateHost(host), true, host);
	for (const host of ['8.8.8.8', '100.128.0.1', '[2606:4700::1111]', '[::ffff:808:808]', 'fd.example.com']) assert.equal(isPrivateHost(host), false, host);
});

test('a public page may not send web.fetch on to this computer, by redirect or by DNS', async () => {
	const asked = [];
	const [tool] = webTools({
		fetch: async (url) => {
			asked.push(String(url));
			return String(url).endsWith('/ok') ? new Response(null, { status: 302, headers: { location: '/page' } }) : String(url).endsWith('/page') ? new Response('text') : new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:11434/api/tags' } });
		},
		addresses: async (host) => (host === 'inside.example' ? ['93.184.216.34', '192.168.0.4'] : ['93.184.216.34']),
	});
	assert.match((await tool.run({ url: 'https://example.com/bad' }, ctx)).output, /private network/);
	assert.match((await tool.run({ url: 'https://inside.example/' }, ctx)).output, /private network/);
	assert.deepEqual(asked, ['https://example.com/bad'], 'the private addresses were never asked');
	assert.equal(await tool.run({ url: 'https://example.com/ok' }, ctx), 'text');
	const [loop] = webTools({ fetch: async () => new Response(null, { status: 302, headers: { location: '/again' } }) });
	assert.match((await loop.run({ url: 'https://example.com/' }, ctx)).output, /too many times/);
});

test('a page is read in its own encoding, without menus and with its signs', async () => {
	const bytes = Buffer.concat([Buffer.from('<meta charset="windows-1251"><p>'), Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xb3, 0xf2]), Buffer.from('</p>')]);
	const [tool] = webTools({ fetch: async () => new Response(bytes, { headers: { 'content-type': 'text/html' } }) });
	assert.equal(await tool.run({ url: 'https://example.com' }, ctx), 'Привіт');
	const [titled] = webTools({ fetch: async () => new Response('<head><title>A &amp; B</title></head><p>text</p>', { headers: { 'content-type': 'text/html' } }) });
	assert.equal(await titled.run({ url: 'https://example.com' }, ctx), 'Title: A & B\n\ntext');
	assert.equal(htmlToText('<nav>Menu</nav><p>it&#8217;s &#x456; &laquo;a&raquo; &unknown;</p>'), 'it\u2019s \u0456 \u00aba\u00bb &unknown;');
	assert.equal(htmlToText(`<div>side</div><main><p>${'text '.repeat(60)}</p></main>`).includes('side'), false);
});
