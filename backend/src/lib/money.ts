export function toCents(amount: string | number): number {
  return Math.round(Number(amount) * 100);
}

export function fromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function round2(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function applyScholarship(base: string | number, percent: number): { discount: string; due: string } {
  const baseCents = toCents(base);
  const discountCents = Math.round((baseCents * percent) / 100);
  return { discount: fromCents(discountCents), due: fromCents(baseCents - discountCents) };
}