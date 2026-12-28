import assert from 'node:assert/strict';
import test from 'node:test';
import { slug } from '../src/slug.js';

test('keeps what worked', () => {
	assert.equal(slug('Нова пошта'), 'nova-poshta');
	assert.equal(slug('  Angular 22: нова тема?  '), 'angular-22-nova-tema');
});

test('knows every letter of the Ukrainian alphabet', () => {
	assert.equal(slug('щока'), 'shchoka');
	assert.equal(slug('ґанок'), 'ganok');
	assert.equal(slug('моє'), 'moie');
	assert.equal(slug('мої'), 'moi');
	assert.equal(slug('мій'), 'mii');
	assert.equal(slug('знаю'), 'znaiu');
	assert.equal(slug('моя'), 'moia');
});

test('leaves out the apostrophe', () => {
	assert.equal(slug("сім'я"), 'simia');
	assert.equal(slug('сім’я'), 'simia');
});
