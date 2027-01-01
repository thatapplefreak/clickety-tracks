import { describe, expect, it } from 'vitest';
import { drawLabel } from '../src/editor/label';

describe('canvas labels', () => {
  /** Mimics a canvas: resizing resets the context font. */
  function fakeCanvas() {
    const drawn: { text: string; x: number; font: string }[] = [];
    const fills: number[] = [];
    const ctx = {
      font: '10px sans-serif',
      textAlign: 'start',
      fillStyle: '',
      measureText: (text: string) => ({
        width: text.length * Number.parseInt(ctx.font, 10) * 0.5,
      }),
      fillRect: (_x: number, _y: number, width: number) => fills.push(width),
      fillText: (text: string, x: number) => drawn.push({ text, x, font: ctx.font }),
    };
    let width = 300;
    const canvas = {
      height: 150,
      get width() {
        return width;
      },
      set width(value: number) {
        width = value;
        ctx.font = '10px sans-serif';
      },
      getContext: () => ctx,
    };
    return { canvas: canvas as unknown as HTMLCanvasElement, drawn, fills };
  }

  it('widens for long text and keeps the sprite aspect ratio', () => {
    const { canvas, drawn, fills } = fakeCanvas();
    const text = '0 / 6 / 32 / 64 / 96 / 128 mm';
    const size = drawLabel(canvas, text);
    expect(canvas.width).toBe(Math.ceil(text.length * 11) + 16);
    expect(fills).toEqual([canvas.width]);
    expect(drawn).toEqual([{ text, x: canvas.width / 2, font: '22px sans-serif' }]);
    expect(size.widthMm / size.heightMm).toBeCloseTo(canvas.width / canvas.height);
  });

  it('keeps the minimum width for short text', () => {
    const { canvas } = fakeCanvas();
    expect(drawLabel(canvas, '64 mm')).toEqual({ widthMm: 48, heightMm: 12 });
    expect(canvas.width).toBe(192);
  });
});
