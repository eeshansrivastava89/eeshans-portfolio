import { getCollection } from "astro:content";
import { projectCatalog } from "@/lib/projects";
import { githubToken, listRepositories } from "@/lib/repositories";
import { site } from "./settings";

let buildInventory: ReturnType<typeof listRepositories> | undefined;

export async function getProjects() {
	// Share one scan across static pages. Each live preview must reflect current GitHub visibility.
	const scan = buildInventory ?? listRepositories(githubToken());
	if (import.meta.env.PROD) buildInventory = scan;
	const [inventory, entries] = await Promise.all([scan, getCollection("projects")]);
	const catalog = projectCatalog(entries.map(entry => {
		const { id, data } = entry;
		const source = inventory.get(data.repository);
		const kind = site.kinds.find(k => k.key === data.kind)!;
		const stage = site.stages.find(s => s.key === data.stage)!;
		return {
			...data, id, entry, kind: kind.label, kindKey: kind.key, hue: kind.hue, stage,
			repo: source && !source.private ? "https://github.com/" + source.fullName : undefined,
			poster: data.media?.poster,
		};
	}), inventory);
	return { ...catalog, inventory };
}
