import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { missingKeys } from '../src/missing.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/${name}.json`, import.meta.url), 'utf8'));

test('finds the text that is not translated yet', () => {
	assert.deepEqual(missingKeys(read('en'), read('ua')), ['menu.news']);
	assert.deepEqual(missingKeys(read('en'), read('en')), []);
});

test('nested, empty and missing groups, in order', () => {
	const source = { z: 'Z', a: { b: { d: 'D', c: 'C' } }, e: 'E' };
	assert.deepEqual(missingKeys(source, {}), ['a.b.c', 'a.b.d', 'e', 'z']);
	assert.deepEqual(missingKeys(source, { z: '', e: 'Є', a: { b: { c: 'Ц' } } }), ['a.b.d', 'z']);
});

test('extra keys of the translation do not matter', () => {
	assert.deepEqual(missingKeys({ a: 'A' }, { a: 'А', old: 'Старе' }), []);
});
