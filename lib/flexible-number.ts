const DECIMAL_INPUT = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/**
 * Parses a user-entered decimal while treating a comma and a dot as the same
 * decimal separator. Formatting is handled separately so saved values still
 * use the app's canonical dot representation.
 */
export function parseFlexibleDecimal(value: string): number {
  const trimmed = value.trim();
  if (!DECIMAL_INPUT.test(trimmed)) return Number.NaN;
  return Number(trimmed.replace(",", "."));
}
