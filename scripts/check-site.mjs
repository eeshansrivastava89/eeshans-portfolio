// Check the rendered site, including absolute links in imported articles.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { load } from "cheerio";
import { siteConfig } from "../src/data/config.ts";

const files = new Set(readdirSync("dist", { recursive: true, withFileTypes: true })
	.filter(entry => entry.isFile())
	.map(entry => relative("dist", join(entry.parentPath, entry.name))));
if (files.has("admin.html") || [...files].some(file => file.startsWith("admin/") || file.startsWith("cms/"))) {
	throw new Error("The local editor must not ship in the static site");
}
const targets = new Map();
const links = [];
for (const file of files) {
	if (!file.endsWith(".html")) continue;
	const $ = load(readFileSync("dist/" + file));
	const ids = new Set();
	for (const el of $("[id]")) {
		const { id } = el.attribs;
		if (ids.has(id)) throw new Error(`${file} has duplicate id #${id}`);
		ids.add(id);
	}
	for (const el of $("button[data-detail]")) ids.add(el.attribs["data-detail"]);
	targets.set(file, ids);
	if (file === "projects/index.html" || file === "books/index.html") {
		const jumps = $(".page-toc a").toArray();
		const sections = $("main > section[id]").toArray();
		if (jumps.length !== sections.length || jumps.some((link, i) =>
			link.attribs.href !== "#" + sections[i].attribs.id ||
			$(link).text().trim() !== $(sections[i]).find("h2").first().text().trim()
		)) throw new Error(`${file} jump links must match section headings and order`);
	}
	for (const el of $("a[href]")) {
		const url = new URL(el.attribs.href, new URL(file, siteConfig.url));
		if (url.origin === siteConfig.url) links.push({ file, url });
	}
}

for (const { file, url } of links) {
	const path = decodeURIComponent(url.pathname.slice(1));
	const index = join(path, "index.html");
	const target = targets.has(index) ? index : path;
	const id = decodeURIComponent(url.hash.slice(1));
	if (!files.has(target) || (id && !targets.get(target)?.has(id))) {
		throw new Error(`${file} has a broken link to ${url.pathname}${url.hash}`);
	}
}
console.log(`Checked ${links.length} internal links across ${targets.size} pages.`);
