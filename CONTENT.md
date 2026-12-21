# Editing the portfolio

## Edit locally

1. Run `pnpm dev` from the portfolio checkout. Keep the terminal open.
2. Open the [editor](http://127.0.0.1:4321/admin/) in desktop Chromium and the [live site](http://127.0.0.1:4321/) in another tab.
3. Choose **Work with Local Repository**. Select the project root containing `.git`, `package.json` and `src`. Allow file edits for that folder. If prompted, click **Get Started**.
4. Open **Settings → Site → Home**. Expand **Introduction and buttons**. Edit the headline or introduction, click **Save**, and check the live site tab.
5. Check the changed files with `git status --short`. Review edits before committing or publishing. Stop the development server with Ctrl+C when finished.

Sveltia saves to the selected checkout. Leave **Commit Changes to Git** off. Saving does not push or deploy. The [field configuration](cms/config.yml) identifies the repository for Sveltia's [local folder workflow](https://sveltiacms.app/docs/workflows/local). Editing requires no GitHub sign-in. Treat Markdown and MDX as trusted code.

Use the development server for editing. Static builds and `pnpm preview` have no editor and do not follow changes to source files. If the folder button is disabled, open the address in desktop Chromium. If a validation error appears, correct the indicated field and save again.

## Editing map

Open [Settings → Site](http://127.0.0.1:4321/admin/#/collections/settings/entries/site) and select a tab. Expand a row to edit it. **Save** applies changes across all seven tabs. Use the live site tab for layout previews. Book genres, writing topics and the About biography are separate entries in Settings.

On desktop, the Projects, Work and school, and Recognition tables show key fields beside each entry. Choose **List View** for simpler rows. Smaller screens use the list automatically. The editor remembers your last tab. Use **Basics** to start a project or role. Switch between **Edit** and **Preview** to check Markdown.

| Change | Source | What to keep stable |
| --- | --- | --- |
| Home introduction, buttons, featured projects and recent books | [Site](src/content/settings/site.json) → Home | Pick three distinct visible projects. Drag to change their order. |
| Page titles, menu order and “Jump to” | Site → Navigation | Titles also control the Writing and Books headings on Home. Reordering keeps URLs intact. |
| Project and book section names | Site → Projects or Books → Section headings and jump links | Each name also labels its jump link. Empty sections have no link. Books switches to the last read heading when no book is in progress. |
| Page introductions and follow buttons | Site → Writing, Projects or Books | Home has separate, shorter button labels. |
| Writing filters and related articles heading | Site → Writing | Channel labels also appear on articles. |
| Footer headings and publication descriptions | Site → Footer | Edit The Asymptotic or Eeshan’s Blog independently. Both descriptions are required. |
| Feed URLs, social profiles, author and description | [Site constants](src/data/config.ts) | Keep the canonical origin aligned with [Astro](astro.config.mjs). |
| Project details | [Projects](src/content/projects/) | The filename without the Markdown extension is the permanent ID. The page reserves main, built, github and timeline. |
| About | [Bio](src/content/other/about.mdx) and [portrait](public/images/art-profile-eeshan.jpeg) | Edit the text in Settings → About biography. Change section headings in Site → About. |
| Work and school | [Experience](src/content/experience/) | In Basics, choose Work or School, enter the organization, role or degree, dates and display order. Details holds the description, Markdown and logo filename from `public/logos/`. |
| Recognition | [Impact](src/content/impact/) | Use Show on site and Display order for the group. Expand an entry by title to edit its context or link. Lower numbers appear first. |
| Writing overrides | [Topics](src/content/settings/taxonomy.json) | Key aliases and hidden topics by source slug. Each override references a post and topics from the same feed. Unknown references fail the build. Original archive URLs remain intact. |
| Book genres and assignments | [Book genres](src/content/settings/books.json) | Match Goodreads Book Id strings to genre keys. Keep the IDs stable when changing labels. |

## Projects

Open [Projects](http://127.0.0.1:4321/admin/#/collections/projects) in Sveltia. Reload the editor after a repository is created, renamed or transferred. The local server uses `GITHUB_TOKEN` to list repositories owned by the configured GitHub account, including private repositories, archives and forks. The token stays on the server.

The [local Projects preview](http://127.0.0.1:4321/projects/) checks saved edits and GitHub visibility on every visit. It loads each repository’s commit history once per dev server session. Restart the server to pick up new commits. Production builds always fetch fresh history.

- **Check repository status.** In Table View the **GitHub** column shows the current repository name, access and any archive or fork labels. On narrow screens, open **Basics** to see these details. Cards use a lock for private repositories and a box for archives. The drawer spells out each label. GitHub supplies these attributes independently of project stage and site visibility.
- **Show or hide a project.** Open the entry, choose **Basics**, change **Hide from site** and save. To hide a featured project, replace it first under **Settings → Site → Home → Featured projects**. Home requires three visible selections.
- **Add a project.** Choose **Create New Entry → Basics → GitHub repository**. Select an unused repository. New projects start hidden. Complete the title, summary, category and stage. Choose an ID starting with a lowercase letter and use lowercase letters, digits and hyphens. The filename preserves the ID after creation.
- **Finish the entry.** Fill in the description under **Details**, tools under **Links & tools**, and cover symbol under **Media**. Markdown, closing note, website, package, version and videos are optional. A note needs both a label and text. Media needs a poster in `public/videos/`. The `Live` stage controls the green indicator independently of the website link. Edit stage and category labels under **Settings → Site → Projects**.
- **Check publication.** Turn off **Hide from site**, save and review the [local project page](http://127.0.0.1:4321/projects/). Visible private projects expose the copy you enter and aggregate commit activity. Only public repositories get an automatic Source link. Keep private identifiers out of your copy, URLs, media and project IDs. Saving changes only the checkout.

Each project stores a fingerprint of the GitHub repository ID. Renaming a repository preserves the match. Recreating the same name requires a fresh selection. The site omits a missing match with a build warning. A missing Home selection, duplicate repository, failed inventory or failed history request stops the build. Check token access before changing a missing selection.

Builds use the same token for profile data, repository metadata and read access to commits. Production supplies it via the existing `BUILD_GITHUB_TOKEN` secret. Use read-only access where possible. History counts non-merge commits from all authors on each visible default branch in UTC. The timeline and profile calendar start on Monday and end on the latest reported day. The contribution count covers the displayed cells.

## Refreshing sources

- **Technical** reads `.cache/substack-feed.json`. The existing Worker supplies `pnpm refresh:substack`.
- **Personal** reads `src/content/blog/*.json` from `pnpm refresh:wordpress`. File names preserve exact slugs including Unicode. The main workflow runs both jobs on schedule. Edit the source platforms or overrides to keep changes through refreshes.
- **Reading** reads the [sanitized CSV](data/goodreads/library.csv) with [snapshot metadata](data/goodreads/snapshot.json). The Mini checks both daily at 6:10 a.m. Pacific. Home uses confirmed finish dates. The year rail also includes logged dates and labels them. The publication timeline includes dated books on the current and read shelves. Keep the timestamp, shelf counts and cover URLs keyed by Book Id consistent with the same export. Supply shelves in display order, most recent first. If Date Read is missing, Date Added counts as logged. A review ID is independent of Book Id. Missing covers use the title.

Edit ratings and your reviews on Goodreads. Use Sveltia for genre overrides. [The sync](scripts/sync-goodreads.mjs) matches the library to paginated shelf rows by Book Id and validates independent shelf counts. The drawer shows your review as plain text, hides marked spoilers, and displays available likes, comment counts, community ratings and edition details. No private notes, other readers’ comments or raw exports are written to the repository.

Keep Ardia running on the Mac mini. If the session expires, sign back into [Goodreads](https://www.goodreads.com/review/import) in Ardia. In Loops → Settings → Jobs, select **Sync Goodreads** and **Run now**. **Run now can publish your reviews and ratings.** The [publisher](scripts/publish-goodreads.mjs) compares the validated files with current main in a temporary checkout. Only changed Goodreads files go to GitHub. The existing workflow deploys them to Fly. The local CMS checkout stays untouched, so its preview can lag behind the live shelf.

The watchdog sends a WhatsApp alert on failure and one on verified recovery. In Loops, `updated: 1` means a data commit was pushed. `verified: 1` means the workflow succeeded with the expected shelf and the live Books page matched. A retry compares against GitHub again and checks delivery even if no files changed. If the push succeeded but deployment failed, the existing scheduled rebuild can publish the same commit. Retry the job after the build succeeds to confirm recovery.

## Review

Run `pnpm test`, `pnpm astro check` and `pnpm build`. Review the resulting routes at mobile and desktop widths in both themes. Check links, filters, media playback and drawer navigation. A push to main can publish the change.
