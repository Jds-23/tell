// Saved demo posts for /try. Drop a TryPost JSON file in this folder, named <id>.json,
// and getPost serves it instead of fetching X. Works with zero files. (vitest caches transforms
// in node_modules/.vitest-cache; delete it if tests do not see a newly added file.)
import type { TryPost } from "../tryPost.ts";

const files = import.meta.glob<TryPost>("./*.json", { eager: true, import: "default" });

export const DEMO_POSTS: Record<string, TryPost> = Object.fromEntries(Object.values(files).map((p) => [p.id, p]));
