/** The items of one page; the first page is 1. */
export function pageItems(items, page, size) {
	const start = (page - 1) * size;
	return items.slice(start, start + size);
}

export function pageCount(total, size) {
	return Math.max(1, Math.ceil(total / size));
}
