import { Messages } from './messages.js';

/** Counts the messages of a room that came after the page was opened. */
export class UnreadCounter {
	count = 0;
	#messages;
	#stop;

	constructor(messages = new Messages()) {
		this.#messages = messages;
	}

	open(room) {
		this.close();
		this.count = 0;
		this.#stop = this.#messages.listen((message) => {
			if ((message.room = room)) {
				this.count++;
			}
		});
	}

	close() {
		this.#stop?.();
		this.#stop = undefined;
	}
}
