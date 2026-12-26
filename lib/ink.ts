// Sunday notebook ink (0054): strokes in page units, drawn on a canvas at any size.
import type { InkPage, InkStroke } from "./types";

export const INK_PAGE_W = 1000;
export const INK_PAGE_H = 1400;
/** Ruled line spacing in page units (28 lines a page), and the margin line. */
export const INK_LINE = 50;
export const INK_MARGIN = 80;

export const INK_COLORS = { black: "#1a2a44", blue: "#1f5fbf" } as const;
export const HIGHLIGHT = "#F2C744";
export const PEN_W = 2.4;
export const HIGHLIGHT_W = 22;

/** Pen width at a point: pressure 0..100 (mouse reports 50). */
const widthAt = (s: InkStroke, pressure: number) => s.w * (0.55 + (pressure / 100) * 0.9);

export function drawStroke(ctx: CanvasRenderingContext2D, s: InkStroke, scale: number) {
  const p = s.p;
  if (p.length < 3) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = s.c;
  if (s.h) {
    // One path at one width so the highlighter doesn't darken where it overlaps itself.
    ctx.globalAlpha = 0.38;
    ctx.globalCompositeOperation = "multiply";
    ctx.lineWidth = s.w * scale;
    ctx.beginPath();
    ctx.moveTo(p[0] * scale, p[1] * scale);
    for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i] * scale, p[i + 1] * scale);
    if (p.length === 3) ctx.lineTo(p[0] * scale + 0.1, p[1] * scale);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (p.length === 3) {
    ctx.fillStyle = s.c;
    ctx.beginPath();
    ctx.arc(p[0] * scale, p[1] * scale, (widthAt(s, p[2]) * scale) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  // Smooth through segment midpoints; width follows pressure.
  let mx = p[0], my = p[1];
  for (let i = 3; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1];
    const nx = i + 3 < p.length ? (x + p[i + 3]) / 2 : x;
    const ny = i + 3 < p.length ? (y + p[i + 4]) / 2 : y;
    ctx.lineWidth = widthAt(s, (p[i - 1] + p[i + 2]) / 2) * scale;
    ctx.beginPath();
    ctx.moveTo(mx * scale, my * scale);
    ctx.quadraticCurveTo(x * scale, y * scale, nx * scale, ny * scale);
    ctx.stroke();
    mx = nx;
    my = ny;
  }
  ctx.restore();
}

export function drawPage(ctx: CanvasRenderingContext2D, page: InkPage, scale: number) {
  // Highlights first so the ink sits on top of them.
  for (const s of page.strokes) if (s.h) drawStroke(ctx, s, scale);
  for (const s of page.strokes) if (!s.h) drawStroke(ctx, s, scale);
}

/** The strokes the eraser at (x, y) touches, by index. */
export function strokesHit(page: InkPage, x: number, y: number, r = 12): Set<number> {
  const hit = new Set<number>();
  page.strokes.forEach((s, i) => {
    const rr = r + s.w / 2;
    for (let j = 0; j < s.p.length; j += 3) {
      const dx = s.p[j] - x, dy = s.p[j + 1] - y;
      if (dx * dx + dy * dy <= rr * rr) { hit.add(i); return; }
      // Also the segment to the next point, so fast strokes with far-apart points still erase.
      if (j + 3 < s.p.length && segDist(x, y, s.p[j], s.p[j + 1], s.p[j + 3], s.p[j + 4]) <= rr) { hit.add(i); return; }
    }
  });
  return hit;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  const cx = ax + t * dx - px, cy = ay + t * dy - py;
  return Math.sqrt(cx * cx + cy * cy);
}

export const pageHasInk = (page: InkPage) => page.strokes.some((s) => !s.h);

/** A page as a white PNG at page size, for transcription. */
export function pageToBlob(page: InkPage): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = INK_PAGE_W;
  c.height = INK_PAGE_H;
  const ctx = c.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  drawPage(ctx, page, 1);
  return new Promise((resolve) => c.toBlob(resolve, "image/png"));
}

/** Local backup of unsaved ink, so a dropped connection at church loses nothing. */
const backupKey = (noteId: string) => `helm:ink:${noteId}`;
export function backupInk(noteId: string, pages: InkPage[]) {
  try { localStorage.setItem(backupKey(noteId), JSON.stringify({ at: Date.now(), pages })); } catch { /* full or private mode */ }
}
export function readInkBackup(noteId: string): { at: number; pages: InkPage[] } | null {
  try {
    const raw = localStorage.getItem(backupKey(noteId));
    return raw ? (JSON.parse(raw) as { at: number; pages: InkPage[] }) : null;
  } catch { return null; }
}
export function clearInkBackup(noteId: string) {
  try { localStorage.removeItem(backupKey(noteId)); } catch { /* ignore */ }
}
