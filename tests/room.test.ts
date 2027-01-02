// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { fitToolbar, measureStage } from '../src/ui/room';

/** A toolbar whose commands need `needed` px in line, or 900 px in the More menu. */
function toolbar(width: number, needed: number): HTMLElement {
  const bar = document.createElement('header');
  Object.defineProperties(bar, {
    clientWidth: { get: () => width },
    scrollWidth: {
      get: () => Math.max(width, bar.classList.contains('roomy') ? needed : 900),
    },
  });
  return bar;
}

const boxed = (top: number, height: number): HTMLElement => {
  const node = document.createElement('div');
  node.getBoundingClientRect = () => new DOMRect(0, top, 800, height);
  return node;
};

describe('room for the layout', () => {
  it('lays the More menu out in line only when its text fits', () => {
    const fits = (width: number, needed: number) => {
      const bar = toolbar(width, needed);
      fitToolbar(bar);
      fitToolbar(bar); // Measuring again gives the same answer.
      return bar.classList.contains('roomy');
    };
    expect(fits(1480, 1430)).toBe(true);
    expect(fits(1480, 1560)).toBe(false);
    expect(fits(1920, 1560)).toBe(true);
  });

  it('shows icons alone only when the folded menu still leaves too little room', () => {
    // The commands need 900 px with the menu folded, or 860 px with icons alone. A
    // crowded toolbar wraps, so it fits any width.
    const mode = (width: number) => {
      const bar = document.createElement('header');
      Object.defineProperties(bar, {
        clientWidth: { get: () => width },
        scrollWidth: {
          get: () =>
            Math.max(
              width,
              bar.classList.contains('roomy')
                ? 1430
                : bar.classList.contains('crowded')
                  ? 0
                  : bar.classList.contains('compact')
                    ? 860
                    : 900,
            ),
        },
      });
      fitToolbar(bar);
      fitToolbar(bar); // Measuring again gives the same answer.
      return [...bar.classList].sort().join(' ');
    };
    expect(mode(1480)).toBe('roomy');
    expect(mode(1100)).toBe('');
    expect(mode(880)).toBe('compact');
    expect(mode(840)).toBe('compact crowded');
  });

  it('measures the space above train controls of any height', () => {
    const shell = document.createElement('div');
    const space = (dock: HTMLElement) => {
      measureStage(shell, boxed(52, 848), dock);
      return shell.style.getPropertyValue('--dock-space');
    };
    expect(space(boxed(834, 54))).toBe('66px');
    expect(space(boxed(790, 98))).toBe('110px');
    expect(shell.style.getPropertyValue('--stage-height')).toBe('848px');
  });
});
