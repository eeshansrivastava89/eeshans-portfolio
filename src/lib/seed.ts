export function visualSeed(id: string) {
	return [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
}
