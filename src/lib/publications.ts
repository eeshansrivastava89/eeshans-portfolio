// Compress the long tail of older editions while keeping recent decades legible.
const stops = [[-400, 0], [1500, 360], [1800, 900], [1900, 1400], [1950, 2100], [2000, 2900], [2030, 4580]];
function position(year: number) {
	const i = Math.max(1, Math.min(stops.length - 1, stops.filter(([y]) => y < year).length));
	const [from, left] = stops[i - 1];
	const [to, right] = stops[i];
	return left + (year - from) / (to - from) * (right - left);
}

export const yearLabel = (year: number) => year < 0 ? `${-year} BC` : year === 0 ? "AD 1" : String(year);

export function publicationTimeline<T extends { published: number | null }>(books: T[]) {
	const dated = books.flatMap(book => book.published ? [{ book, year: book.published }] : [])
		.sort((a, b) => a.year - b.year);
	if (!dated.length) return null;
	const first = dated[0].year;
	const last = dated.at(-1)!.year;
	const x = (year: number) => 48 + position(year) - position(first);
	const lanes: number[] = [];
	const items = dated.map(({ book, year }) => {
		const center = x(year);
		const free = lanes.findIndex(right => right + 56 <= center);
		const lane = free === -1 ? lanes.length : free;
		lanes[lane] = center;
		return { book, year, left: center - 25, top: 20 + lane * 82 };
	});
	const ticks = [first];
	for (const year of [0, 500, 1000, 1500, 1600, 1700, 1800, 1850, 1900, 1925, 1950, 1975, 2000, 2005, 2010, 2015, 2020, 2025, last]) {
		if (year <= last && x(year) - x(ticks.at(-1)!) >= 64) ticks.push(year);
	}
	return { items, ticks: ticks.map(year => ({ year, left: x(year) })), lanes: lanes.length, width: x(last) + 54 };
}
