import test from "node:test";
import assert from "node:assert/strict";
import { GITHUB_USERNAME, listRepositories } from "../src/lib/repositories.ts";

const repo = (id, fields) => ({
	id, name: "demo-" + id, owner: { login: GITHUB_USERNAME },
	private: false, visibility: "public", archived: false, fork: false, ...fields,
});
const list = data => listRepositories("test", async () => Response.json(data));
const next = { headers: { Link: '<https://other.example/leak>; rel="next"' } };
const batch = Array.from({ length: 100 }, (_, i) => repo(i + 1));

test("all owned repositories are eligible across pages, including archives, forks and private work", async () => {
	let page = 0;
	const inventory = await listRepositories("test", async (url, options) => {
		const { origin, pathname, searchParams } = new URL(url);
		assert.equal(origin + pathname, "https://api.github.com/user/repos");
		assert.equal(searchParams.get("affiliation"), "owner");
		assert.equal(searchParams.get("visibility"), "all");
		assert.equal(searchParams.get("page"), String(++page));
		assert.equal(options.redirect, "error");
		return page === 1 ? Response.json(batch, next) : Response.json([
			repo(101, { archived: true, private: true, visibility: "private", fork: true }),
		]);
	});
	assert.equal(page, 2);
	assert.equal(inventory.size, 101);
	assert.deepEqual([...inventory.values()].at(-1), {
		fullName: GITHUB_USERNAME + "/demo-101", private: true, archived: true, fork: true,
	});
});

test("renames and privacy changes retain identity, recreating a name does not", async () => {
	const original = await list([repo(1)]);
	const [key] = original.keys();
	assert.match(key, /^[a-f0-9]{64}$/);
	const changed = await list([repo(1, { private: true, visibility: "private", name: "new" }), repo(2, { name: "demo-1" })]);
	assert.equal(changed.get(key).private, true);
	assert.equal(changed.get(key).fullName, GITHUB_USERNAME + "/new");
	assert.equal((await list([repo(2, { name: "demo-1" })])).has(key), false);
});

test("wrong owners, ambiguous IDs, inconsistent privacy and incomplete inventories fail without private details", async () => {
	for (const data of [
		[], [repo(1, { owner: { login: "other" } })], [repo(1, { private: true })],
		[repo(1, { name: ".." })], [repo(1, { id: 0 })], [repo(1), repo(1, { name: "new" })],
		[repo(1), repo(2, { name: "DEMO-1" })],
	]) await assert.rejects(list(data), { message: "Incomplete GitHub repository inventory at page 1" });
	await assert.rejects(listRepositories("", async () => assert.fail()), /Missing GitHub/);
	await assert.rejects(listRepositories("test", async () => Response.json([repo(1)], next)), /Incomplete/);
	for (const status of [401, 403, 500]) {
		await assert.rejects(listRepositories("test", async url => url.endsWith("page=1")
			? Response.json(batch, next) : Response.json({ message: "sensitive" }, { status })),
			{ message: "Incomplete GitHub repository inventory at page 2 (HTTP " + status + ")" });
	}
});
