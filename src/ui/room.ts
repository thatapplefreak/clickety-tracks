// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Parts of the layout depend on how wide the system font draws its text, which no fixed
 * breakpoint can know. These measure it, and the stylesheet uses the result.
 */

/**
 * Lay the More menu out as plain toolbar buttons only when they all fit. When even the
 * folded menu leaves too little room, mark the toolbar compact, so that the buttons
 * that have icons show only their icons, and crowded if that is still not enough, so
 * that it wraps onto a second row as it does in narrower windows.
 */
export function fitToolbar(topbar: HTMLElement): void {
  const fits = (): boolean => topbar.scrollWidth <= topbar.clientWidth;
  topbar.classList.remove('compact', 'crowded');
  topbar.classList.add('roomy');
  if (fits()) return;
  topbar.classList.remove('roomy');
  if (fits()) return;
  topbar.classList.add('compact');
  topbar.classList.toggle('crowded', !fits());
}

/** Publish the table's height, and the part of it that the train controls take up. */
export function measureStage(
  shell: HTMLElement,
  stage: HTMLElement,
  dock: HTMLElement,
): void {
  const box = stage.getBoundingClientRect();
  const taken = box.bottom - dock.getBoundingClientRect().top;
  shell.style.setProperty('--stage-height', `${Math.floor(box.height)}px`);
  shell.style.setProperty('--dock-space', `${Math.ceil(taken)}px`);
}

/** Measure now, and again whenever one of these changes size. */
export function watchRoom(
  shell: HTMLElement,
  topbar: HTMLElement,
  stage: HTMLElement,
  dock: HTMLElement,
): void {
  const measure = (): void => {
    fitToolbar(topbar);
    measureStage(shell, stage, dock);
  };
  measure();
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', measure);
    return;
  }
  const observer = new ResizeObserver(measure);
  for (const node of [topbar, stage, dock]) observer.observe(node);
}
