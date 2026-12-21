import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { siteSchema, taxonomySchema } from "../src/data/settings.ts";
import { projectSchema } from "../src/lib/projects.ts";

const config = parse(readFileSync("cms/config.yml", "utf8"));
const collection = name => config.collections.find(c => c.name === name);
const fields = record => record.field_groups?.flatMap(group => group.fields) ?? record.fields;
const field = (record, name) => fields(record).find(f => f.name === name);

test("Site and project tabs expose every field exactly once", () => {
	const site = collection("settings").files.find(f => f.name === "site");
	function check(record, shape) {
		assert.deepEqual(fields(record).map(f => f.name).sort(), Object.keys(shape).sort());
		for (const f of fields(record)) {
			if (f.widget === "object") {
				const schema = shape[f.name];
				check(f, (schema.isOptional() ? schema.unwrap() : schema).shape);
			}
		}
	}
	assert.ok(site.field_groups.length > 1);
	check(site, siteSchema.shape);
	check(collection("projects"), { ...projectSchema.shape, body: null });
});

test("collection tables and sorting use existing fields without changing visibility defaults", () => {
	for (const record of config.collections.filter(c => c.folder)) {
		for (const column of [...record.table_columns, ...(record.sortable_fields ?? [])]) {
			const name = column.field ?? column;
			assert.ok(field(record, name), `${record.name} references unknown field ${name}`);
		}
	}
	assert.equal(field(collection("projects"), "hidden").default, true);
	const picker = field(collection("projects"), "repository");
	assert.equal(picker.widget, "select");
	assert.equal(picker.unique, true);
	assert.ok(collection("projects").table_columns.some(column => column.field === picker.name && column.label === "GitHub"));
	assert.deepEqual(picker.options, []);
	assert.equal(field(collection("impact"), "visible").default, false);
});

test("local editing keeps the authentication target on loopback and excludes token sign-in", () => {
	assert.equal(new URL(config.backend.base_url).hostname, "127.0.0.1");
	assert.deepEqual(config.backend.auth_methods, ["oauth"]);
	assert.ok(!config.readonly);
});

test("the editor preserves project IDs, ordered selections and independent footer fields", () => {
	const projects = collection("projects");
	const site = collection("settings").files.find(f => f.name === "site");
	assert.deepEqual(projects.slug.editable, ["create"]);
	const about = collection("settings").files.find(f => f.name === "about");
	assert.equal(field(about, "title").widget, "hidden");
	assert.equal(field(collection("impact"), "icon").widget, "hidden");
	assert.equal(field(field(collection("impact"), "items"), "linkType").widget, "hidden");
	const selection = field(site, "selectedProjects");
	assert.equal(selection.min, 3);
	assert.equal(selection.max, 3);
	assert.equal(selection.field.value_field, "{{slug}}");
	assert.equal(selection.field.collection, projects.name);
	assert.equal(field(projects, "kind").value_field, "kinds.*.key");
	assert.equal(field(projects, "stage").value_field, "stages.*.key");
	assert.deepEqual(field(site, "footerDescriptions").fields.filter(f => f.required).map(f => f.name),
		["substack", "wordpress"]);
});

test("empty groups omitted on a CMS save still mean no editorial overrides", () => {
	const saved = taxonomySchema.parse({ writing: { aliases: { ai: "AI" } } });
	assert.deepEqual(saved.blog, { aliases: {}, hidden: [], overrides: [] });
	assert.deepEqual(saved.writing.overrides, []);
	assert.throws(() => taxonomySchema.parse({ blog: { hidden: "bad" } }));
});
