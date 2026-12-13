// Tell brand: name, copy, design tokens and the mark. Shared by the extension and the web demo.
// Style: black, grey and white with Material 3 Expressive shapes and springy motion.
// Green, red and amber appear only on small chips (risk level, price change).
import type { Level } from "./types.ts";

export const BRAND = {
  name: "Tell",
  tagline: "See who's selling to you before you tap buy.",
} as const;

export const TOKENS = {
  page: "#ffffff",
  row: "#e6e6e6",
  rowDeep: "#d9d9d9",
  ink: "#111111",
  label: "#5c5c5c",
  onInk: "#ffffff",
  onInkSoft: "#c8c8c8",
  up: "#12d06a",
  onUp: "#04210f",
  down: "#ff4a2b",
  onDown: "#240700",
  warn: "#ffb020",
  onWarn: "#2a1a00",
  spring: "380ms cubic-bezier(.42,1.67,.21,.9)",
  ease: "200ms cubic-bezier(.34,.8,.34,1)",
  font: `'Google Sans Flex','Google Sans',system-ui,-apple-system,sans-serif`,
} as const;

/** Chip colours per risk level: [background, text]. */
export const LEVEL_COLORS: Record<Level, readonly [string, string]> = {
  red: [TOKENS.down, TOKENS.onDown],
  yellow: [TOKENS.warn, TOKENS.onWarn],
  green: [TOKENS.up, TOKENS.onUp],
  unknown: [TOKENS.rowDeep, TOKENS.ink],
};

/** CSS custom properties for a scope, e.g. `.ec{${BRAND_VARS}}`. */
export const BRAND_VARS = `--page:${TOKENS.page};--row:${TOKENS.row};--row-deep:${TOKENS.rowDeep};--ink:${TOKENS.ink};--label:${TOKENS.label};--on-ink:${TOKENS.onInk};--on-ink-soft:${TOKENS.onInkSoft};--up:${TOKENS.up};--on-up:${TOKENS.onUp};--down:${TOKENS.down};--on-down:${TOKENS.onDown};--warn:${TOKENS.warn};--on-warn:${TOKENS.onWarn};--spring:${TOKENS.spring};--ease:${TOKENS.ease};--font:${TOKENS.font}`;

/** The Tell mark, 32×32 viewBox, uses currentColor. Placeholder until the real mark lands. */
export const MARK_SVG = `<svg class="tell-mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="currentColor"/></svg>`;
