import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseFrontmatter } from "astro/markdown";
import { stringify } from "yaml";
import { site, siteSchema, taxonomySchema, topicResolver, bookSettings, bookSettingsSchema } from "../src/data/settings.ts";
import { projectCatalog, projectSchema } from "../src/lib/projects.ts";

function documents(folder, extension) {
	const dir = "src/content/" + folder;
	return readdirSync(dir).filter(file => file.endsWith("." + extension)).map(file => {
		const { frontmatter, content } = parseFrontmatter(readFileSync(dir + "/" + file, "utf8"));
		return { id: file.slice(0, -extension.length - 1), data: frontmatter, content };
	});
}
const drafts = documents("projects", "md").map(({ id, data }) => ({ id, ...projectSchema.parse(data) }));

test("labels and order can change independently of route keys and Home IDs", () => {
	const edit = structuredClone(site);
	edit.pages.reverse()[0].label = "My story";
	assert.equal(siteSchema.parse(edit).pages[0].route, site.pages.at(-1).route);
	edit.pages[0].route = "writing";
	assert.throws(() => siteSchema.parse(edit), /Duplicate route/);
	assert.throws(() => siteSchema.parse({ ...site, selectedProjects: ["a", "a", "b"] }), /Duplicate Home/);
	assert.throws(() => siteSchema.parse({ ...site, footerDescriptions: { wordpress: " " } }));
});

test("source-specific post overrides, hidden topics and aliases preserve underlying archive slugs", () => {
	const input = [{ slug: "essay", name: "Essay" }, { slug: "ai", name: "ai" }];
	const posts = [{ id: "a…", tags: input }, { id: "b", tags: [{ slug: "ab-testing", name: "Testing" }] }];
	const edit = taxonomySchema.parse({ writing: { hidden: ["essay"], aliases: { "ab-testing": "A/B testing" },
		overrides: [{ slug: "a…", topics: ["essay", "ab-testing"] }] } });
	assert.deepEqual(topicResolver("writing", posts, edit)(posts[0]), [{ slug: "ab-testing", name: "A/B testing" }]);
	assert.deepEqual(topicResolver("blog", posts, edit)(posts[0]), input);
	assert.throws(() => topicResolver("writing", posts.slice(1), edit), /unknown post/);
	assert.throws(() => topicResolver("writing", posts.slice(0, 1), edit), /unknown topic/);
	assert.equal(input[0].slug, "essay");
});

test("genres must reference known keys and unique stable book IDs", () => {
	const first = { bookId: "123", genre: bookSettings.genres[0].key };
	for (const overrides of [[first, first], [{ ...first, genre: "unknown" }], [{ ...first, bookId: "Lolita" }]]) {
		assert.throws(() => bookSettingsSchema.parse({ ...bookSettings, overrides }));
	}
});

test("projects reference available media, select Home in order and exclude hidden entries", () => {
	const inventory = new Map(drafts.map(d => [d.repository, { fullName: "test/" + d.id }]));
	const catalog = entries => projectCatalog(entries, inventory);
	const { projects, home } = catalog(drafts);
	assert.equal(projects.length, drafts.filter(d => !d.hidden).length);
	assert.deepEqual(home.map(p => p.id), site.selectedProjects);
	for (const data of projects) {
		for (const file of Object.values(data.media ?? {})) assert.ok(statSync("public" + file).size > 0);
	}
	const edit = structuredClone(drafts);
	edit.push({ id: "hidden-test", hidden: true, repository: "hidden" });
	inventory.set("hidden", { fullName: "test/hidden" });
	assert.equal(catalog(edit).projects.length, projects.length);
	assert.throws(() => catalog([...drafts, { id: "github" }]), /reserved/);
	edit.find(p => p.id === home[0].id).hidden = true;
	assert.throws(() => catalog(edit), /selectedProjects\[0\]/);
	assert.throws(() => catalog([...drafts, drafts[0]]), /Duplicate project/);
	assert.throws(() => catalog([...drafts, { ...drafts[0], id: "duplicate" }]), /Duplicate GitHub/);
	const orphan = { id: "transferred", repository: "missing", hidden: false };
	assert.deepEqual(catalog([...drafts, orphan]).projects, projects);
	inventory.delete(home[0].repository);
	assert.throws(() => catalog(drafts), /selectedProjects/);
	assert.throws(() => catalog([]), /missing or hidden/);
});

test("bad references, unsafe links, internal fields and unpublished notes fail validation", () => {
	const { data } = documents("projects", "md")[0];
	for (const patch of [
		{ kind: "missing" }, { stage: "missing" }, { title: " " }, { live: "javascript:alert(1)" },
		{ repo: "https://github.com.example.org/x/y" }, { repo: "https://github.com/x/y?token=fake" },
		{ repository: "owner/name" }, { repository: undefined }, { private: true }, { lookup: "internal" }, { roadmap: "later" }, { note: { label: "Result" } },
		{ media: { poster: "/videos/../x.jpg" } }, { hidden: undefined },
	]) assert.equal(projectSchema.safeParse({ ...data, ...patch }).success, false);
});

for (const folder of ["other", "experience", "impact"]) {
	test(folder + " MDX round-trips front matter and body independently", () => {
		const entries = documents(folder, "mdx");
		for (const { data, content } of entries) {
			const edited = structuredClone(data);
			if (folder === "experience") {
				delete edited.logo;
				delete edited.description;
				edited.order = 0;
			}
			if (folder === "impact") {
				edited.visible = false;
				edited.items.push({ text: "No link" });
			}
			for (const fields of [data, edited]) {
				const result = parseFrontmatter("---\n" + stringify(fields) + "---" + content);
				assert.deepEqual(result.frontmatter, fields);
				assert.equal(result.content, content);
			}
		}
	});
}

const docker = readFileSync("Dockerfile", "utf8").replaceAll("\\\n", " ");

test("legacy posts redirect keeps the public HTTPS origin behind Fly", () => {
	const location = docker.match(/location ~ \^\/posts[^{}]*\{([^}]*)\}/)?.[1] ?? "";
	assert.match(location, /absolute_redirect\s+off;/);
	const target = location.match(/return 301 (\S+);/)?.[1];
	assert.equal(new URL(target, "https://eeshans.com/posts/old/").href, "https://eeshans.com/writing/");
});

test("Docker build rejects absent and empty secrets before invoking pnpm, without printing values", () => {
	const run = docker.split("\n").find(line => line.startsWith("RUN --mount=type=secret,"));
	assert.match(run, /id=GITHUB_TOKEN,env=GITHUB_TOKEN,required=true /);
	const command = run.slice(run.indexOf(': "${GITHUB_TOKEN'));
	for (const token of [undefined, "", "dummy-secret"]) {
		const result = spawnSync("sh", ["-c", 'pnpm() { echo build; }\n' + command], {
			env: { GITHUB_TOKEN: token }, encoding: "utf8",
		});
		assert.equal(result.status === 0, !!token);
		assert.equal(result.stdout.trim(), token ? "build" : "");
		assert.doesNotMatch(result.stderr + result.stdout, /dummy-secret/);
	}
});
