import { execFileSync } from "node:child_process";
import { publish, saveShelf } from "./publish-goodreads.mjs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parse } from "csv-parse/sync";
import { load } from "cheerio";
import { siteConfig } from "../src/data/config.ts";
import { libraryColumns, parseLibrary, snapshotSchema } from "../src/lib/books.ts";


const profile = new URL(siteConfig.goodreads.profileUrl);
const account = profile.pathname.split("/").at(-1);

function browse(...args) {
	try {
		const result = JSON.parse(execFileSync(join(homedir(), ".local/bin/ardia"),
			["browse", "--session", "loops-goodreads", "--pin-tab", "--json", ...args],
			{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000, maxBuffer: 8 * 1024 * 1024 }));
		if (result.success) return result.data;
	} catch {
		// Browser errors can include page contents or a signed download URL.
	}
	throw Error("Goodreads " + args[0] + " failed. Check Ardia and sign-in on the Mini.");
}

function evaluate(fn, ...args) {
	return browse("eval", "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")").result;
}

// The initial status request can restore the old link after a premature click.
// Goodreads reuses its URL, so verify that starting the export cleared the link.
export function startExport() {
	const button = document.querySelector(".js-LibraryExport");
	if (!button || button.disabled || !document.querySelector("#exportFile a")) return "unavailable";
	button.click();
	return button.disabled && !document.querySelector("#exportFile a") ? "started" : "failed";
}

async function freshExport() {
	browse("open", profile.origin + "/review/import", "--no-changes");
	browse("wait", "header");
	const signedIn = evaluate(() => location.origin === "https://www.goodreads.com" &&
		document.querySelector('header a[href*="/user/show/"]')?.pathname.match(/\/user\/show\/(\d+)/)?.[1]);
	if (signedIn !== account) throw Error("Sign in to the portfolio Goodreads account in Ardia on the Mini.");
	browse("wait", "#exportFile a");
	const state = evaluate(startExport);
	if (state === "unavailable") throw Error("Goodreads export unavailable or already in progress.");
	if (state !== "started") throw Error("Goodreads did not start a fresh export.");
	const until = Date.now() + 240000;
	while (Date.now() < until) {
		await wait(5000);
		const csv = evaluate(async () => {
			if (document.querySelector(".js-LibraryExport")?.disabled) return false;
			const link = document.querySelector("#exportFile a");
			if (link?.origin !== location.origin) return null;
			const r = await fetch(link.href, { cache: "no-store", redirect: "error" });
			return r.ok && r.headers.get("content-type")?.includes("text/csv") ? r.text() : null;
		});
		if (csv === false) continue;
		if (!csv) throw Error("Goodreads export download failed.");
		return csv;
	}
	throw Error("Goodreads export timed out.");
}

function shelfPage() {
	const counts = {};
	for (const link of document.querySelectorAll("#shelvesSection a")) {
		const shelf = new URL(link.href).searchParams.get("shelf");
		if (["currently-reading", "read", "to-read"].includes(shelf)) {
			const count = link.textContent.match(/\(([\d,]+)\)/);
			if (count) counts[shelf] = Number(count[1].replaceAll(",", ""));
		}
	}
	const rows = [...document.querySelectorAll("#books tr.bookalike")].map(row => {
		const id = row.querySelector(".title a")?.pathname.match(/^\/book\/show\/(\d+)/)?.[1];
		const review = row.querySelector('a[href*="/review/show/"]')?.pathname.match(/^\/review\/show\/(\d+)/)?.[1];
		const average = row.querySelector(".avg_rating .value")?.textContent.trim();
		const cover = row.querySelector(".cover img")?.src;
		const count = key => {
			const value = row.querySelector("." + key + " .value")?.textContent.trim().replaceAll(",", "");
			return value ? Number(value) : undefined;
		};
		return { id, review, average, cover, likes: count("votes"), comments: count("comments"), ratings: count("num_ratings") };
	});
	return { counts, rows, next: !!document.querySelector("a.next_page") };
}

function readPage(index) {
	browse("open", profile.origin + "/review/list/" + account + "?per_page=100&sort=date_added&order=d&page=" + index, "--no-changes");
	browse("wait", "#books tr.bookalike");
	return evaluate(shelfPage);
}

