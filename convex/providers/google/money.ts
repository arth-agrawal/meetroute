export type Money = { currencyCode?: string; units?: string; nanos?: number };

export function inrAmount(money?: Money) {
  if (money?.currencyCode !== "INR") return undefined;
  const amount = Number(money.units ?? 0) + (money.nanos ?? 0) / 1e9;
  return Number.isFinite(amount) && amount >= 0 ? amount : undefined;
}
