import { defineConfig, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "saibhajanstudio-web",
		compatibilityDate: "2025-10-01",
		observability: {
			enabled: true,
		},
		assets: {
			notFoundHandling: "single-page-application",
		},
		triggers: [
			triggers.fetch({
				pattern: "saibhajanstudio.s9veda.org/*",
				zone: "s9veda.org",
			}),
		],
	},
});
