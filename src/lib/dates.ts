// Both writing feeds treat source dates as UTC, including at year boundaries.
export const yearOf = (date: Date) => date.getUTCFullYear();

const options = { month: "short", day: "numeric", timeZone: "UTC" } as const;
const full = new Intl.DateTimeFormat("en-US", { ...options, year: "numeric" });
const compact = new Intl.DateTimeFormat("en-US", options);

export function formatDate(date: Date, includeYear = true) {
	return (includeYear ? full : compact).format(date);
}
