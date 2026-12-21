import test from "node:test";
import assert from "node:assert/strict";
import { createHistoryLoader, newestFirst } from "../src/lib/project-history.ts";
import { weekAxis, calendarRows, throughWeek } from "../src/lib/weeks.ts";
import { yearOf } from "../src/lib/dates.ts";

const axis = weekAxis("2024-01-01");
const hash = n => String(n).padStart(40, "0");
const row = (n, date, parents = 1) => ({
	sha: hash(n), parents: Array.from({ length: parents }, (_, i) => ({ sha: hash(n + i + 1) })),
	commit: { committer: { date }, author: { name: "private-" + n }, message: "internal" },
});
const project = { id: "demo", repository: "one" };
const read = request => createHistoryLoader()(project, axis, "private/secret", "synthetic", request);
const next = { headers: { Link: '<https://api.github.com/next>; rel="next"' } };
const batch = Array.from({ length: 100 }, (_, i) => row(i, "2024-01-01T00:00:00Z"));

test("preview shares repository history across concurrent visits, CMS saves and calendar changes", async t => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let now = 100;
	t.mock.method(performance, "now", () => now);
	const preview = {};
	let history = createHistoryLoader(preview);
	let calls = 0;
	const request = async () => Response.json([batch[calls++]]);
	const load = (entry = project, period = axis) => history(entry, period, "owner/repo", "synthetic", request);
	const [first] = await Promise.all([load(), load()]);
	assert.equal(first.weeks[0], 1);

	now += 86_400_000;
	t.mock.timers.tick(86_400_000);
	assert.deepEqual(await load(), first);
	history = createHistoryLoader(preview);
	const edited = await load({ ...project, id: "renamed" }, weekAxis("2024-01-02"));
	assert.equal(edited.id, "renamed");
	assert.equal(edited.weeks[0], 0);
	assert.equal(edited.commits, 1);
	assert.equal(calls, 1);
	await load({ ...project, repository: "two" });
	assert.equal(calls, 2);
	history = createHistoryLoader({});
	await load();
	assert.equal(calls, 3);
});

test("preview retries failed history requests", async () => {
	const history = createHistoryLoader({});
	const load = response => history(project, axis, "owner/repo", "synthetic", async () => response);
	await assert.rejects(load(Response.json({}, { status: 403 })), /Incomplete history/);
	assert.equal((await load(Response.json([batch[0]]))).commits, 1);
});

test("production always reads fresh history", async () => {
	const history = createHistoryLoader();
	let calls = 0;
	const load = () => history(project, axis, "owner/repo", "synthetic", async () =>
		Response.json([batch[calls++]]));
	await load();
	await load();
	assert.equal(calls, 2);
});

test("default branch is pinned across pages, excludes merges and counts across authors in UTC", async () => {
	const urls = [];
	const data = await read(async url => {
		urls.push(new URL(url));
		if (urls.length === 1) return Response.json(batch, next);
		return Response.json([
			row(100, "2024-01-08T00:30:00+01:00"), row(101, "2024-01-08T00:00:00Z"),
			row(102, "2024-12-29T23:59:59Z"), row(103, "2024-12-30T00:00:00Z"),
			row(104, "2025-01-04T12:00:00Z", 2), row(105, "2023-12-31T23:59:59Z", 0),
		]);
	});
	assert.equal(urls.length, 2);
	assert.equal(urls[0].searchParams.has("sha"), false);
	assert.equal(urls[1].searchParams.get("sha"), hash(0));
	assert.equal(urls[1].searchParams.get("page"), "2");
	assert.deepEqual(data, {
		id: "demo", empty: false, first: "2023-12-31T23:59:59.000Z", last: "2024-12-30T00:00:00.000Z",
		commits: 105, weeks: [101, 1, ...Array(49).fill(0), 1],
	});
	assert.doesNotMatch(JSON.stringify(data), /secret|internal|private/);
});

test("empty repo differs from denied access, malformed data, duplicate and interrupted pages", async () => {
	const empty = await read(async () => Response.json({ message: "Git Repository is empty." }, { status: 409 }));
	assert.equal(empty.empty, true);
	assert.equal(empty.first, null);
	assert.deepEqual(empty.weeks, Array(52).fill(0));
	for (const response of [
		Response.json([], { status: 404 }), Response.json({ message: "conflict" }, { status: 409 }),
		Response.json([]), Response.json([{ sha: hash(1) }]), Response.json([batch[0], batch[0]]),
		Response.json([batch[0]], next), Response.json([row(1, "not a date")]), new Response("private"),
	]) await assert.rejects(read(async () => response), /Incomplete history for demo/);
	await assert.rejects(read(async url => {
		if (url.includes("page=1&") || url.endsWith("page=1")) return Response.json(batch, next);
		throw new Error("private/secret");
	}), { message: "Incomplete history for demo at page 2" });
	await assert.rejects(createHistoryLoader()(project, axis, "private/..", "test"), /Missing or invalid/);
});

test("project ties use stable IDs with undated projects last", () => {
	const last = "2026-10-24";
	assert.deepEqual([{ id: "e", last: null }, { id: "c", last }, { id: "a", last },
		{ id: "b", last: "2026-10-25" }].sort(newestFirst).map(r => r.id), ["b", "a", "c", "e"]);
});

test("profile calendar spans leap day and 52 full weeks independently of repository commits", () => {
	const daily = new Map(axis.dates.map(d => [d.toISOString().slice(0, 10), 0]));
	daily.set("2024-02-29", 2);
	assert.equal(daily.size, 364);
	assert.equal(axis.ticks.filter(t => t.label && t.quarter).length, 4);
	const rows = calendarRows(axis, daily);
	assert.equal(rows[0].label, "Mon");
	assert.equal(rows[3].values[8], 2);
	assert.equal(rows[6].values[51], 0);
	daily.delete("2024-01-01");
	assert.throws(() => calendarRows(axis, daily), /Missing calendar day/);
	assert.throws(() => weekAxis("2025-02-29"), /Invalid start/);
});

test("archive years use UTC at New Year", () => {
	assert.equal(yearOf(new Date("2024-01-01T00:01:00+01:00")), 2023);
	assert.equal(yearOf(new Date("2024-01-01T00:00:00Z")), 2024);
});

test("the visible calendar always starts Monday and ends on the latest data day", () => {
	for (let i = 0; i < 7; i++) {
		const end = new Date(Date.UTC(2024, 11, 30+i)).toISOString().slice(0, 10);
		const period = throughWeek(end);
		assert.equal(period.ticks.length, 52);
		assert.equal(period.dates[0].getUTCDay(), 1);
		assert.equal(period.dates.at(-1).toISOString().slice(0, 10), end);
		const daily = new Map(period.dates.map(d => [d.toISOString().slice(0, 10), 1]));
		assert.equal(calendarRows(period, daily).flatMap(r => r.values).length, 358+i);
	}
});
