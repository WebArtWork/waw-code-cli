import assert from 'node:assert/strict';
import test from 'node:test';
import { cartTotal } from '../src/cart.js';

const items = [{ price: 1999, quantity: 2 }, { price: 550, quantity: 1 }];

test('adds up the items', () => {
	assert.equal(cartTotal(items), 4548);
	assert.equal(cartTotal([]), 0);
});

test('takes the discount off the whole sum, rounded to a cent', () => {
	assert.equal(cartTotal(items, 10), 4093);
	assert.equal(cartTotal(items, 100), 0);
	assert.equal(cartTotal([{ price: 333, quantity: 1 }], 50), 167);
});
