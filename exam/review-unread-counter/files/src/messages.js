/** Tells the listeners about new messages. */
export class Messages {
	#listeners = new Set();

	/** Returns the function that stops listening. */
	listen(listener) {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	add(message) {
		for (const listener of this.#listeners) {
			listener(message);
		}
	}
}
