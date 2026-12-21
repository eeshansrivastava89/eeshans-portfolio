import test from "node:test";
import assert from "node:assert/strict";
import { load } from "cheerio";
import { GITHUB_USERNAME } from "../src/lib/repositories.ts";
import { prepareArticle } from "../src/lib/article.ts";

const origin = "https://example.test";
const article = html => prepareArticle(html, "Example", origin, { live: "https://game.example.test" });

test("Contents uses unique, stable targets and normalizes skipped heading levels", () => {
	const { html, headings } = article('<h3 id="tree">Tree</h3><h5 id="tree">Tree</h5><h3 id="tree-2">Tree 2</h3><h3 id="tree">Tree</h3>');
	const $ = load(html);
	assert.deepEqual(headings.map(h => h.slug), ["tree", "tree-3", "tree-2", "tree-4"]);
	for (const { slug, text } of headings) assert.equal($("#"+slug).text(), text);
	assert.equal($("h2").length, 3);
	assert.equal($("h3").length, 1);
});

test("embedded videos preserve proportions and charts retain their height", () => {
	const $ = load(article('<iframe src="https://www.youtube.com/embed/x" width="640" height="360"></iframe><iframe src="https://datawrapper.dwcdn.net/chart" height="397"></iframe><ul><li>A</li><ul><li>B</li></ul></ul>').html);
	assert.equal($("iframe").first().css("aspect-ratio"), "640 / 360");
	assert.equal($("iframe").last().attr("height"), "397");
	assert.equal($("iframe").last().attr("title"), "Chart — Example");
	assert.equal($("li > ul").length, 1);
});

test("old simulator links preserve game, analysis, dashboard and project intent", () => {
	const $ = load(article('<a href="/ab-simulator/">Play</a><a href="/projects/ab-simulator/">published analysis</a><a href="/ab-simulator/">live dashboard</a><a href="/projects/ab-simulator/">hub</a><a href="https://elsewhere.test/ab-simulator/">Other</a>').html);
	assert.deepEqual($("a").map((_, a) => a.attribs.href).get(), [
		"https://game.example.test/", "https://game.example.test/analysis/", "https://game.example.test/#dashboard-section", "/projects/#absim", "https://elsewhere.test/ab-simulator/",
	]);
});

test("simulator article follows the current public source and drops inaccessible links", () => {
	const old = "https://github.com/" + GITHUB_USERNAME + "/former";
	const repo = "https://github.com/" + GITHUB_USERNAME + "/current";
	const body = `<a href="/ab-simulator/">Game</a><a href="${old}/blob/main/docs/ARCHITECTURE.md">Architecture</a><a href="${old}">Code</a>`;
	const visible = load(prepareArticle(body, "Example", origin, { repo, live: origin }).html);
	assert.deepEqual(visible("a").map((_, a) => a.attribs.href).get(), [origin + "/", repo + "#architecture", repo]);
	const hidden = load(prepareArticle(body, "Example", origin).html);
	assert.equal(hidden("a").length, 0);
	assert.equal(hidden.text(), "GameArchitectureCode");
});
