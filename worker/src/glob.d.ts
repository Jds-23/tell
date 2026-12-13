// Vite's import.meta.glob, used to bundle the saved /try demo posts.
interface ImportMeta {
  glob<T = unknown>(pattern: string, options: { eager: true; import: "default" }): Record<string, T>;
}
