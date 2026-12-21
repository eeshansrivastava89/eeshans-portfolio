import test from "node:test";
import assert from "node:assert/strict";
import { publicationTimeline, yearLabel } from "../src/lib/publications.ts";

test("the publication axis handles missing dates, BCE, repeated years and dates beyond the sample", () => {
	assert.equal(publicationTimeline([{ published: null }]), null);
	assert.equal(yearLabel(-350), "350 BC");
	const years = [2000, -790, -350, 3000, 2029, 2030, 2029, 2029, 2029, null];
	const { items, width, ticks } = publicationTimeline(years.map(published => ({ published })));
	assert.equal(items.length, years.length - 1);
	for (const [i, item] of items.entries()) {
		assert.ok(item.left >= 0 && item.left + 50 < width);
		for (const other of items.slice(0, i)) assert.ok(other.top !== item.top || item.left - other.left >= 56);
	}
	assert.ok(ticks.every((t, i) => !i || t.left - ticks[i - 1].left >= 64));
});
