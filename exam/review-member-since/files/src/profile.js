import { cleanName } from './names.js';
import { formatDate } from './dates.js';

/** What the profile page shows. */
export function profileView(user) {
	return {
		name: cleanName(user.name),
		email: user.email,
	};
}

/** The line under a comment. */
export function commentLine(comment) {
	return `${cleanName(comment.author)}, ${formatDate(comment.createdAt)}`;
}

/** The title of the page. */
export function pageTitle(user) {
	return `${cleanName(user.name)} | Profile`;
}

/** "Member since 2026-12-28", or an empty text for an account without a date. */
export function memberSince(user) {
	const date = formatDate(user.createdAt);

	return date ? `Member since ${date}` : '';
}
