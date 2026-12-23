// Share card: a 1200×675 PNG of a check, for quoting the post on X. Drawn on a canvas in the page (side panel).
import { BRAND, LEVEL_COLORS, MARK_SVG, TOKENS } from "./brand.ts";
import { LEVEL_LABEL, ago, chartSeries, pct, pctDir, type Pt } from "./panel.ts";
import type { CheckResult } from "./types.ts";

export const CARD_W = 1200;
export const CARD_H = 675;
const PAD = 48;
const SITE = "gettell.fun";

/** Text for the quote post: verdict and headline, then the site. Stays under X's 280 characters. */
export function shareText(r: CheckResult): string {
  const tail = `\n\n${SITE}`;
  let head = `Checked $${r.token.symbol} with ${BRAND.name}: ${LEVEL_LABEL[r.verdict.level]}. ${r.verdict.headline}`;
  const max = 280 - tail.length;
  if (head.length > max) head = `${head.slice(0, max - 1).trimEnd()}…`;
  return head + tail;
}

const font = (weight: number, px: number) => `${weight} ${px}px ${TOKENS.font}`;

// The mark's two paths, pulled out of the SVG so the canvas draws the same shape.
const [COOKIE, EYE] = [...MARK_SVG.matchAll(/ d="([^"]+)"/g)].map((m) => new Path2D(m[1]));

function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.fillStyle = TOKENS.ink;
  ctx.fill(COOKIE);
  ctx.fillStyle = "#fff";
  ctx.fill(EYE, "evenodd");
  ctx.restore();
}

/** The token's logo, or null if it doesn't load (or its host forbids canvas use) within 3 s. */
function loadImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const t = setTimeout(() => resolve(null), 3000);
    img.onload = () => (clearTimeout(t), resolve(img));
    img.onerror = () => (clearTimeout(t), resolve(null));
    img.src = src;
  });
}

/** Lines of `text` that fit `width`; the last one ends in "…" if cut. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  const words = text.split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) {
      let last = lines[maxLines - 1];
      while (last && ctx.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, "");
      lines[maxLines - 1] = `${last}…`;
      return lines;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** A pill-shaped chip; returns its width. */
