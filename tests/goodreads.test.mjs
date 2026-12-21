import test from "node:test";
import assert from "node:assert/strict";
import { snapshot } from "../scripts/sync-goodreads.mjs";
import { parseLibrary } from "../src/lib/books.ts";

const csv = [
	"Book Id,Title,Author,Exclusive Shelf,My Rating,My Review,Private Notes,Additional Authors,Date Added",
	'1,"One, ""revised""",Writer,read,5.0,"My <b>first</b> line<br />and another<script>unsafe()</script>",secret,unused,2020/05/03',
	"2,Two,Writer,to-read,0,,,unused,2025/01/02",
].join("\r\n");
const counts = { read: 1, "currently-reading": 0, "to-read": 1 };
const rows = ["2", "1"].map(id => ({ id, review: "23" + id, average: "4.20", likes: 3, comments: 2, ratings: 500,
	cover: "https://i.gr-assets.com/books/" + id + "._SY75_.jpg" }));

test("Goodreads joins by Book Id and keeps the owner's review as plain text without private fields", () => {
	const { library, metadata } = snapshot(csv, i => ({ counts, rows: [rows[i-1]], next: i === 1 }));
	assert.doesNotMatch(library, /private|secret|unused|Additional Authors|My Review/i);
	assert.doesNotMatch(JSON.stringify(metadata), /secret|unsafe|unused|<script>/);
	assert.equal(metadata.details["1"].review, "My first line\nand another");
	assert.equal(metadata.details["1"].likes, 3);
	assert.equal(metadata.details["1"].comments, 2);
	assert.equal(metadata.details["2"].review, undefined);
	const { read, toRead } = parseLibrary(library, metadata.counts);
	assert.equal(read[0].title, 'One, "revised"');
	assert.equal(read[0].dateKind, "logged");
	assert.equal(read[0].rating, 5);
	assert.equal(toRead[0].url, "https://www.goodreads.com/review/show/232");
	assert.equal(read[0].averageRating, 4.2);
	assert.equal(metadata.covers["1"], "https://i.gr-assets.com/books/1.jpg");
});

test("Goodreads rejects stale totals, repeated pages, bad metadata and incomplete joins", () => {
	for (const input of [
		{ counts: { ...counts, read: 4 }, rows }, { counts, rows: rows.slice(0, 1) },
		{ counts, rows: [rows[0], rows[0]] }, { counts, rows: [] },
		{ counts, rows: [{ ...rows[0], review: "" }, rows[1]] },
		{ counts, rows: [{ ...rows[0], cover: "https://example.org/1.jpg" }, rows[1]] },
	]) assert.throws(() => snapshot(csv, () => input));
	for (const invalid of [csv.replace("2,Two", "1,Two"), csv.replace("5.0", "4.5"), csv.replace("My Review", "Title"), csv + '"secret']) {
		assert.throws(() => snapshot(invalid, () => ({ counts, rows })), err => !err.message.includes("secret"));
	}
});
