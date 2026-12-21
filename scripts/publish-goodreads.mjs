import { execFileSync } from "node:child_process";
import { lstatSync, mkdtempDisposableSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { load } from "cheerio";
import { siteConfig } from "../src/data/config.ts";
import { GITHUB_USERNAME } from "../src/lib/repositories.ts";

const folder = "data/goodreads";
const files = [folder + "/library.csv", folder + "/snapshot.json"];
const repository = GITHUB_USERNAME + "/eeshans-portfolio";

export function saveShelf(root, { library, metadata }) {
	const [file, info] = files.map(name => join(root, name));
	const previous = JSON.parse(readFileSync(info, "utf8"));
	if (readFileSync(file, "utf8") === library &&
		JSON.stringify(previous) === JSON.stringify({ ...metadata, fetchedAt: previous.fetchedAt })) return 0;
	writeFileSync(file + ".tmp", library, { flag: "wx" });
	writeFileSync(info + ".tmp", JSON.stringify(metadata, null, 2) + "\n", { flag: "wx" });
	renameSync(file + ".tmp", file);
	renameSync(info + ".tmp", info);
	return 1;
}

// Never include git/gh output, credentials or snapshot contents in Loops errors.
function command(cwd, program, ...args) {
	try {
		return execFileSync(program, args, { cwd, encoding: "utf8", stdio: "pipe", timeout: 60000,
			env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" } }).trimEnd();
	} catch {
		throw Error("Goodreads " + program + " " + args[0] + " failed. Check GitHub access and main, then retry.");
	}
}

const gitIn = root => (...args) => command(root, "git", ...args);

export function pushShelf(root) {
	const git = gitIn(root);
	git("add", "--", ...files);
	const staged = git("diff", "--cached", "--no-renames", "--name-only", "-z").split("\0").filter(Boolean);
	if (!staged.length || staged.some(name => !files.includes(name))) throw Error("Unexpected Goodreads publish paths.");
	// Only this disposable checkout uses the GitHub CLI login and public noreply address.
	git("config", "user.name", GITHUB_USERNAME);
	git("config", "user.email", GITHUB_USERNAME + "@users.noreply.github.com");
	git("config", "credential.helper", "");
	git("config", "credential.https://github.com.helper", "!gh auth git-credential");
	git("commit", "-m", "Refresh Goodreads shelf", "--", ...files);
	git("push", "origin", "HEAD:refs/heads/main");
}

function latestDeploy() {
	const runs = command(tmpdir(), "gh", "run", "list", "--repo", repository, "--workflow", "deploy.yml",
		"--branch", "main", "--limit", "1", "--json", "headSha,status,conclusion");
	return JSON.parse(runs)[0];
}

export function matchesShelf(html, metadata) {
	const $ = load(html);
	const books = $("template[data-key^='book-']").toArray();
	const expected = new Map(Object.entries(metadata.details));
	return books.length === expected.size && books.every(el => {
		const id = el.attribs["data-key"].slice(5);
		const detail = expected.get(id);
		if (!detail) return false;
		expected.delete(id);
		const content = $(el).contents();
		const ratings = content.find(".book-info p").first().text();
		return content.find(".book-review p").text() === (detail.review ?? "") &&
			(!detail.ratings || ratings.includes("· " + detail.ratings.toLocaleString("en-US") + " rating"));
	});
}

async function liveShelf(metadata) {
	const response = await fetch(siteConfig.url + "/books/", { redirect: "error", signal: AbortSignal.timeout(15000) });
	return response.ok && matchesShelf(await response.text(), metadata);
}

// A later push or the scheduled rebuild can ship the same shelf. Compare the
// complete Git tree for this directory, then check what visitors receive.
async function verifyRelease(git, metadata, latest, live) {
	const expected = git("rev-parse", "HEAD:" + folder);
	let seen, matches;
	const until = Date.now() + 10 * 60_000;
	while (Date.now() < until) {
		const run = latest();
		if (run?.status === "completed" && /^[a-f0-9]{40}$/.test(run.headSha)) {
			if (seen !== run.headSha) {
				seen = run.headSha;
				if (seen !== git("rev-parse", "HEAD")) git("fetch", "--depth=1", "origin", seen);
				matches = git("rev-parse", seen + ":" + folder) === expected;
			}
			if (matches) {
				if (run.conclusion !== "success") throw Error("Goodreads deployment failed. Check the main workflow.");
				if (await live(metadata)) return;
			}
		}
		await wait(15_000);
	}
	throw Error("Goodreads release not verified. Check the main workflow and live Books page.");
}

export async function publish(shelf, { remote = "https://github.com/" + repository + ".git",
	latest = latestDeploy, live = liveShelf } = {}) {
	using checkout = mkdtempDisposableSync(join(tmpdir(), "goodreads-"));
	const git = gitIn(checkout.path);
	git("clone", "--branch", "main", "--depth=1", "--filter=blob:none", "--sparse", remote, ".");
	git("sparse-checkout", "set", folder);
	if (!["data", folder].every(name => lstatSync(join(checkout.path, name)).isDirectory()) ||
		!files.every(name => lstatSync(join(checkout.path, name)).isFile())) throw Error("Invalid Goodreads checkout.");
	const updated = saveShelf(checkout.path, shelf);
	if (updated) pushShelf(checkout.path);
	await verifyRelease(git, shelf.metadata, latest, live);
	return updated;
}
