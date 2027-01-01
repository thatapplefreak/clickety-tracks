// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import type { TrackScene } from '../editor/scene';
import type { EditorIssue } from './validation';

const COLORS: Record<EditorIssue['code'], string> = {
  open: '#b42318',
  gender: '#8a4b12',
  unsupported: '#6b3fa0',
  overlap: '#9b2c2c',
  'off-table': '#1d4e89',
  shortfall: '#8a4b12',
};

export function worldToScreen(
  scene: TrackScene,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const vector = new THREE.Vector3(x, y, 0).project(scene.camera);
  return {
    x: ((vector.x + 1) / 2) * rect.width,
    y: ((1 - vector.y) / 2) * rect.height,
  };
}

export function drawIssueOverlay(
  overlay: HTMLCanvasElement,
  scene: TrackScene,
  source: HTMLCanvasElement,
  issues: EditorIssue[],
): void {
  const width = source.clientWidth || 800;
  const height = source.clientHeight || 600;
  if (overlay.width !== width || overlay.height !== height) {
    overlay.width = width;
    overlay.height = height;
  }
  const ctx = overlay.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  for (const issue of issues) {
    const point = worldToScreen(scene, source, issue.x, issue.y);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 11, 0, Math.PI * 2);
    // A light halo keeps the ring clear of dark and busy backgrounds.
    ctx.strokeStyle = 'rgb(255 250 243 / 85%)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = COLORS[issue.code];
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}
