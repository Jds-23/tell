import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "exit-check-api",
		compatibilityDate: "2026-12-08",
		entrypoint,
		observability: { enabled: true },
		env: {
			COINGECKO_API_KEY: bindings.secret(),
			JUPITER_API_KEY: bindings.secret(),
			SOLANA_ALCHEMY_RPC: bindings.secret(), // Alchemy Solana URL with its key; reads wallet balances
		},
	},
});
