import assert from 'node:assert/strict';
import test from 'node:test';
import { toolsFor } from '../dist/tools.js';

const names = (tools) => tools.map((t) => t.name);

test('a local model gets no GitHub tools, so its prompt stays small', () => {
	const local = names(toolsFor('ollama', {}));
	assert.ok(local.includes('files.read') && local.includes('shell.run') && local.includes('projects.status'));
	assert.equal(local.some((n) => n.startsWith('github.')), false);
});

test('Claude keeps every tool', () => {
	assert.ok(names(toolsFor('anthropic', {})).includes('github.runs'));
});

test('WAW_CODE_TOOLS=github gives a local model the GitHub tools back', () => {
	assert.ok(names(toolsFor('ollama', { WAW_CODE_TOOLS: 'github' })).includes('github.runs'));
});
