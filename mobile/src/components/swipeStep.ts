export function swipeStep(x: number, y: number, ms: number, width: number) {
  if (
    (ms > 650 && Math.abs(x) < width * 0.45) ||
    Math.abs(x) < Math.max(64, Math.min(width * 0.19, 116)) ||
    Math.abs(x) < Math.abs(y) * 2.4
  )
    return 0;
  return x < 0 ? 1 : -1;
}
