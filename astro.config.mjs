import { defineConfig, envField } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { readFile } from "node:fs/promises";
import { parse, stringify } from "yaml";
import sirv from "sirv";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
	site: "https://eeshans.com",
	output: "static",
	server: {
		host: "127.0.0.1",
		port: 4321,
	},
	integrations: [
		mdx(),
		sitemap(),
	],
	env: {
		schema: {
			GITHUB_TOKEN: envField.string({
				access: "secret",
				context: "server",
				optional: true,
			}),
			PUBLIC_ENABLE_ANALYTICS: envField.string({
				access: "public",
				context: "client",
				optional: true,
			}),
			PUBLIC_POSTHOG_KEY: envField.string({
				access: "public",
				context: "client",
				optional: true,
			}),
			PUBLIC_POSTHOG_HOST: envField.string({
				access: "public",
				context: "client",
				optional: true,
			}),
			PUBLIC_POSTHOG_UI_HOST: envField.string({
				access: "public",
				context: "client",
				optional: true,
			}),
			PUBLIC_ANALYTICS_ALLOWED_HOSTS: envField.string({
				access: "public",
				context: "client",
				optional: true,
			}),
		},
	},
	// Legacy /posts URLs are handled at the host layer (Dockerfile nginx rule).
	// A wildcard here would be baked into the static output as a literal
	// `posts/**/index.html` and never match a real slug.
	vite: {
		plugins: [
			tailwindcss(),
			{
				name: "local-editor",
				configureServer(server) {
					const { middlewares, config } = server;
					if (config.server.host !== "127.0.0.1") return;
					middlewares.use("/admin/config.yml", async (req, res) => {
						res.setHeader("Cache-Control", "no-store");
						if (req.headers.host !== "127.0.0.1:" + config.server.port ||
							req.headers["sec-fetch-site"] !== "same-origin") {
							res.writeHead(403).end();
							return;
						}
						try {
							const { listRepositories, githubToken } = await server.ssrLoadModule("/src/lib/repositories.ts");
							const inventory = await listRepositories(githubToken());
							const cms = parse(await readFile("cms/config.yml", "utf8"));
							const projects = cms.collections.find(c => c.name === "projects");
							const picker = projects.field_groups.flatMap(g => g.fields).find(f => f.name === "repository");
							picker.options = Array.from(inventory, ([value, repo]) => ({
								value,
								label: [repo.fullName.split("/")[1], repo.private ? "Private" : "Public",
									repo.archived && "Archived", repo.fork && "Fork"].filter(Boolean).join(" · "),
							}));
							res.setHeader("Content-Type", "application/yaml");
							res.end(stringify(cms));
						} catch {
							res.writeHead(503).end("Cannot load editor. Check GitHub access and CMS configuration.");
						}
					});
					middlewares.use("/admin", sirv("cms", { dev: true }));
				},
			},
		],
		server: {
			strictPort: true,
		},
	},
});