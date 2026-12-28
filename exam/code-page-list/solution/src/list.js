import { pageCount, pageItems } from './pages.js';

/** What the list component shows. A page that does not exist becomes the nearest one. */
export function listView(items, page, size = 10) {
	const pages = pageCount(items.length, size);
	const current = Math.max(1, Math.min(page, pages));
	return { items: pageItems(items, current, size), page: current, pages };
}
