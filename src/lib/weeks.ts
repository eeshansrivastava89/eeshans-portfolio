import { formatDate } from "./dates.ts";

const day = 86_400_000;

// Include the current partial week. Future dates have no cells or counts.
export function throughWeek(end: string) {
	const last = new Date(end + "T00:00:00Z");
	if (!Number.isFinite(last.getTime()) || last.toISOString().slice(0, 10) !== end) throw new Error("Invalid calendar end date");
	const offset = (last.getUTCDay() + 6) % 7;
	const start = new Date(last.getTime() - (51 * 7 + offset) * day);
	return weekAxis(start.toISOString().slice(0, 10), 51 * 7 + offset + 1);
}

export function weekAxis(start: string, length = 52 * 7) {
	const first = Date.parse(start + "T00:00:00Z");
	if (!Number.isFinite(first) || new Date(first).toISOString().slice(0, 10) !== start) throw new Error("Invalid start date");

	const dates = Array.from({ length }, (_, i) => new Date(first + i * day));
	const weeks = dates.filter((_, i) => i % 7 === 0);
	const ticks = weeks.map(date => {
		const month = date.getUTCMonth() - weeks[0].getUTCMonth();
		return {
			label: date.getUTCDate() <= 7 ? date.toLocaleString("en-US", {month: "short", timeZone: "UTC"}) : "",
			quarter: month % 3 === 0,
		};
	});
	return {
		dates, ticks,
		labels: dates.map(d => formatDate(d)),
		range: `${formatDate(dates[0])} – ${formatDate(dates.at(-1)!)}`,
	};
}

export type WeekAxis = ReturnType<typeof weekAxis>;

export function calendarRows(axis: WeekAxis, daily: ReadonlyMap<string, number>) {
	return axis.dates.slice(0, 7).map((date, offset) => ({
		label: date.toLocaleString("en-US", {weekday: "short", timeZone: "UTC"}),
		values: axis.dates.filter((_, i) => i % 7 === offset).map(day => {
			const key = day.toISOString().slice(0, 10);
			const count = daily.get(key);
			if (count === undefined) throw new Error(`Missing calendar day ${key}`);
			return count;
		}),
	}));
}
