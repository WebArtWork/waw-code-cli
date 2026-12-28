/**
 * The command line, read from flags and environment variables. The flags are the same for every agent
 * built from the starter, so tools such as `ai-server` can start any of them the same way:
 *
 *   <agent> --serve --port 53011 --home /var/lib/ai/<agent> --workspaces /srv/ai/<agent>
 */
import os from 'node:os';
import { join, resolve } from 'node:path';
import { config } from './config.js';
import { isClaudeModel } from './models.js';

export type Mode = 'chat' | 'task' | 'serve' | 'setup' | 'sessions' | 'projects' | 'new-token' | 'exam' | 'help' | 'version';

export interface CliOptions {
	mode: Mode;
	/** The task text in task mode. */
	task: string;
	/** The agent's data folder: sessions, projects and the API token. */
	home: string;
	/** The root of project folders; projects then get a folder each. */
	workspaces?: string;
	port: number;
	/** Every origin the API answers in a browser: the config's plus --cors and the environment. */
	corsOrigins: string[];
	/** The API token file; <PREFIX>_TOKEN replaces the file's token. */
	tokenFile: string;
	token?: string;
	/** The local model; without one a downloaded waw LLM is used. */
	model?: string;
	/** Things to tell the person at the start. */
	notes: string[];
	/** Continue this session (chat). */
	resume?: string;
	/** Work in this project, by id or name (chat, task). */
	project?: string;
	/** The exam: another folder of tasks, how often each runs, and whether the model gets the notes about its weaknesses. */
	exam: { folder?: string; runs: number; notes: boolean };
	/** Skip the provider setup (services, where nobody can answer its questions). */
	setup: boolean;
}

export class UsageError extends Error {}

const VALUE_FLAGS = new Set(['--port', '--home', '--workspaces', '--cors', '--token-file', '--resume', '--project', '--runs']);
const MODE_FLAGS: Record<string, Mode> = {
	'--serve': 'serve',
	'--setup': 'setup',
	'--sessions': 'sessions',
	'--projects': 'projects',
	'--new-token': 'new-token',
	'--exam': 'exam',
	'--help': 'help',
	'-h': 'help',
	'--version': 'version',
	'-v': 'version',
};

const list = (value: string | undefined) =>
	(value ?? '')
		.split(',')
		.map((origin) => origin.trim().replace(/\/+$/, ''))
		.filter(Boolean);

export function parseOptions(args: string[], env: NodeJS.ProcessEnv = process.env): CliOptions {
	const variable = (name: string) => env[`${config.envPrefix}_${name}`] || undefined;
	const values: Record<string, string> = {};
	const words: string[] = [];
	let mode: Mode | undefined;
	let setup = true;
	let examNotes = true;
	let examFolder: string | undefined;

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		const [flag, inline] = arg.startsWith('--') && arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
		if (flag === '--no-setup') {
			setup = false;
		} else if (flag === '--no-notes') {
			examNotes = false;
		} else if (MODE_FLAGS[flag]) {
			if (mode && mode !== MODE_FLAGS[flag]) throw new UsageError(`${flag} cannot be combined with --${mode}.`);
			mode = MODE_FLAGS[flag];
			// The 0.x form `--serve 53011` still works.
			if (flag === '--serve' && /^\d+$/.test(args[i + 1] ?? '')) values['--port'] = args[++i];
			if (flag === '--exam') examFolder = inline ?? (args[i + 1] && !args[i + 1].startsWith('-') ? args[++i] : undefined);
		} else if (VALUE_FLAGS.has(flag)) {
			const value = inline ?? args[++i];
			if (value === undefined || value.startsWith('--') || (!value.trim() && flag !== '--cors')) throw new UsageError(`${flag} needs a value.`);
			values[flag] = value;
		} else if (arg.startsWith('-') && words.length === 0) {
			throw new UsageError(`Unknown option ${arg}. Try --help.`);
		} else {
			words.push(arg);
		}
	}

	if (words.length && !words.join('').trim()) throw new UsageError('The task is empty. Write it in quotes: waw-code "fix the failing test".');
	if (words.length && mode) throw new UsageError(`--${mode} takes no task text.`);
	if (mode !== 'exam' && (!examNotes || values['--runs'] !== undefined)) throw new UsageError('--runs and --no-notes belong to --exam.');
	const runs = Number(values['--runs'] ?? 3);
	if (!Number.isInteger(runs) || runs < 1 || runs > 50) throw new UsageError('--runs must be a number from 1 to 50.');
	const home = resolve(values['--home'] ?? variable('HOME') ?? join(os.homedir(), `.${config.name}`));
	const workspaces = values['--workspaces'] ?? variable('WORKSPACES');
	const port = Number(values['--port'] ?? variable('PORT') ?? config.port);
	if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port must be a number from 0 to 65535.');
	// Claude by API key was here before 0.6. An installation that still has those settings starts, with a local model.
	const provider = variable('PROVIDER')?.toLowerCase();
	if (provider && provider !== 'ollama' && provider !== 'anthropic') throw new UsageError(`${config.envPrefix}_PROVIDER can only be ollama.`);
	const model = variable('MODEL');
	const notes = provider === 'anthropic' || isClaudeModel(model) ? ['wawCode runs on local models only now and does not use an Anthropic API key. For Claude with your subscription, add a Claude account to your wawCode device.'] : [];

	return {
		mode: mode ?? (words.length ? 'task' : 'chat'),
		task: words.join(' '),
		home,
		...(workspaces ? { workspaces: resolve(workspaces) } : {}),
		port,
		corsOrigins: [...new Set([...config.corsOrigins, ...list(variable('CORS_ORIGINS')), ...list(values['--cors'])])],
		tokenFile: resolve(values['--token-file'] ?? join(home, 'token')),
		...(variable('TOKEN') ? { token: variable('TOKEN') } : {}),
		...(model && !isClaudeModel(model) ? { model } : {}),
		notes,
		...(values['--resume'] ? { resume: values['--resume'] } : {}),
		...(values['--project'] ? { project: values['--project'] } : {}),
		exam: { ...(examFolder ? { folder: resolve(examFolder) } : {}), runs, notes: examNotes },
		setup,
	};
}

export const HELP = `${config.name}: ${config.description}

Usage:
  ${config.name}                       chat in the terminal (/help lists the chat commands)
  ${config.name} <task...>             run one task and print the answer
  ${config.name} --serve [--port N]    start the HTTP API for apps (this computer only, port ${config.port})
  ${config.name} --sessions            list sessions
  ${config.name} --projects            list projects
  ${config.name} --setup               set up the model provider again
  ${config.name} --new-token           replace the API token apps use
  ${config.name} --exam [folder]       run the exam tasks with the local model and compare with the last time
  ${config.name} --help | --version

Options:
  --resume <id>          continue a session in the chat
  --project <id|name>    work in a project (chat and tasks)
  --home <folder>        data folder for sessions, projects and the token (default ~/.${config.name})
  --workspaces <folder>  give every project a folder under this root and work there (servers)
  --cors <origins>       more web app origins for --serve, comma separated
  --token-file <file>    where the API token is kept (default <home>/token)
  --runs <n>             how often --exam runs each task (default 3)
  --no-notes             --exam without the notes about the model's weaknesses
  --no-setup             skip the provider setup (for services)

Environment: ${config.envPrefix}_MODEL (a model of Ollama), ${config.envPrefix}_PORT,
${config.envPrefix}_HOME, ${config.envPrefix}_WORKSPACES, ${config.envPrefix}_CORS_ORIGINS, ${config.envPrefix}_TOKEN.
The model runs on this computer through Ollama; no API key is needed.`;
