/** Compare sums as decimal values, including scientific notation from small quantities. */
export function quantitiesExceed(left: readonly number[], right: readonly number[]): boolean {
  const parts = [...left, ...right].map((value) => {
    if (!Number.isFinite(value)) throw new Error("invalid quantity");
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
    if (!match) throw new Error("invalid quantity");
    const fraction = match[3] ?? "";
    const coefficient = BigInt(`${match[1]}${match[2]}${fraction}`);
    return { coefficient, exponent: Number(match[4] ?? 0) - fraction.length };
  });
  const base = parts.reduce((minimum, part) => Math.min(minimum, part.exponent), 0);
  const scaled = parts.map((part) => part.coefficient * 10n ** BigInt(part.exponent - base));
  const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
  return sum(scaled.slice(0, left.length)) > sum(scaled.slice(left.length));
}
