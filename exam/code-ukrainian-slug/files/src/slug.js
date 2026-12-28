const LETTERS = {
	а: 'a', б: 'b', в: 'v', г: 'h', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'y', і: 'i', к: 'k', л: 'l', м: 'm', н: 'n',
	о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', ь: '',
};

/** The address of a page: "Нова пошта" gives "nova-poshta". */
export function slug(title) {
	return [...title.toLowerCase()]
		.map((letter) => LETTERS[letter] ?? letter)
		.join('')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}
