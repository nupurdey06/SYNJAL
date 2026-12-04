/** Energy intensity = (kWh / litres pumped) x 1000. null when the denominator is missing or not positive. */
export const energyIntensity = (kwh: number, litresPumped: number): number | null =>
  Number.isFinite(kwh) && Number.isFinite(litresPumped) && litresPumped > 0 && kwh >= 0 ? (kwh / litresPumped) * 1000 : null;

/** Loss % = (upstream - delivered) / upstream x 100. null for a zero/missing upstream or delivered > upstream (inconsistent data is not turned into a negative loss). */
export const lossPercent = (upstream: number, delivered: number): number | null =>
  Number.isFinite(upstream) && Number.isFinite(delivered) && upstream > 0 && delivered >= 0 && delivered <= upstream ? ((upstream - delivered) / upstream) * 100 : null;

export const round = (n: number | null, dp = 2): number | null => (n === null ? null : Math.round(n * 10 ** dp) / 10 ** dp);
