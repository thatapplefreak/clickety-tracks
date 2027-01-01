// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
const MIN_WIDTH_PX = 192;
const HEIGHT_PX = 48;
const PADDING_PX = 16;
const FONT = '22px sans-serif';
const MM_PER_PX = 0.25;

/** Draw a label on a canvas sized to its text, and return the matching sprite size. */
export function drawLabel(
  canvas: HTMLCanvasElement,
  text: string,
): { widthMm: number; heightMm: number } {
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  canvas.width = Math.max(
    MIN_WIDTH_PX,
    Math.ceil(ctx.measureText(text).width) + PADDING_PX,
  );
  canvas.height = HEIGHT_PX;
  // Resizing a canvas clears its context state, so set the font again.
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(43,36,28,0.78)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#f7f1e6';
  ctx.fillText(text, canvas.width / 2, 32);
  return { widthMm: canvas.width * MM_PER_PX, heightMm: canvas.height * MM_PER_PX };
}
