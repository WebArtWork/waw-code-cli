/** The SDK says a missing key in its own terms; a person who starts wawCode for the first time needs the two ways on. */
export function explainKey(error: unknown): unknown {
	return error instanceof Error && /Could not resolve authentication method/.test(error.message)
		? new Error('Claude needs a key on this computer: set ANTHROPIC_API_KEY (from https://platform.claude.com) or run "ant auth login". To use a free local model through Ollama instead, set WAW_CODE_PROVIDER=ollama.')
		: error;
}
