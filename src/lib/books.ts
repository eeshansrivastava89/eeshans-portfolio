import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { bookId, bookSettings } from "../data/settings.ts";

const text = z.string().trim().min(1);
const number = z.string().regex(/^-?\d+$/).transform(Number);
const date = z.string().transform(s => s.replaceAll("/", "-")).pipe(z.iso.date());
const blank = z.literal("").transform(() => null);
const optional = <T extends z.ZodType>(field: T) => z.union([blank, field]).optional();
const isbn = (pattern: RegExp) => z.string()
	.transform(value => value.replace(/^="([^"]*)"$/, "$1"))
	.pipe(z.union([blank, z.string().regex(pattern)]));
const shelf = z.enum(["read", "currently-reading", "to-read"]);
const row = z.strictObject({
	"Book Id": bookId,
	Title: text,
	Author: text,
	"Exclusive Shelf": shelf,
	"My Rating": number.pipe(z.int().min(0).max(5)),
	"Average Rating": optional(z.string().regex(/^\d+(\.\d+)?$/).transform(Number).pipe(z.number().max(5))),
	ISBN: isbn(/^\d{9}[\dX]$/).optional(),
	ISBN13: isbn(/^97[89]\d{10}$/).optional(),
	"Number of Pages": optional(number.pipe(z.int().min(0).max(100000))),
	"Original Publication Year": optional(number.pipe(z.int().min(-9999).max(9999))),
	"Date Read": optional(date),
	"Date Added": optional(date),
	"Review Id": optional(bookId),
	"Review URL": optional(z.string().regex(/^https:\/\/www\.goodreads\.com\/review\/show\/[1-9]\d*\/?$/)),
});

export const libraryColumns = Object.keys(row.shape);

const count = z.int().nonnegative();
export const snapshotSchema = z.strictObject({
	fetchedAt: z.iso.datetime(),
	counts: z.strictObject({ read: count, "currently-reading": count, "to-read": count }),
	covers: z.record(bookId, z.string().regex(/^https:\/\/i\.gr-assets\.com\/|^\/covers\/[\w-]+\.jpg$/)),
	details: z.record(bookId, z.strictObject({
		review: text.optional(), spoiler: z.boolean().optional(),
		likes: count.optional(), comments: count.optional(), ratings: count.optional(),
		reads: count.optional(), format: text.optional(), publisher: text.optional(),
		editionYear: z.int().min(-9999).max(9999).optional(),
	})),
});

function toBook(record: unknown, index: number, genreById: Map<string, string>) {
	const result = row.safeParse(record);
	if (!result.success) {
		const fields = result.error.issues.map(i => i.path.join(".")).join(", ");
		throw new Error(`Invalid library record ${index + 1} (${fields})`);
	}
	const r = result.data;
	const id = r["Book Id"];
	const review = r["Review Id"];
	const url = r["Review URL"]?.replace(/\/$/, "");
	if (review && url && !url.endsWith("/" + review)) throw new Error(`Conflicting review for book ${id}`);
	const read = r["Date Read"] ?? null;
	const added = r["Date Added"] ?? null;
	const logged = read ?? added;
	return {
		id, title: r.Title, author: r.Author, shelf: r["Exclusive Shelf"],
		genre: genreById.get(id) ?? null, rating: r["My Rating"], averageRating: r["Average Rating"] ?? null,
		isbn: r.ISBN13 ?? r.ISBN ?? null,
		// Goodreads uses zero for some missing values. Preserve BCE years.
		pages: r["Number of Pages"] || null, published: r["Original Publication Year"] || null,
		read, added, year: logged ? Number(logged.slice(0, 4)) : null,
		dateKind: read ? "finished" : added ? "logged" : null,
		url: url ?? (review ? "https://www.goodreads.com/review/show/" + review : "https://www.goodreads.com/book/show/" + id),
	};
}
type Book = ReturnType<typeof toBook>;
type Counts = Record<Book["shelf"], number>;

export function parseLibrary(csv: string, expected?: Counts, overrides = bookSettings.overrides) {
	let records: unknown[];
	try {
		records = parse(csv, {
			bom: true, skip_empty_lines: true,
			columns(headers: string[]) {
				const fields = new Set(headers);
				if (headers.length !== fields.size || headers.some(h => !Object.hasOwn(row.shape, h)) ||
					Object.entries(row.shape).some(([h, schema]) => !schema.safeParse(undefined).success && !fields.has(h))) {
					throw new Error();
				}
				return headers;
			},
		});
	} catch {
		// CSV parser diagnostics may contain the raw record, including unapproved columns.
		throw new Error("Invalid CSV or unapproved library headers");
	}
	if (!csv.trim()) throw new Error("Missing library headers");
	const genreById = new Map(overrides.map(o => [o.bookId, o.genre]));
	const books = records.map((row, i) => toBook(row, i, genreById));
	if (new Set(books.map(b => b.id)).size !== books.length) throw new Error("Duplicate Book Id");
	function onShelf(key: Book["shelf"]) {
		const entries = books.filter(b => b.shelf === key);
		if (expected && entries.length !== expected[key]) throw new Error(`Shelf count mismatch for ${key}`);
		return entries;
	}
	return { read: onShelf("read"), currentlyReading: onShelf("currently-reading"), toRead: onShelf("to-read") };
}

export function recentlyFinished<T extends { read: string | null }>(books: T[]) {
	return books.filter(b => b.read).sort((a, b) => b.read!.localeCompare(a.read!));
}

export function loadLibrary(expected: Counts) {
	return parseLibrary(readFileSync("data/goodreads/library.csv", "utf8"), expected);
}

// Run once for the entire snapshot during sync. Store image bytes locally for the static build.
// ISBN requests are limited to 100 per five minutes, including misses.
export async function bookCovers(books: Book[], request = fetch) {
	const covers = new Map<string, Blob | null>();
	for (const { isbn } of books) {
		if (!isbn || covers.has(isbn)) continue;
		if (covers.size) await wait(3100);
		const response = await request(`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`, {
			signal: AbortSignal.timeout(15000),
		});
		if (response.status === 404) {
			covers.set(isbn, null);
			continue;
		}
		if (!response.ok) throw new Error(`Cover request failed (HTTP ${response.status})`);
		const image = await response.blob();
		if (!image.type.startsWith("image/") || !image.size) throw new Error("Invalid cover image");
		covers.set(isbn, image);
	}
	return books.map(({ id, title, isbn }) => {
		const image = isbn && covers.get(isbn);
		return image ? { id, image } : { id, title };
	});
}
