import { init } from "@sveltia/cms";

init();

// Keep pinch zoom available after Sveltia injects its viewport.
window.addEventListener("load", () => {
	const viewport = document.querySelector('meta[name="viewport"]');
	if (viewport) viewport.content = viewport.content.replace("maximum-scale=1,", "");
});
