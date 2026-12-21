import rss from "@astrojs/rss";
import { siteConfig } from "@/data/config";
import { allWriting } from "@/data/writing";

export async function GET() {
	const entries = await allWriting();
	return rss({
		title: siteConfig.title,
		description: siteConfig.description,
		site: siteConfig.url,
		items: entries.map(({ title, excerpt, date, feed, slug }) => ({
			title, description: excerpt, pubDate: date, link: `/${feed}/${slug}`,
		})),
	});
}
