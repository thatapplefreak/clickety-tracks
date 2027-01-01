export interface PinchSample {
  distance: number;
  angle: number;
  midX: number;
  midY: number;
}

export function pinchSample(
  a: { x: number; y: number },
  b: { x: number; y: number },
): PinchSample {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    distance: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}

export function pinchZoomFactor(previous: number, next: number): number {
  if (previous <= 0 || next <= 0) return 1;
  return previous / next;
}

export function pinchRotateDelta(previous: number, next: number): number {
  let delta = next - previous;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}
