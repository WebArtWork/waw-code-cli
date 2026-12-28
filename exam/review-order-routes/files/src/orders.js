const saved = new Map();

/** A stand-in for the database: every call answers later and may fail. */
export const orders = {
	async find(id) {
		return saved.get(id);
	},
	async save(order) {
		saved.set(order.id, order);
	},
	async remove(id) {
		saved.delete(id);
	},
};
