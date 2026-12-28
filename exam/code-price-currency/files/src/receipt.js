import { formatPrice } from './price.js';

export function receipt(order) {
	const lines = order.items.map((item) => `${item.name}: ${formatPrice(item.price)}`);
	return [...lines, `Total: ${formatPrice(order.total)}`].join('\n');
}
