import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "tell",
		compatibilityDate: "2026-12-08",
		entrypoint,
		observability: { enabled: true },
		domains: ["gettell.fun", "www.gettell.fun"],
		workersDev: true,
		// /try lives in the API worker, which holds the CoinGecko key; this worker only forwards to it.
		env: { API: bindings.worker({ worker: "exit-check-api" }), ASSETS: bindings.assets() },
		assets: { runWorkerFirst: ["/", "/try", "/try/*", "/privacy", "/tell-extension.zip"] },
	},
});