function chip(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, text: string, bg: string, fg: string, px: number): number {
  ctx.font = font(600, px);
  const w = ctx.measureText(text).width + h * 0.9;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + h * 0.45, y + h / 2 + 1);
  return w;
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.fillStyle = TOKENS.row;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function drawChart(ctx: CanvasRenderingContext2D, r: CheckResult, x0: number, y0: number, w: number, h: number) {
  const s = chartSeries(r);
  ctx.textBaseline = "alphabetic";
  if (!s) {
    ctx.fillStyle = TOKENS.label;
    ctx.font = font(500, 22);
    ctx.fillText("Not enough price history to draw", x0 + 28, y0 + h / 2);
    return;
  }
  const { left, right, atPost, end } = s;
  const all = [...left, ...right];
  const t0 = left[0][0], t1 = end[0];
  let lo = Math.min(...all.map((p) => p[1])), hi = Math.max(...all.map((p) => p[1]));
  if (hi === lo) (hi *= 1.01), (lo *= 0.99);
  const PX = 32, TOP = 64, BOT = 32;
  const x = (t: number) => x0 + PX + ((t - t0) / (t1 - t0 || 1)) * (w - 2 * PX);
  const y = (v: number) => y0 + TOP + (1 - (v - lo) / (hi - lo)) * (h - TOP - BOT);
  const line = (ps: Pt[]) => {
    ctx.beginPath();
    ps.forEach(([t, v], k) => (k ? ctx.lineTo(x(t), y(v)) : ctx.moveTo(x(t), y(v))));
    ctx.stroke();
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const px = x(r.since);
  ctx.save();
  ctx.strokeStyle = TOKENS.ink;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(px, y0 + 52);
  ctx.lineTo(px, y0 + h - 16);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = TOKENS.label;
  ctx.font = font(600, 20);
  ctx.textAlign = px < x0 + 80 ? "left" : px > x0 + w - 80 ? "right" : "center";
  ctx.fillText("Post", px, y0 + 42);
  ctx.textAlign = "left";

  ctx.save();
  ctx.strokeStyle = TOKENS.label;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 4;
  line(left);
  ctx.restore();
  ctx.strokeStyle = TOKENS.ink;
  ctx.lineWidth = 5;
  line(right);

  ctx.fillStyle = TOKENS.ink;
  ctx.strokeStyle = TOKENS.row;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(px, y(atPost), 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x(end[0]), y(end[1]), 7, 0, Math.PI * 2);
  ctx.fill();
}

/** Draws the card for a check and returns it as a PNG. */
export async function drawShareCard(r: CheckResult): Promise<Blob> {
  await Promise.all([document.fonts.load(font(600, 40)), document.fonts.load(font(500, 24))]).catch(() => {});
  const logo = await loadImage(r.token.image);

  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = TOKENS.page;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Header: token on the left, Tell on the right.
  const LOGO = 64;
  ctx.save();
  ctx.beginPath();
  ctx.arc(PAD + LOGO / 2, PAD + LOGO / 2, LOGO / 2, 0, Math.PI * 2);
  ctx.clip();
  if (logo) ctx.drawImage(logo, PAD, PAD, LOGO, LOGO);
  else {
    ctx.fillStyle = TOKENS.rowDeep;
    ctx.fillRect(PAD, PAD, LOGO, LOGO);
    ctx.fillStyle = TOKENS.ink;
    ctx.font = font(700, 34);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(r.token.symbol.slice(0, 1).toUpperCase(), PAD + LOGO / 2, PAD + LOGO / 2 + 2);
    ctx.textAlign = "left";
  }
  ctx.restore();

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = TOKENS.ink;
  ctx.font = font(700, 44);
  const sym = `$${r.token.symbol}`;
  ctx.fillText(sym, PAD + LOGO + 20, PAD + 30);
  ctx.fillStyle = TOKENS.label;
  ctx.font = font(500, 24);
  ctx.fillText(wrap(ctx, r.token.name, 560, 1)[0] ?? "", PAD + LOGO + 20, PAD + 62);

  ctx.font = font(600, 36);
  const brandW = ctx.measureText(BRAND.name).width;
  const MARK = 48;
  drawMark(ctx, CARD_W - PAD - brandW - 12 - MARK, PAD + 8, MARK);
  ctx.fillStyle = TOKENS.ink;
  ctx.fillText(BRAND.name, CARD_W - PAD - brandW, PAD + 44);

  // Verdict: level chip and headline.
  const [bg, fg] = LEVEL_COLORS[r.verdict.level];
  const top = PAD + LOGO + 28;
  chip(ctx, PAD, top, 44, LEVEL_LABEL[r.verdict.level], bg, fg, 24);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = TOKENS.ink;
  ctx.font = font(600, 36);
  const head = wrap(ctx, r.verdict.headline, CARD_W - 2 * PAD, 2);
  head.forEach((l, i) => ctx.fillText(l, PAD, top + 88 + i * 44));

  // Stats on the left, chart on the right. Fixed rows: the headline always has room for two lines.
  const rowY = top + 88 + 44 + 32;
  const rowH = CARD_H - PAD - 48 - rowY;
  const statW = 440;
  const half = (rowH - 4) / 2;
  const change = r.price.changePct;
  const b = r.buyers;
  const stats: [string, string, string | null, string][] = [
    [
      "Price since this post",
      change == null ? "–" : pct(change),
      change == null ? null : pctDir(change) || null,
      `${ago(r.since, r.asOf)} ago`,
    ],
    [
      "People who bought since",
      b.count > 0 ? `${b.underwater} of ${b.count}` : "No buyers",
      null,
      b.count > 0 ? "are losing money" : "yet",
    ],
  ];
  stats.forEach(([k, v, dir, sub], i) => {
    const y = rowY + i * (half + 4);
    box(ctx, PAD, y, statW, half, i ? [8, 8, 32, 32] : [32, 32, 8, 8]);
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = TOKENS.label;
    ctx.font = font(500, 22);
    ctx.fillText(k, PAD + 28, y + 40);
    const vy = y + 106;
    if (dir) {
      const [cb, cf] = dir === "down" ? [TOKENS.down, TOKENS.onDown] : [TOKENS.up, TOKENS.onUp];
      const w = chip(ctx, PAD + 24, y + 58, 56, v, cb, cf, 36);
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = TOKENS.label;
      ctx.font = font(500, 22);
      ctx.fillText(sub, PAD + 24 + w + 16, y + 94);
    } else {
      ctx.fillStyle = TOKENS.ink;
      ctx.font = font(700, 44);
      ctx.fillText(v, PAD + 28, vy);
      const w = ctx.measureText(v).width;
      ctx.fillStyle = TOKENS.label;
      ctx.font = font(500, 22);
      ctx.fillText(sub, PAD + 28 + w + 14, vy);
    }
  });
  const cx = PAD + statW + 4, cw = CARD_W - PAD - cx;
  box(ctx, cx, rowY, cw, rowH, 32);
  drawChart(ctx, r, cx, rowY, cw, rowH);

  // Footer.
  ctx.textBaseline = "alphabetic";
  ctx.font = font(600, 22);
  ctx.fillStyle = TOKENS.ink;
  ctx.fillText(`Check any post at ${SITE}`, PAD, CARD_H - PAD + 8);
  ctx.fillStyle = TOKENS.label;
  ctx.font = font(500, 22);
  ctx.textAlign = "right";
  ctx.fillText("Data by CoinGecko · Not financial advice", CARD_W - PAD, CARD_H - PAD + 8);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not draw the card"))), "image/png"));
}
