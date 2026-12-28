/** The fields a person may change. */
export const EDITABLE = ['name', 'description', 'price'];

const documents = new Map();

export function create(document) {
	documents.set(document._id, document);
	return document;
}

export const get = (id) => documents.get(id);

/** Answers with the updated document, or with null when there is none. */
export function update(body) {
	if (!documents.has(body._id)) return null;
	documents.set(body._id, body);
	return body;
}
