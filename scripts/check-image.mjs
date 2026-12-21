import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { parseFrontmatter } from "astro/markdown";
import { load } from "cheerio";

const origin = "http://127.0.0.1:8080";
async function check(path, status = 200) {
	const response = await fetch(origin + path, {
		redirect: "manual",
		headers: { "X-Forwarded-Proto": "https" },
	});
	assert.equal(response.status, status, path);
	return response;
}

for (const path of ["/", "/writing/", "/blog/", "/books/", "/about/", "/rss.xml", "/sitemap-index.xml"]) {
	await check(path);
}
for (const path of ["/admin/", "/admin/config.yml", "/cms/config.yml", "/postscripts/"]) {
	assert.match(await (await check(path, 404)).text(), /Page Not Found/);
}
for (const path of ["/posts", "/posts/", "/posts/old-slug", "/posts/an/old/slug/"]) {
	assert.equal((await check(path, 301)).headers.get("location"), "/writing/");
}

// A missing nonfeatured repository only warns during the build. Check every CMS selection.
const dir = "src/content/projects";
const projects = readdirSync(dir).filter(file => file.endsWith(".md"));
const visible = projects.filter(file => !parseFrontmatter(readFileSync(`${dir}/${file}`, "utf8")).frontmatter.hidden)
	.map(file => file.slice(0, -3)).sort();
const $ = load(await (await check("/projects/")).text());
assert.equal($("script[data-ph-key]").length, process.env.PUBLIC_ENABLE_ANALYTICS === "true" ? 1 : 0);
for (const selector of [".tile", "#timeline button", "template[data-key]"]) {
	const ids = $(selector).toArray().map(el => el.attribs["data-detail"] ?? el.attribs["data-key"]);
	assert.deepEqual(ids.sort(), visible, selector);
}
const privateCards = $('.tile:has([title="Private repository"])');
for (const card of privateCards) {
	const detail = load($(`template[data-key="${card.attribs["data-detail"]}"]`).html());
	assert.equal(detail('[data-ph-link-type="source"]').length, 0);
	assert.match(detail(".label").text(), /commits? since/);
}
console.log(`Verified ${visible.length} visible projects, ${privateCards.length} private histories and ${projects.length - visible.length} hidden projects.`);
