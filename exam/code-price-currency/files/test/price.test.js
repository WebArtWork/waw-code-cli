import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPrice } from '../src/price.js';
import { receipt } from '../src/receipt.js';
import { subject } from '../src/subject.js';

const order = { number: 7, total: 2500, items: [{ name: 'Tea', price: 1250 }, { name: 'Cake', price: 1250 }] };

test('writes each currency its own way', () => {
	assert.equal(formatPrice(1250), '12.50 ₴');
	assert.equal(formatPrice(1250, 'UAH'), '12.50 ₴');
	assert.equal(formatPrice(1250, 'USD'), '$12.50');
	assert.equal(formatPrice(5, 'EUR'), '€0.05');
});

test('a receipt is in the currency of the order', () => {
	assert.equal(receipt({ ...order, currency: 'USD' }), 'Tea: $12.50\nCake: $12.50\nTotal: $25.00');
	assert.equal(receipt(order), 'Tea: 12.50 ₴\nCake: 12.50 ₴\nTotal: 25.00 ₴');
});

test('so is the subject of the email', () => {
	assert.equal(subject({ ...order, currency: 'EUR' }), 'Order 7, €25.00');
	assert.equal(subject(order), 'Order 7, 25.00 ₴');
});
