import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { CliOptions } from './options.js';

/** The API token: from the environment, else from the token file, else a new one saved there (owner only). */
export async function loadToken(options: Pick<CliOptions, 'token' | 'tokenFile'>, renew = false): Promise<string> {
	if (options.token && !renew) return options.token;
	if (!renew) {
		try {
			const saved = (await readFile(options.tokenFile, 'utf8')).trim();
			if (saved.length >= 32) return saved;
		} catch {
			// No token yet: make one below.
		}
	}
	const token = randomBytes(32).toString('base64url');
	await mkdir(dirname(options.tokenFile), { recursive: true });
	await writeFile(options.tokenFile, `${token}\n`, { mode: 0o600 });
	await chmod(options.tokenFile, 0o600).catch(() => undefined);
	return token;
}
