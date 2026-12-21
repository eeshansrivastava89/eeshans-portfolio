export const siteConfig = {
	title: "Eeshan Srivastava",
	/** SEO meta tag — used in <meta name="description"> */
	description: "Data science leader, local AI builder, open-source maintainer.",
	goodreads: {
		profileUrl: "https://www.goodreads.com/user/show/7370124",
	},
	url: "https://eeshans.com",
	author: "Eeshan Srivastava",
	socials: [
		{ key: "github", label: "GitHub", href: "https://github.com/eeshansrivastava89" },
		{ key: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/eeshans/" },
		{ key: "twitter", label: "X", href: "https://x.com/notesundrground" },
	],
	subscribe: [
		{
			kicker: "The Asymptotic",
			href: "https://theasymptotic.substack.com/subscribe",
			feed: "substack",
		},
		{
			kicker: "Eeshan's Blog",
			href: "https://eeshan89.wordpress.com",
			feed: "wordpress",
		},
	] as const,
} as const;
