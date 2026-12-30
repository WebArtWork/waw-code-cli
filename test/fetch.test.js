import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { patientFetch } from '../dist/fetch.js';

test('the connection to a local model sends, streams, and stops', async (t) => {
	const server = createServer((req, res) => {
		let body = '';
		req.on('data', (part) => (body += part)).on('end', () => {
			res.write(`${req.method} ${body}`);
			if (req.url === '/') res.end('!');
		});
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	const url = `http://127.0.0.1:${server.address().port}`;
	assert.equal(await (await patientFetch(`${url}/`, { method: 'POST', body: 'привіт' })).text(), 'POST привіт!');
	const stop = new AbortController();
	const reader = (await patientFetch(`${url}/open`, { signal: stop.signal })).body.getReader();
	await reader.read();
	stop.abort();
	await assert.rejects(reader.read(), { name: 'AbortError' });
	await assert.rejects(patientFetch('http://127.0.0.1:1/'));
});

test('a redirect is followed like fetch does, without the credentials for another server', async (t) => {
	const start = async (answer) => {
		const server = createServer((req, res) => {
			let body = '';
			req.on('data', (part) => (body += part)).on('end', () => answer(req, res, body));
		});
		await new Promise((done) => server.listen(0, '127.0.0.1', done));
		t.after(() => (server.closeAllConnections(), server.close()));
		return `http://127.0.0.1:${server.address().port}`;
	};
	const echo = (req, res, body) => res.end(`${req.method} ${req.url} ${body} ${req.headers.authorization ?? '-'}`);
	const other = await start(echo);
	const url = await start((req, res, body) => {
		const [, status, to] = /^\/(\d+)\/(.+)$/.exec(req.url) ?? [];
		if (!status) return echo(req, res, body);
		res.writeHead(Number(status), { location: to === 'other' ? `${other}/end` : to === 'loop' ? req.url : to === 'file' ? 'file:///etc/hosts' : '/end' }).end('moved');
	});
	const post = async (path) => (await patientFetch(url + path, { method: 'POST', body: 'hi', headers: { authorization: 'Bearer x', 'content-type': 'text/plain' } })).text();
	assert.equal(await post('/307/here'), 'POST /end hi Bearer x');
	assert.equal(await post('/308/other'), 'POST /end hi -');
	assert.equal(await post('/302/here'), 'GET /end  Bearer x');
	await assert.rejects(post('/307/loop'), /Too many/);
	await assert.rejects(post('/307/file'), /not HTTP/);
	const stop = new AbortController();
	const whole = await patientFetch(url, { signal: stop.signal });
	await new Promise((done) => setTimeout(done, 100));
	stop.abort();
	await assert.rejects(whole.text(), { name: 'AbortError' });
});
