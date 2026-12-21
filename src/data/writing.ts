import { getCollection } from "astro:content";
import { yearOf } from "@/lib/dates";
import { site, taxonomy, topicResolver } from "./settings";

export const minutes = (words: number) => Math.max(1, Math.round(words / 230));
export type Feed = keyof typeof site.channels;
export const feedKeys = { writing: "substack", blog: "wordpress" } as const;

const newest = (a: { date: Date }, b: { date: Date }) => b.date.getTime() - a.date.getTime();

export async function entriesFor(feed: Feed) {
	const collection = feed === "blog" ? await getCollection("blog") : await getCollection("posts");
	const posts = collection.map(({ id, data }) => ({ id, data, tags: "categories" in data ? data.categories : data.tags }));
	const topicsFor = topicResolver(feed, posts);
	return posts.filter(p => !p.data.draft).map(({ id: slug, data, tags }) => {
		const date = data.createdAt;
		return {
			feed, slug, date, data, year: yearOf(date), tags,
			title: data.title, label: site.channels[feed], excerpt: data.description,
			words: data.body.replace(/<[^>]+>/g, " ").match(/\S+/g)?.length ?? 0,
			topics: topicsFor({ id: slug, tags }),
		};
	}).sort(newest);
}

export type Entry = Awaited<ReturnType<typeof entriesFor>>[number];

export async function allWriting() {
	const feeds = await Promise.all([entriesFor("writing"), entriesFor("blog")]);
	return feeds.flat().sort(newest);
}

export function archiveLinks(entries: Entry[]) {
	const links = new Map<string, { href: string; label: string; count: number; value: string; year: boolean }>();
	for (const { feed, year, tags } of entries) {
		const group = feed === "blog" ? "category" : "tag";
		const add = (href: string, label: string, value: string, year = false) => {
			const current = links.get(href);
			if (current) current.count++;
			else links.set(href, { href, label, value, year, count: 1 });
		};
		add(`/${feed}/${year}/`, String(year), String(year), true);
		for (const { slug, name } of tags) {
			add(`/${feed}/${group}/${slug}/`, taxonomy[feed].aliases[slug] ?? name, slug);
		}
	}
	return [...links.values()];
}

export async function archivePaths(feed: Feed, param: "year" | "category" | "tag") {
	const entries = await entriesFor(feed);
	const links = archiveLinks(entries);
	const years = param === "year";
	return links.filter(link => link.year === years).map(link => ({
		params: { [param]: link.value },
		props: {
			feed, links, link,
			entries: entries.filter(e => years ? String(e.year) === link.value : e.tags.some(t => t.slug === link.value)),
		},
	}));
}
