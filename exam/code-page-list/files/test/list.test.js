import assert from 'node:assert/strict';
import test from 'node:test';
import { listView } from '../src/list.js';

const items = Array.from({ length: 25 }, (_, at) => at + 1);

test('the first page starts with the first item', () => {
	assert.deepEqual(listView(items, 1), { items: items.slice(0, 10), page: 1, pages: 3 });
});

test('the last page has the rest', () => {
	assert.deepEqual(listView(items, 3).items, [21, 22, 23, 24, 25]);
	assert.equal(listView(items.slice(0, 20), 1).pages, 2);
});

test('a page that does not exist becomes the nearest one', () => {
	assert.equal(listView(items, 9).page, 3);
	assert.equal(listView(items, 0).page, 1);
	assert.deepEqual(listView([], 1), { items: [], page: 1, pages: 1 });
});
