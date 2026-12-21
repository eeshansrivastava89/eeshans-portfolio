import { createHash } from "node:crypto";
import { z } from "zod";

export const GITHUB_USERNAME = "eeshansrivastava89";

export function githubToken() {
	const token = import.meta.env?.GITHUB_TOKEN || process.env.GITHUB_TOKEN;
	if (!token?.trim()) throw new Error("GITHUB_TOKEN not available");
	return token;
}

// Never forward GitHub response bodies, repository paths or request exceptions to logs.
export async function githubPage(path: string, token: string, failure: string, request: typeof fetch) {
	if (!token.trim()) throw new Error("Missing GitHub build token");
	const response = await request("https://api.github.com/" + path, {
		headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
		redirect: "error", signal: AbortSignal.timeout(30000),
	}).catch(() => { throw new Error(failure); });
	const body = await response.json().catch(() => { throw new Error(failure); });
	const next = response.headers.get("link")?.includes('rel="next"');
	if (next && (!Array.isArray(body) || body.length !== 100)) throw new Error(failure);
	return { body, next, status: response.status };
}

const pageSchema = z.array(z.object({
	id: z.int().positive(),
	owner: z.object({ login: z.literal(GITHUB_USERNAME) }),
	name: z.string().regex(/^(?!\.{1,2}$)[\w.-]+$/),
	private: z.boolean(),
	visibility: z.enum(["private", "public"]),
	archived: z.boolean(),
	fork: z.boolean(),
})).min(1).max(100);

export type Repository = { fullName: string; private: boolean; archived: boolean; fork: boolean };

export async function listRepositories(token: string, request = fetch) {
	const inventory = new Map<string, Repository>();
	const names = new Set<string>();
	for (let page = 1; ; page++) {
		const failure = "Incomplete GitHub repository inventory at page " + page;
		const { body, next, status } = await githubPage(
			"user/repos?affiliation=owner&visibility=all&per_page=100&sort=full_name&direction=asc&page=" + page,
			token, failure, request,
		);
		if (status !== 200) throw new Error(failure + " (HTTP " + status + ")");
		const result = pageSchema.safeParse(body);
		if (!result.success) throw new Error(failure);
		for (const repo of result.data) {
			// A rename preserves the key. A new repository at the same URL gets a different key.
			const key = createHash("sha256").update("github:repository:" + repo.id).digest("hex");
			const name = repo.name.toLowerCase();
			if (names.has(name) || inventory.has(key) || repo.private !== (repo.visibility === "private"))
				throw new Error(failure);
			names.add(name);
			inventory.set(key, {
				fullName: GITHUB_USERNAME + "/" + repo.name,
				private: repo.private, archived: repo.archived, fork: repo.fork,
			});
		}
		if (!next) return inventory;
	}
}
