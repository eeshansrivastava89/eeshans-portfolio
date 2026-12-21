import test from "node:test";
import assert from "node:assert/strict";
import { parseLibrary, recentlyFinished, bookCovers } from "../src/lib/books.ts";
import { shelfTotals } from "../src/lib/shelf.ts";

const bookId = "123", genre = "F";
const headers = "Book Id,Title,Author,Exclusive Shelf,My Rating,Average Rating,ISBN,ISBN13,Number of Pages,Original Publication Year,Date Read,Date Added,Review Id,Review URL";
const example = [bookId, '"Title, revised"', "Author", "read", "4", "4.25", '"=""012345678X"""',
	'"=""9781234567890"""', "321", "-350", "2024/02/29", "2023-12-31", "345", ""];
const csv = (...rows) => [headers, ...rows.map(r => r.join(","))].join("\r\n");
const read = changes => parseLibrary(csv(Object.assign([...example], changes)), undefined, [{bookId, genre}]).read[0];

test("quoted ISBNs, Book Id overrides, review URLs, BCE years and leap dates survive CSV", () => {
	const b = read({});
	assert.equal(b.title, "Title, revised");
	assert.equal(b.genre, genre);
	assert.equal(b.isbn, "9781234567890");
	assert.equal(read({ 7: '"="""""' }).isbn, "012345678X");
	assert.equal(b.published, -350);
	assert.equal(b.year, 2024);
	assert.equal(b.dateKind, "finished");
	assert.equal(b.read, "2024-02-29");
	assert.equal(b.url, "https://www.goodreads.com/review/show/345");
	assert.equal(read({ 12: "", 13: b.url }).url, b.url);
});

test("unknown books preserve missing fields, use added dates honestly and never invent a review", () => {
	const b = read({ 0: "999999999999", 6: "", 7: "", 8: "0", 9: "", 10: "", 12: "" });
	assert.equal(b.genre, null);
	assert.equal(b.isbn, null);
	assert.equal(b.published, null);
	assert.equal(b.pages, null);
	assert.equal(b.dateKind, "logged");
	assert.equal(b.year, 2023);
	assert.equal(b.url, "https://www.goodreads.com/book/show/999999999999");
	assert.equal(read({ 10: "", 11: "" }).year, null);
	assert.equal(read({ 10: "", 11: "" }).dateKind, null);
	assert.deepEqual(shelfTotals([b, read({})]), { books: 2, pages: 321, missingPages: 1 });
});

test("shelf counts reconcile independently, including empty shelves", () => {
	const counts = { read: 1, "currently-reading": 0, "to-read": 1 };
	const input = csv(example, Object.assign([...example], { 0: "99999999999", 3: "to-read", 10: "", 12: "" }));
	const s = parseLibrary("\ufeff" + input, counts);
	assert.equal(s.currentlyReading.length, 0);
	assert.equal(s.toRead.length, 1);
	assert.throws(() => parseLibrary(input, { ...counts, read: 2 }), /count mismatch/);
	assert.deepEqual(parseLibrary(headers), { read: [], currentlyReading: [], toRead: [] });
	assert.deepEqual(shelfTotals([]), { books: 0, pages: 0, missingPages: 0 });
});

test("malformed, duplicate, extra and sensitive fields cannot enter the public dataset", () => {
	for (const bad of ["", "Book Id", headers + ",Author", headers + ",Private Notes", headers + ",My Review",
		headers + ",Unused", headers + '\n1,"broken', csv(example, example)]) {
		assert.throws(() => parseLibrary(bad));
	}
	for (const patch of [
		{ 0: "0" }, { 1: " " }, { 3: "private" }, { 4: "6" }, { 5: "-1" }, { 6: "012X" },
		{ 7: '"=""x"""' }, { 8: "-1" }, { 8: "100001" }, { 10: "2023/02/29" }, { 11: "2025-12-32" },
		{ 13: "https://www.goodreads.com/review/show/888" }, { 13: "https://example.org/345" },
	]) assert.throws(() => read(patch));
});

test("cover sync deduplicates, distinguishes missing art and surfaces throttling or invalid responses", async () => {
	const book = read({});
	const noISBN = read({ 0: "123456789", 6: "", 7: "" });
	const calls = [];
	const results = await bookCovers([noISBN, book, book], async url => {
		calls.push(url);
		return new Response(null, { status: 404 });
	});
	assert.deepEqual(calls, ["https://covers.openlibrary.org/b/isbn/9781234567890-M.jpg?default=false"]);
	assert.deepEqual(results[0], { id: noISBN.id, title: noISBN.title });
	assert.equal(results[1].title, book.title);
	const [cover] = await bookCovers([book], async () => new Response(new Blob(["bytes"], { type: "image/jpeg" })));
	assert.equal(cover.image.size, 5);
	for (const status of [403, 429, 500]) {
		await assert.rejects(bookCovers([book], async () => new Response(null, { status })), /Cover request failed/);
	}
	await assert.rejects(bookCovers([book], async () => new Response("invalid")), /Invalid cover/);
});

test("recent finishes use dates regardless of export order and exclude logged-only books", () => {
	const rows = [{ read: "2021-01-01" }, { read: null }, { read: "2024-12-31" }];
	assert.deepEqual(recentlyFinished(rows), [rows[2], rows[0]]);
	assert.deepEqual(recentlyFinished([rows[1]]), []);
});
