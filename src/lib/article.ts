import { load } from "cheerio";
import { GITHUB_USERNAME } from "./repositories.ts";

// Both feeds arrive as HTML. Contents and the article must share the final IDs.
export function prepareArticle(body: string, title: string, origin: string, simulator?: { live?: string; repo?: string }) {
	const $ = load(body, null, false);
	const headings: { slug: string; text: string }[] = [];
	const levels: number[] = [];
	const used = new Set<string>();
	const ids = new Set($("[id]").toArray().map(el => el.attribs.id));
	$("h2,h3,h4,h5,h6").each((_, el) => {
		const level = Number(el.name[1]);
		while (levels.length && levels.at(-1)! >= level) levels.pop();
		levels.push(level);
		el.name = "h" + (levels.length + 1);
		const base = el.attribs.id;
		if (!base) return;
		let slug = base;
		let suffix = 2;
		if (used.has(base)) {
			do slug = base + "-" + suffix++;
			while (ids.has(slug) || used.has(slug));
		}
		used.add(slug);
		el.attribs.id = slug;
		if (levels.length <= 2) headings.push({ slug, text: $(el).text().replace(/\s+/g, " ").trim() });
	});

	$("ul > ul, ol > ol, ul > ol, ol > ul").each((_, el) => {
		const parent = $(el).prev("li");
		if (parent.length) parent.append(el);
	});
	$("img:not([alt])").attr("alt", "");
	$("a[href]:has(img)").each((_, el) => {
		const link = $(el);
		if (!link.text().trim() && !link.attr("aria-label") && !link.find("img[alt]").attr("alt")) {
			link.attr("aria-label", "Open full-size image");
		}
	});
	$("iframe[src]").each((_, el) => {
		const frame = $(el);
		const host = new URL(el.attribs.src, origin).hostname;
		const width = Number(el.attribs.width), height = Number(el.attribs.height);
		if (["www.youtube.com", "embed.ted.com"].includes(host) && [width, height].every(n => Number.isSafeInteger(n) && n > 0)) {
			frame.addClass("video-player").css("aspect-ratio", width + " / " + height);
		}
		if (!el.attribs.title?.trim()) {
			const kind = new Map([
				["mapsengine.google.com", "Map"], ["www.slideshare.net", "Slides"], ["datawrapper.dwcdn.net", "Chart"],
			]).get(host) ?? host;
			frame.attr("title", kind + " — " + title);
		}
	});

	// These former portfolio paths now refer to the standalone experiment.
	$('a[href*="/ab-simulator/"]').each((_, el) => {
		const url = new URL(el.attribs.href, origin);
		if (url.origin !== origin || !["/ab-simulator/", "/projects/ab-simulator/"].includes(url.pathname)) return;
		if (!simulator?.live) { $(el).replaceWith($(el).contents()); return; }
		const text = $(el).text().toLowerCase();
		const target = text.includes("analysis") ? "/analysis/" : text.includes("dashboard") ? "/#dashboard-section" : "/";
		el.attribs.href = target === "/" && url.pathname.startsWith("/projects/") ? "/projects/#absim" : new URL(target, simulator.live).href;
	});
	// The simulator article links to its former repository and a retired architecture document.
	if (body.includes("/ab-simulator/")) {
		const docs = "/blob/main/docs/ARCHITECTURE.md";
		const links = $(`a[href^="https://github.com/${GITHUB_USERNAME}/"]`);
		const old = links.filter(`[href$="${docs}"]`).attr("href")?.slice(0, -docs.length);
		if (old) links.each((_, el) => {
			const { href } = el.attribs;
			if (href !== old && href !== old + docs) return;
			if (simulator?.repo) el.attribs.href = simulator.repo + (href === old ? "" : "#architecture");
			else $(el).replaceWith($(el).contents());
		});
	}
	return { headings, html: $.html() };
}
