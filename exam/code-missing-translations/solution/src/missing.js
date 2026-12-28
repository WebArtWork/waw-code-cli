export function missingKeys(source, translation, prefix = '') {
	return Object.entries(source)
		.flatMap(([key, value]) => {
			const translated = translation?.[key];
			if (value && typeof value === 'object') return missingKeys(value, translated, `${prefix}${key}.`);
			return translated ? [] : [prefix + key];
		})
		.sort();
}
