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

/** The Tell mark: a 9-lobe cookie (in .spin, currentColor) with a still white eye glancing sideways, catching the "tell" in a bluff. 32×32 viewBox. */
export const MARK_SVG = `<svg class="tell-mark" viewBox="0 0 32 32" aria-hidden="true"><g class="spin"><path fill="currentColor" d="M16 0.6C18.69 0.6 19.32 3.16 20.51 3.6C21.71 4.03 23.84 2.48 25.9 4.2C27.96 5.93 26.8 8.3 27.43 9.4C28.07 10.5 30.7 10.68 31.17 13.33C31.63 15.97 29.22 17.04 29 18.29C28.78 19.54 30.68 21.37 29.34 23.7C27.99 26.03 25.46 25.3 24.48 26.11C23.51 26.93 23.79 29.55 21.27 30.47C18.74 31.39 17.27 29.2 16 29.2C14.73 29.2 13.26 31.39 10.73 30.47C8.21 29.55 8.49 26.93 7.52 26.11C6.54 25.3 4.01 26.03 2.66 23.7C1.32 21.37 3.22 19.54 3 18.29C2.78 17.04 0.37 15.97 0.83 13.33C1.3 10.68 3.93 10.5 4.57 9.4C5.2 8.3 4.04 5.93 6.1 4.2C8.16 2.48 10.29 4.03 11.49 3.6C12.68 3.16 13.31 0.6 16 0.6Z"/></g><path class="glyph" fill="#fff" fill-rule="evenodd" d="M7.5 16C10.5 10.6 21.5 10.6 24.5 16C21.5 21.4 10.5 21.4 7.5 16ZM18.4 13.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6Z"/></svg>`;
