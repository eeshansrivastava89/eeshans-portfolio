import { githubToken } from "@/lib/repositories";
import { getProjects } from "./content";
import { getGitHubData } from "@/lib/github";
import { createHistoryLoader, newestFirst } from "@/lib/project-history";
import { calendarRows, throughWeek } from "@/lib/weeks";
import { site } from "./settings";

// Vite keeps this module's hot data across CMS saves, until the dev server stops.
const history = createHistoryLoader(import.meta.env.DEV ? import.meta.hot?.data : undefined);

export async function getWork() {
	const [{ projects, inventory }, profile] = await Promise.all([getProjects(), getGitHubData()]);
	const days = profile.weeks.flatMap(w => w.contributionDays);
	const axis = throughWeek(days.at(-1)!.date);
	const calendar = calendarRows(axis, new Map(days.map(d => [d.date, d.contributionCount])));
	const token = githubToken();
	const records = [];
	// GitHub recommends sequential REST requests. Keep private lookups out of the returned data.
	for (const project of projects) {
		const source = inventory.get(project.repository)!;
		const activity = await history(project, axis, source.fullName, token);
		const status = { private: source.private, archived: source.archived };
		records.push({ ...project, status, activity, last: activity.last });
	}

	const stages = site.stages.map(s => s.key);
	const rows = records.map(p => ({
		label: p.title, id: p.id, stage: p.stage, values: p.activity.weeks, first: p.activity.first,
	})).sort((a, b) => stages.indexOf(a.stage.key) - stages.indexOf(b.stage.key)
		|| (a.first ?? "~").localeCompare(b.first ?? "~") || a.id.localeCompare(b.id));
	return { profile, calendar, axis, rows, projects: records.sort(newestFirst) };
}
