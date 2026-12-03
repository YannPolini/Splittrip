export type SpinSample = { time: number; angle: number };

const sampleWindowMs = 100;
const maxSpeed = .85; // Degrees per millisecond at release.
const frictionTimeMs = 265;

export function dragDegrees(x0: number, y0: number, x1: number, y1: number, hubRadius: number) {
  const dx = x1 - x0, dy = y1 - y0;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return 0;
  // Near the axle a few pixels can subtend half a turn. Fade the leverage
  // using the closest point on the drag segment, including a crossing in one event.
  const t = Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / lengthSquared));
  const leverage = Math.min(1, Math.hypot(x0 + t * dx, y0 + t * dy) / hubRadius);
  return Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1) * (180 / Math.PI) * leverage ** 2;
}

export function recordSpinPosition(samples: SpinSample[], time: number, angle: number) {
  const last = samples.at(-1);
  if (last && time <= last.time) last.angle = angle;
  else samples.push({ time, angle });
  while (samples.length > 2 && samples[1].time <= time - sampleWindowMs) samples.shift();
}

export function releaseSpeed(samples: SpinSample[]) {
  const first = samples[0], last = samples.at(-1);
  if (!last || !first || last.time <= first.time) return 0;
  const start = Math.max(last.time - sampleWindowMs, first.time);
  let startAngle = first.angle;
  if (start > first.time) {
    const next = samples[1];
    startAngle += (next.angle - first.angle) * (start - first.time) / (next.time - first.time);
  }
  const speed = (last.angle - startAngle) / (last.time - start);
  return Math.max(-maxSpeed, Math.min(maxSpeed, speed));
}

export function spinCoast(speed: number, elapsedMs: number) {
  const remaining = Math.exp(-Math.max(0, elapsedMs) / frictionTimeMs);
  return { distance: speed * frictionTimeMs * (1 - remaining), stopped: Math.abs(speed) * remaining < .002 };
}
