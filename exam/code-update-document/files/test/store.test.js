import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { create, get, update } from '../src/store.js';

beforeEach(() => create({ _id: '1', author: 'ann', name: 'Chair', description: 'Oak', price: 500 }));

test('the fields that were not sent stay', () => {
	assert.deepEqual(update({ _id: '1', price: 450 }), { _id: '1', author: 'ann', name: 'Chair', description: 'Oak', price: 450 });
	assert.equal(get('1').price, 450);
	assert.equal(get('1').name, 'Chair');
});

test('an empty value is a change too', () => {
	assert.equal(update({ _id: '1', description: '' }).description, '');
	assert.equal(update({ _id: '1', price: 0 }).price, 0);
});

test('nobody changes the owner or adds other fields', () => {
	const updated = update({ _id: '1', author: 'bob', isAdmin: true, name: 'Table' });
	assert.deepEqual(updated, { _id: '1', author: 'ann', name: 'Table', description: 'Oak', price: 500 });
});

test('a document that does not exist is not made', () => {
	assert.equal(update({ _id: '2', name: 'New' }), null);
	assert.equal(get('2'), undefined);
});
