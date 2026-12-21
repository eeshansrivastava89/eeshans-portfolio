# [eeshans.com](https://eeshans.com)

My portfolio and writing archive. The home page brings together recent essays, selected projects and books.

- **Writing** combines [The Asymptotic](https://theasymptotic.substack.com) and [Eeshan’s Blog](https://eeshan89.wordpress.com). The original article URLs, yearly archives and topic archives stay available.
- **Work** pairs a project gallery with repository activity and my GitHub contribution calendar.
- **Reading** shows a dated library snapshot with a filterable shelf and publication timeline.
- **About** covers my background, work, education and recognition.

## Local development

Use Node 24 and the pnpm version in `package.json`. Set `GITHUB_TOKEN` in the build environment for read access to public GitHub profile and commit data. Keep tokens out of version control.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Sveltia](http://127.0.0.1:4321/admin/) in desktop Chromium and the [live site](http://127.0.0.1:4321/) in a second tab. Choose **Work with Local Repository** and select this checkout. See the [editing guide](CONTENT.md) for the content map. The editor and its assets are local development tools.

Run `pnpm test`, `pnpm astro check` and `pnpm build` before review. The build reads the two writing snapshots and the library from disk, refreshes GitHub data, and checks rendered IDs and internal links. `pnpm preview` serves the static build. Verify redirects and custom 404 responses against the Nginx rules in [Dockerfile](Dockerfile).

Analytics stays off unless `PUBLIC_ENABLE_ANALYTICS=true`, `PUBLIC_POSTHOG_KEY` and `PUBLIC_POSTHOG_HOST` are set, and the current hostname matches a comma-separated entry in `PUBLIC_ANALYTICS_ALLOWED_HOSTS`. Leave analytics disabled for local previews.

Astro generates static HTML, RSS and a sitemap. [GitHub Actions](.github/workflows/deploy.yml) refreshes both writing sources every four hours and deploys main to Fly.io. The public pages use system fonts and shared CSS.
