export const CLASSIC_LOG_PATTERN = "RRRLLRLL";
export const MAX_LOG_SPINS = 12;

export function spinGestureDirection(signedDegrees: number, absoluteDegrees: number): 1 | -1 | null {
  const hasClearDirection =
    absoluteDegrees >= 35 &&
    Math.abs(signedDegrees) >= 28 &&
    Math.abs(signedDegrees) / absoluteDegrees >= .6;
  if (!hasClearDirection) return null;
  return signedDegrees > 0 ? 1 : -1;
}

export function appendSpin(state: { sequence: string; lastActionAt: number }, direction: 1 | -1, now: number) {
  const prior = now - state.lastActionAt > 15_000 ? "" : state.sequence;
  return { sequence: (prior + (direction === 1 ? "R" : "L")).slice(-MAX_LOG_SPINS), lastActionAt: now };
}

export function isLogPattern(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_LOG_SPINS && !/[^RL]/.test(value);
}

export function matchesLogPattern(sequence: unknown, pattern: string) {
  return isLogPattern(sequence) && sequence.endsWith(pattern);
}
