import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "saibhajanstudio-api",
		compatibilityDate: "2026-11-07",
		entrypoint: "index.ts",
		observability: {
			enabled: true,
		},
		env: {
			saibhajanstudio_media: bindings.r2({
				name: "saibhajanstudio-media",
				dev: {
					remote: true,
				},
			}),
		},
	},
});
