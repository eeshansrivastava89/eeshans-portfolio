import snapshot from "../../data/goodreads/snapshot.json" with { type: "json" };
import { bookSettings, site } from "./settings";
import { loadLibrary, recentlyFinished, snapshotSchema } from "../lib/books";

const { fetchedAt, counts, covers, details } = snapshotSchema.parse(snapshot);

const genres = new Map(bookSettings.genres.map(g => [g.key, g]));
const shelves = loadLibrary(counts);
function prepare(books: typeof shelves.read) {
	return books.map(b => ({
		...b, ...details[b.id], key: "book-" + b.id, cover: covers[b.id],
		short: b.title.replace(/\s*\(.*?\)\s*$/, "").split(/:\s/)[0],
		category: b.genre ? genres.get(b.genre) : undefined,
	}));
}

export const read = prepare(shelves.read);
export const current = prepare(shelves.currentlyReading);
export const queue = prepare(shelves.toRead);
export const finished = recentlyFinished(read);
export const feature = current.length ? current : finished.slice(0, 1);
export const featureLabel = current.length ? site.bookHeadings.current : site.bookHeadings.last;
export const asOf = new Date(fetchedAt);
export type Book = typeof read[number];

export function genreOptions(books: Book[]) {
	const options = bookSettings.genres.map(({ key, label, hue }) => ({
		value: key, label, color: `oklch(52% .13 ${hue})`, count: books.filter(b => b.genre === key).length,
	})).filter(o => o.count).sort((a, b) => b.count - a.count);
	return [{ value: "", label: "All", count: books.length }, ...options];
}
