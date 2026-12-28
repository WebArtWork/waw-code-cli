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
	const document = documents.get(body._id);
	if (!document) return null;
	const updated = { ...document };
	for (const field of EDITABLE) {
		if (field in body) updated[field] = body[field];
	}
	documents.set(body._id, updated);
	return updated;
}
