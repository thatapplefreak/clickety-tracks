// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import './style.css';
import { startApp } from './editor/app';
import { loadPrefs } from './ui/prefs';
import { applyTheme } from './ui/theme';

// Before the saved workspace loads, so the page never shows the wrong theme.
const prefs = loadPrefs();
applyTheme(prefs.theme, prefs.reducedMotion);

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root');
}
void startApp(root);
