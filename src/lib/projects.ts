import { z } from "zod";
import type { Repository } from "./repositories.ts";
import { site } from "../data/settings.ts";

const text = z.string().trim().min(1);
const https = z.url({ protocol: /^https$/ }).refine(url => {
	const { username, password } = new URL(url);
	return !username && !password;
}, "Credentials are not public links");

export const projectSchema = z.strictObject({
	title: text,
	tagline: text,
	what: text,
	kind: z.enum(site.kinds.map(k => k.key)),
	stage: z.enum(site.stages.map(s => s.key)),
	stack: z.array(text).min(1),
	glyph: text,
	hidden: z.boolean(),
	repository: z.hash("sha256"),
	live: https.optional(),
	npm: text.regex(/^(?:@[a-z0-9_-]+\/)?[a-z0-9][a-z0-9._-]*$/).optional(),
	version: text.regex(/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/).optional(),
	media: z.strictObject({
		poster: text.regex(/^\/videos\/[\w-]+\.(jpg|png|webp|avif)$/),
		video: text.regex(/^\/videos\/[\w-]+\.mp4$/).optional(),
		webm: text.regex(/^\/videos\/[\w-]+\.webm$/).optional(),
	}).optional(),
	note: z.strictObject({ label: text, text }).optional(),
});

const reserved = new Set(["main", "built", "github", "timeline"]);
export function projectCatalog<T extends { id: string; hidden: boolean; repository: string }>(
	entries: T[], inventory: ReadonlyMap<string, Repository>,
) {
	const used = new Set<string>();
	const visible = new Map<string, T>();
	const ids = new Set<string>();
	for (const entry of entries) {
		const { id } = entry;
		if (!/^[a-z][a-z0-9-]*$/.test(id) || reserved.has(id)) throw new Error("Invalid or reserved project ID " + id);
		if (ids.has(id)) throw new Error("Duplicate project ID " + id);
		ids.add(id);
		if (used.has(entry.repository)) throw new Error("Duplicate GitHub repository for " + id);
		used.add(entry.repository);
		if (entry.hidden) continue;
		if (inventory.has(entry.repository)) visible.set(id, entry);
		else console.warn("Omitting project " + id + " — check repository ownership and token access.");
	}
	const home = site.selectedProjects.map((id, index) => {
		const match = visible.get(id);
		if (!match) throw new Error(`selectedProjects[${index}] missing or hidden project ${id}`);
		return match;
	});
	return { projects: [...visible.values()], home };
}
