/** The items of one page; the first page is 1. */
export function pageItems(items, page, size) {
	const start = page * size;
	return items.slice(start, start + size);
}

export function pageCount(total, size) {
	return Math.floor(total / size);
}
