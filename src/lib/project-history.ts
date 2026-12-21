import { LRUCache } from "lru-cache";
import { z } from "zod";
import { githubPage } from "./repositories.ts";
import type { WeekAxis } from "./weeks.ts";

const sha = z.string().regex(/^[a-f0-9]{40}$/);
const pageSchema = z.array(z.object({
	sha,
	parents: z.array(z.object({ sha })),
	commit: z.object({ committer: z.object({ date: z.iso.datetime({ offset: true }) }) }),
})).min(1).max(100);

type History = ReturnType<typeof fetchHistory>;
type PreviewState = { repositoryHistory?: LRUCache<string, Awaited<History>, () => History> };

// Cache daily totals for the dev session. Project edits and calendar changes stay live.
export function createHistoryLoader(preview?: PreviewState) {
	const cache = preview && (preview.repositoryHistory ??= new LRUCache({
		max: 100,
		fetchMethod: (_key, _old, { context }) => context(),
	}));
	return async ({ id, repository }: { id: string; repository: string }, axis: WeekAxis, lookup: string, token: string, request = fetch) => {
		const load = () => fetchHistory(id, lookup, token, request);
		const { daily, ...summary } = await (cache ? cache.forceFetch(repository, { context: load }) : load());
		const weeks = axis.ticks.map(() => 0);
		axis.dates.forEach((date, i) => {
			weeks[Math.floor(i / 7)] += daily.get(date.toISOString().slice(0, 10)) ?? 0;
		});
		return { id, ...summary, weeks };
	};
}

async function fetchHistory(id: string, lookup: string, token: string, request: typeof fetch) {
	if (!lookup || !/^[\w-]+\/[\w.-]+$/.test(lookup) || lookup.endsWith("/.") || lookup.endsWith("/.."))
		throw new Error(`Missing or invalid repository for ${id}`);

	const daily = new Map<string, number>();
	const seen = new Set<string>();
	let commits = 0;
	let first: string | null = null;
	let last: string | null = null;
	let head = "";
	for (let page = 1; ; page++) {
		// First page uses the default branch. Pin subsequent pages to the same tip.
		const params = new URLSearchParams({ per_page: "100", page: String(page) });
		if (head) params.set("sha", head);
		const failure = `Incomplete history for ${id} at page ${page}`;
		const { body, status, next } = await githubPage("repos/" + lookup + "/commits?" + params, token, failure, request);
		if (page === 1 && status === 409 && body?.message === "Git Repository is empty.") {
			return { empty: true, commits, first, last, daily };
		}
		if (status !== 200) throw new Error(`${failure} (HTTP ${status})`);
		const result = pageSchema.safeParse(body);
		if (!result.success) throw new Error(failure);
		head ||= result.data[0].sha;
		for (const item of result.data) {
			if (seen.has(item.sha)) throw new Error(failure);
			seen.add(item.sha);
			if (item.parents.length > 1) continue;
			const iso = new Date(item.commit.committer.date).toISOString();
			commits++;
			if (!first || iso < first) first = iso;
			if (!last || iso > last) last = iso;
			const day = iso.slice(0, 10);
			daily.set(day, (daily.get(day) ?? 0) + 1);
		}
		if (!next) break;
	}
	return { empty: false, commits, first, last, daily };
}

export function newestFirst(a: { id: string; last: string | null }, b: { id: string; last: string | null }) {
	return (b.last ?? "").localeCompare(a.last ?? "") || a.id.localeCompare(b.id, "en");
}