// The export's My Review is separate from Private Notes. Keep only text, including paragraph breaks.
function reviewText(html) {
	if (!html?.trim()) return;
	const $ = load(html, null, false);
	$("script,style,iframe").remove();
	$("br").replaceWith("\n");
	$("p,blockquote,li").append("\n\n");
	return $.root().text().trim().replace(/\n{3,}/g, "\n\n") || undefined;
}

const exportFields = new Set([...libraryColumns, "My Review", "Spoiler", "Read Count", "Binding", "Publisher", "Year Published"]);

export function snapshot(csv, page) {
	let records;
	try {
		records = parse(csv, {
			bom: true, skip_empty_lines: true,
			columns(headers) {
				if (new Set(headers).size !== headers.length) throw Error();
				return headers.map(h => exportFields.has(h) ? h : false);
			},
		});
	} catch {
		throw Error("Invalid Goodreads export.");
	}
	const byId = new Map(records.map(r => [r["Book Id"], r]));
	if (!records.length || byId.size !== records.length) throw Error("Empty export or duplicate Book Id.");
	const covers = {}, details = {};
	const lines = [libraryColumns.join(",")];
	let counts;
	for (let index = 1; ; index++) {
		const shelf = page(index);
		if (!shelf) throw Error("Goodreads shelf request failed.");
		const { rows, next } = shelf;
		if (!rows.length) throw Error("Empty Goodreads shelf page.");
		counts ??= snapshotSchema.shape.counts.parse(shelf.counts);
		if (Object.values(counts).reduce((a, b) => a + b, 0) !== records.length ||
			Object.keys(counts).some(key => shelf.counts[key] !== counts[key])) {
			throw Error("Export size differs from the Goodreads shelves.");
		}
		for (const { id, review, average, cover, likes, comments, ratings } of rows) {
			const row = byId.get(id);
			if (!row || !review || !average) throw Error("Shelf metadata missing or inconsistent.");
			byId.delete(id);
			details[id] = {
				review: reviewText(row["My Review"]), spoiler: !!row.Spoiler?.trim() || undefined,
				likes, comments, ratings, reads: row["Read Count"] ? Number(row["Read Count"]) : undefined,
				format: row.Binding?.trim() || undefined, publisher: row.Publisher?.trim() || undefined,
				editionYear: row["Year Published"] ? Number(row["Year Published"]) : undefined,
			};
			if (cover && !cover.includes("nophoto")) covers[id] = cover.replace(/\._S[XY]\d+_\./, ".");
			row["Review Id"] = review;
			row["Average Rating"] = average;
			// Goodreads exports rated books as 4.0 and unrated books as 0. Never round.
			row["My Rating"] = row["My Rating"]?.replace(/^(\d)\.0$/, "$1");
			lines.push(libraryColumns.map(k => '"' + (row[k] ?? "").replaceAll('"', '""') + '"').join(","));
		}
		if (!next) break;
	}
	if (byId.size) throw Error("Goodreads pagination ended early.");
	const library = lines.join("\n") + "\n";
	parseLibrary(library, counts);
	const metadata = snapshotSchema.parse({ fetchedAt: new Date().toISOString(), counts, covers, details });
	return { library, metadata };
}

export async function refresh(mode) {
	let result;
	try {
		result = snapshot(await freshExport(), readPage);
	} finally {
		browse("close");
	}
	const counts = { ...result.metadata.counts, covers: Object.keys(result.metadata.covers).length,
		reviews: Object.values(result.metadata.details).filter(d => d.review).length };
	if (mode === "--check") return { ...counts, updated: 0 };
	if (mode === "--publish") return { ...counts, updated: await publish(result), verified: 1 };
	return { ...counts, updated: saveShelf(join(import.meta.dirname, ".."), result) };
}

if (import.meta.main) {
	try {
		const [mode, extra] = process.argv.slice(2);
		if (extra || (mode && !["--check", "--publish"].includes(mode))) throw Error("Expected --check or --publish.");
		console.log(JSON.stringify(await refresh(mode)));
	} catch (error) {
		console.error(error.name === "Error" ? error.message : "Goodreads validation failed.");
		process.exitCode = 1;
	}
}
