import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { matchesShelf, publish, pushShelf, saveShelf } from "../scripts/publish-goodreads.mjs";
import { startExport } from "../scripts/sync-goodreads.mjs";

const base = { library: "existing", metadata: { fetchedAt: "yesterday", details: {} } };
const shelf = { library: "updated", metadata: { fetchedAt: "today", details: { 1: { ratings: 1234, review: "Great." } } } };
const html = '<template data-key="book-1"><section class="book-review"><p>Great.</p></section>' +
	'<div class="book-info"><p>Goodreads average 4.23 · 1,234 ratings</p></div></template>';

function fixture(remote) {
	const git = (...args) => execFileSync("git", args, { cwd: remote, encoding: "utf8", stdio: "pipe" }).trim();
	git("init", "-b", "main");
	git("config", "user.name", "Local test");
	git("config", "user.email", "test@example.invalid");
	git("config", "receive.denyCurrentBranch", "updateInstead");
	mkdirSync(join(remote, "data/goodreads"), { recursive: true });
	writeFileSync(join(remote, "data/goodreads/library.csv"), base.library);
	writeFileSync(join(remote, "data/goodreads/snapshot.json"), JSON.stringify(base.metadata));
	writeFileSync(join(remote, "untouched"), "original");
	git("add", ".");
	git("commit", "-m", "baseline");
	const head = () => git("rev-parse", "HEAD");
	const latest = () => ({ headSha: head(), status: "completed", conclusion: "success" });
	return { git, head, options: { remote, latest, live: metadata => matchesShelf(html, metadata) } };
}

test("export waits for initial status, then requires the old link to disappear during the click", t => {
	let link = null;
	const button = { disabled: false, click() { this.disabled = true; } };
	t.after(() => delete globalThis.document);
	globalThis.document = { querySelector: selector => selector === ".js-LibraryExport" ? button : link };
	assert.equal(startExport(), "unavailable");
	link = {};
	assert.equal(startExport(), "failed");
	assert.equal(startExport(), "unavailable");
	button.disabled = false;
	button.click = () => { link = null; button.disabled = true; };
	assert.equal(startExport(), "started");
});

test("production verification rejects stale ratings, reviews and missing books", () => {
	assert.ok(matchesShelf(html, shelf.metadata));
	assert.equal(matchesShelf(html + html, { details: { 1: shelf.metadata.details[1], 2: {} } }), false);
	for (const stale of ["", html.replace("Great.", "Old"), html.replace("1,234", "1,233"), html.replace("book-1", "book-2")]) {
		assert.equal(matchesShelf(stale, shelf.metadata), false);
	}
});

test("only changed shelf files ship, failed deployment stays failed and a retry verifies without a second commit", async () => {
	using temp = mkdtempDisposableSync(join(tmpdir(), "books-test-"));
	const { git, head, options } = fixture(temp.path);
	const initial = head();
	await assert.rejects(publish(shelf, { ...options, latest: () => ({ ...options.latest(), conclusion: "failure" }) }), /deployment failed/);
	assert.notEqual(head(), initial);
	assert.equal(git("diff", "--name-only", initial), "data/goodreads/library.csv\ndata/goodreads/snapshot.json");
	const shipped = head();
	let verified = 0;
	assert.equal(await publish({ ...shelf, metadata: { ...shelf.metadata, fetchedAt: "tomorrow" } },
		{ ...options, live: () => ++verified }), 0);
	assert.equal(verified, 1);
	assert.equal(head(), shipped);
	assert.equal(JSON.parse(readFileSync(join(temp.path, "data/goodreads/snapshot.json"))).fetchedAt, "today");
});

test("reject unrelated staged changes and racing main, retry from the new tip without losing changes", async () => {
	using temp = mkdtempDisposableSync(join(tmpdir(), "books-test-"));
	const { git, head, options } = fixture(temp.path);
	using other = mkdtempDisposableSync(join(tmpdir(), "books-race-"));
	git("clone", temp.path, other.path);
	saveShelf(other.path, shelf);
	writeFileSync(join(other.path, "unrelated"), "private");
	git("-C", other.path, "add", "unrelated");
	assert.throws(() => pushShelf(other.path), /Unexpected/);
	git("-C", other.path, "restore", "--staged", "unrelated");
	writeFileSync(join(temp.path, "untouched"), "concurrent");
	git("commit", "-am", "competing change");
	const concurrent = head();
	assert.throws(() => pushShelf(other.path), /git push failed/);
	assert.equal(head(), concurrent);
	assert.equal(await publish(shelf, options), 1);
	assert.equal(git("rev-parse", "HEAD^"), concurrent);
	assert.equal(git("show", "HEAD:untouched"), "concurrent");
	assert.equal(git("ls-files", "unrelated"), "");
});

test("a subsequent main build with the same shelf verifies without republishing", async () => {
	using temp = mkdtempDisposableSync(join(tmpdir(), "books-test-"));
	const { git, options } = fixture(temp.path);
	const latest = () => {
		git("commit", "--allow-empty", "-m", "another main build");
		return options.latest();
	};
	assert.equal(await publish(shelf, { ...options, latest }), 1);
	assert.equal(git("rev-list", "--count", "HEAD"), "3");
});
