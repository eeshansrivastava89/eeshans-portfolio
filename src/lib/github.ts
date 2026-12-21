import { refreshSnapshot } from "./build-cache";
import { githubToken, GITHUB_USERNAME } from "./repositories.ts";

export interface ContributionDay {
	date: string;
	contributionCount: number;
}

export interface ContributionWeek {
	contributionDays: ContributionDay[];
}

export interface GitHubData {
	followers: number;
	publicRepos: number;
	totalStars: number;
	weeks: ContributionWeek[];
}

const CONTRIBUTION_QUERY = `
query($username: String!) {
  user(login: $username) {
    followers { totalCount }
    publicRepositories: repositories(privacy: PUBLIC) { totalCount }
    starsReceived: repositories(privacy: PUBLIC, first: 100, orderBy: {field: STARGAZERS, direction: DESC}) {
      nodes { stargazerCount }
    }
    contributionsCollection {
      contributionCalendar {
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
  }
}
`;

async function fetchGitHubGraphQL(): Promise<GitHubData> {
	const token = githubToken();

	const response = await fetch("https://api.github.com/graphql", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/json",
			"User-Agent": "eeshans-portfolio",
		},
		body: JSON.stringify({
			query: CONTRIBUTION_QUERY,
			variables: { username: GITHUB_USERNAME },
		}),
	});

	if (!response.ok)
		throw new Error(`GitHub GraphQL failed: ${response.status}`);

	const json = await response.json();
	if (json.errors) throw new Error("GitHub profile query failed");

	const user = json.data.user;
	const calendar = user.contributionsCollection.contributionCalendar;

	return {
		followers: user.followers.totalCount,
		publicRepos: user.publicRepositories.totalCount,
		totalStars: user.starsReceived.nodes.reduce(
			(sum: number, repo: { stargazerCount: number }) => sum + repo.stargazerCount,
			0,
		),
		weeks: calendar.weeks,
	};
}

function validateGitHubData(data: Partial<GitHubData>): GitHubData {
	if (![data.followers, data.publicRepos, data.totalStars].every(Number.isSafeInteger))
		throw new Error("GitHub data missing profile counts");
	if (!Array.isArray(data.weeks) || data.weeks.length === 0)
		throw new Error("GitHub data missing contribution weeks");
	return data as GitHubData;
}

export async function getGitHubData(): Promise<GitHubData> {
	return refreshSnapshot("github-data", async () => validateGitHubData(await fetchGitHubGraphQL()));
}