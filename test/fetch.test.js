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
