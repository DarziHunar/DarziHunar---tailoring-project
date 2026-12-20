export function swipeStep(x: number, y: number, ms: number, width: number, speed = x / Math.max(ms, 1)) {
  if (ms > 650 && Math.abs(x) < width * 0.45 && Math.abs(speed) < 0.65) return 0;
  if (!Number.isFinite(x + y + speed) || width <= 0 || Math.abs(x) < Math.abs(y) * 1.8) return 0;
  const distance = Math.abs(x);
  if (speed * x < 0 && Math.abs(speed) > 0.52 && distance < width * 0.55) return 0;
  const flick = speed * x > 0 && Math.abs(speed) > 0.65;
  if (distance < (flick ? Math.max(46, width * 0.14) : Math.max(64, Math.min(width * 0.23, 120)))) return 0;
  return x < 0 ? 1 : -1;
}
