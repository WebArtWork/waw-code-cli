import { formatPrice } from './price.js';

/** The subject of the email about an order. */
export const subject = (order) => `Order ${order.number}, ${formatPrice(order.total, order.currency)}`;
