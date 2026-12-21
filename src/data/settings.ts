import { z } from "zod";
import rawSite from "../content/settings/site.json" with { type: "json" };
import rawTaxonomy from "../content/settings/taxonomy.json" with { type: "json" };
import rawBooks from "../content/settings/books.json" with { type: "json" };

const label = z.string().trim().min(1);
const key = z.string().regex(/^[a-zA-Z][a-zA-Z0-9-]*$/);
const choice = z.strictObject({ key, label });
const color = choice.extend({ hue: z.int().min(0).max(359) });
const unique = (values: string[]) => new Set(values).size === values.length;
const distinctKeys = (items: { key: string }[]) => unique(items.map(item => item.key));
const choices = z.array(color).min(1).refine(distinctKeys, "Duplicate key");
const routes = z.enum(["writing", "projects", "books", "about"]);

export const siteSchema = z.strictObject({
	pages: z.array(z.strictObject({ route: routes, label })).length(routes.options.length)
		.refine(pages => unique(pages.map(p => p.route)), "Duplicate route"),
	selectedProjects: z.array(key).length(3).refine(unique, "Duplicate Home project"),
	channels: z.strictObject({ writing: label, blog: label }),
	selectedHeading: label,
	recentHeading: label,
	jumpTo: label,
	writing: z.strictObject({ intro: label, substack: label, wordpress: label, keepReading: label }),
	projects: z.strictObject({ intro: label, github: label }),
	projectHeadings: z.strictObject({ built: label, timeline: label, github: label }),
	books: z.strictObject({ intro: label, goodreads: label }),
	bookHeadings: z.strictObject({
		current: label, last: label, shelf: label, published: label, year: label, queue: label,
	}),
	aboutHeadings: z.strictObject({ career: label, work: label, education: label, recognition: label }),
	footerHeadings: z.strictObject({ follow: label, elsewhere: label }),
	footerDescriptions: z.strictObject({ substack: label, wordpress: label }),
	hero: z.strictObject({
		headline: label, pitch: label, metaDescription: label,
		about: label, substack: label, wordpress: label,
	}),
	kinds: choices,
	stages: z.array(choice).min(1).refine(distinctKeys, "Duplicate stage"),
});
export const site = siteSchema.parse(rawSite);
export function pageTitle(route: z.infer<typeof routes>) {
	return site.pages.find(p => p.route === route)!.label;
}

const feed = z.strictObject({
	aliases: z.record(label, label).default({}),
	hidden: z.array(label).refine(unique).default([]),
	overrides: z.array(z.strictObject({ slug: label, topics: z.array(label).refine(unique).default([]) }))
		.refine(rows => unique(rows.map(row => row.slug)), "Duplicate post override").default([]),
});
// Sveltia omits empty optional lists and the parent object when all lists are empty.
export const taxonomySchema = z.strictObject({ writing: feed.prefault({}), blog: feed.prefault({}) });
export const taxonomy = taxonomySchema.parse(rawTaxonomy);

// Validate against the complete source. An override may borrow another post’s topic.
export function topicResolver(source: keyof typeof taxonomy, posts: { id: string; tags: { slug: string; name: string }[] }[], settings = taxonomy) {
	const { aliases, hidden, overrides } = settings[source];
	const names = new Map(posts.flatMap(p => p.tags.map(t => [t.slug, t.name] as const)));
	const selections = new Map(overrides.map(o => [o.slug, o.topics]));
	for (const slug of selections.keys()) {
		if (!posts.some(p => p.id === slug)) throw new Error(`${source} override references unknown post ${slug}`);
	}
	for (const id of [...Object.keys(aliases), ...hidden, ...overrides.flatMap(o => o.topics)]) {
		if (!names.has(id)) throw new Error(`${source} taxonomy references unknown topic ${id}`);
	}
	return ({ id, tags }: typeof posts[number]) => {
		const selected = selections.get(id) ?? tags.map(t => t.slug);
		return selected.filter(slug => !hidden.includes(slug)).map(slug => ({
			slug, name: Object.hasOwn(aliases, slug) ? aliases[slug] : names.get(slug)!,
		}));
	};
}

export const bookId = z.string().regex(/^[1-9]\d*$/);
export const bookSettingsSchema = z.strictObject({
	genres: choices,
	overrides: z.array(z.strictObject({ bookId, genre: key }))
		.refine(rows => unique(rows.map(r => r.bookId)), "Duplicate Book Id").default([]),
}).refine(s => s.overrides.every(o => s.genres.some(g => g.key === o.genre)), "Unknown genre");
export const bookSettings = bookSettingsSchema.parse(rawBooks);
