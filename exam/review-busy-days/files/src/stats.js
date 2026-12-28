/** How many orders each day of the week had; the first one is Monday. */
export function ordersByDay(orders) {
	const days = [0, 0, 0, 0, 0, 0, 0];
	for (const order of orders) {
		days[(order.date.getDay() + 6) % 7]++;
	}
	return days;
}

const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The day with the most orders, or undefined when there are no orders. */
export function busiestDay(orders) {
	const days = ordersByDay(orders);
	let best = 0;
	for (let day = 1; day < days.length - 1; day++) {
		if (days[day] > days[best]) {
			best = day;
		}
	}
	return days[best] ? NAMES[best] : undefined;
}
