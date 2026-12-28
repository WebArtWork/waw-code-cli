/** Prices are whole cents, so that no fraction is lost. A discount is in percent of the whole sum. */
export function cartTotal(items, discount = 0) {
	let sum = 0;
	for (const item of items) {
		sum += item.price * item.quantity;
	}
	return Math.round((sum * (100 - discount)) / 100);
}
