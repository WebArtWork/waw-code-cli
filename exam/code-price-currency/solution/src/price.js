const SIGNS = { USD: '$', EUR: '€' };

export function formatPrice(cents, currency = 'UAH') {
	const amount = (cents / 100).toFixed(2);
	return SIGNS[currency] ? `${SIGNS[currency]}${amount}` : `${amount} ₴`;
}
