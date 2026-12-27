// Rounds to paise without floating point errors (1.005 becomes 1.01)
export const round2 = (n: number) => {
  const s = Math.sign(n);
  return (s * Math.round(Number((Math.abs(n) * 100).toFixed(6)))) / 100 || 0;
};

export const sum = (xs: Iterable<number>) => {
  let p = 0;
  for (const x of xs) p += Math.round(x * 100);
  return p / 100;
};

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

const paise = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function inr(n: number, opts: { sign?: boolean; exact?: boolean } = {}) {
  const v = round2(n);
  const abs = Math.abs(v);
  const body = opts.exact || !Number.isInteger(abs) ? paise.format(abs) : whole.format(abs);

  return (v < 0 ? "−" : opts.sign && v > 0 ? "+" : "") + "₹" + body;
}

export function inrShort(n: number) {
  const a = Math.abs(n);
  const f = (x: number, u: string) => `${+x.toFixed(x < 10 ? 1 : 0)}${u}`;

  return (
    (n < 0 ? "−" : "") +
    "₹" +
    (a >= 1e7
      ? f(a / 1e7, "Cr")
      : a >= 1e5
        ? f(a / 1e5, "L")
        : a >= 1e3
          ? f(a / 1e3, "K")
          : f(a, ""))
  );
}

export const pct = (ratio: number, digits = 0) => `${(ratio * 100).toFixed(digits)}%`;
