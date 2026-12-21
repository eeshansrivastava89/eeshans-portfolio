export function shelfTotals(books: { pages: number | null }[]) {
	const pages = books.reduce((total, b) => total + (b.pages ?? 0), 0);
	return { books: books.length, pages, missingPages: books.filter(b => !b.pages).length };
}
