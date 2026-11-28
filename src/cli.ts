#!/usr/bin/env node
/**
 * The command: no argument starts the chat, a task as arguments runs it once, --serve starts the
 * HTTP API for apps.
 */
import { createInterface } from 'node:readline/promises';
import type { ApprovalRequest, SetupIO } from 'ai-core';
import { buildAgent, config } from './agent.js';

const HELP = `${config.name}: ${config.description}

Usage:
  ${config.name}                 chat in the terminal
  ${config.name} <task...>       run one task and print the answer
  ${config.name} --serve [port]  start the HTTP API for apps (this computer only)
  ${config.name} --setup         set up the model provider again
  ${config.name} --help | --version

Work in the folder you start it in. Claude needs ANTHROPIC_API_KEY (or "ant auth login").
Environment: WAW_CODE_PROVIDER=ollama for a local model, WAW_CODE_MODEL to pick the model.`;

async function ask(question: string): Promise<string> {
	if (!process.stdin.isTTY) return '';
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	try {
		return (await rl.question(question)).trim().toLowerCase();
	} finally {
		rl.close();
	}
}

const setupIO: SetupIO = {
	confirm: async (question) => ['y', 'yes'].includes(await ask(`${question} [y/N] `)),
	info: (message) => console.log(message),
	progress: (label, percent) => process.stdout.write(`\r${label}: ${percent.toFixed(1)}%${percent >= 100 ? '\n' : ''}`),
};

async function main(args: string[]): Promise<void> {
	if (args.includes('--help') || args.includes('-h')) return void console.log(HELP);
	if (args.includes('--version') || args.includes('-v')) return void console.log(config.version);

	const agent = buildAgent();
	if (args[0] === '--setup' || args.length === 0 || args[0] === '--serve') await agent.provider.setup?.(setupIO);
	if (args[0] === '--setup') return void console.log('Ready.');

	if (args[0] === '--serve') {
		const server = await agent.serve({ port: args[1] ? Number(args[1]) : 0 });
		console.log(`${config.name} API: ${server.url}\nToken: ${server.token}\nPress Ctrl+C to stop.`);
		process.on('SIGINT', () => void server.close().then(() => process.exit(0)));
		return;
	}

	if (args.length === 0) return agent.chat();

	const approve = async (request: ApprovalRequest) => {
		const answer = await ask(`${request.summary}\napprove? [y/N] `);
		return { approved: answer === 'y' || answer === 'yes' };
	};
	const result = await agent.run(args.join(' '), { approve });
	if (result.text) console.log(result.text);
	if (result.stopReason === 'error') {
		const error = result.events.find((e) => e.type === 'error');
		console.error(error && 'message' in error ? error.message : 'The task failed.');
		process.exitCode = 1;
	}
}

main(process.argv.slice(2)).catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
