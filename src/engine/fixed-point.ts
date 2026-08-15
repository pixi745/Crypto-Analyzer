import { PRICE_SCALE, PRICE_SCALE_NUMBER } from "./types.ts";

/**
 * Scaled fixed-point helpers. Prices and volumes live as int64-compatible
 * bigints (scale 1e8) so high-frequency vector math never accumulates IEEE
 * rounding error.
 */
export function toFixed(value: number | string): bigint {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError(`Non-finite number cannot be scaled: ${value}`);
    }
    return BigInt(Math.round(value * PRICE_SCALE_NUMBER));
  }
  const trimmed = value.trim();
  const negative = trimmed.startsWith("-");
  const raw = negative ? trimmed.slice(1) : trimmed;
  const [whole = "0", frac = ""] = raw.split(".");
  const fracPadded = (frac + "00000000").slice(0, 8);
  const scaled = BigInt(whole || "0") * PRICE_SCALE + BigInt(fracPadded || "0");
  return negative ? -scaled : scaled;
}

export function fromFixed(value: bigint): number {
  return Number(value) / PRICE_SCALE_NUMBER;
}

export function formatFixed(value: bigint, digits = 2): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / PRICE_SCALE;
  const frac = abs % PRICE_SCALE;
  const fracStr = frac.toString().padStart(8, "0").slice(0, digits);
  return `${negative ? "-" : ""}${whole.toString()}.${fracStr}`;
}

export function pctChange(from: bigint, to: bigint): number {
  if (from === 0n) return 0;
  return Number(to - from) / Number(from);
}

export function absBig(value: bigint): bigint {
  return value < 0n ? -value : value;
}

export function maxBig(values: readonly bigint[]): bigint {
  if (values.length === 0) throw new RangeError("maxBig of empty list");
  let best = values[0]!;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i]! > best) best = values[i]!;
  }
  return best;
}

export function minBig(values: readonly bigint[]): bigint {
  if (values.length === 0) throw new RangeError("minBig of empty list");
  let best = values[0]!;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i]! < best) best = values[i]!;
  }
  return best;
}

export function mulScalar(value: bigint, scalar: number): bigint {
  return BigInt(Math.round(Number(value) * scalar));
}

export function withinPct(a: bigint, b: bigint, pct: number): boolean {
  if (b === 0n) return a === 0n;
  return Math.abs(pctChange(b, a)) <= pct;
}
