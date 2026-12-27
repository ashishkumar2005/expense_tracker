import { cn } from "@/lib/utils";
import { inr } from "@/lib/finance/money";

const tones = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-soft text-soft-foreground",
  violet: "bg-violet text-violet-foreground",
  good: "bg-positive-soft text-positive",
  warn: "bg-warning-soft text-warning",
  bad: "bg-negative-soft text-negative",
  credit: "bg-credit text-credit-foreground",
  debit: "bg-debit text-debit-foreground",
  due: "bg-due text-due-foreground",
  overdue: "bg-overdue text-overdue-foreground",
  settled: "bg-settled text-settled-foreground",
};

export type Tone = keyof typeof tones;

export const Badge = ({
  tone = "neutral",
  className,
  ...p
}: React.ComponentProps<"span"> & { tone?: Tone }) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
      tones[tone],
      className,
    )}
    {...p}
  />
);

export function Progress({
  value,
  tone = "info",
  label,
}: {
  value: number;
  tone?: "info" | "good" | "warn" | "bad";
  label: string;
}) {
  const v = Math.min(100, Math.max(0, value * 100));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          { info: "bg-primary", good: "bg-positive", warn: "bg-[#e0a021]", bad: "bg-negative" }[
            tone
          ],
        )}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export const Money = ({
  v,
  tone,
  sign,
  className,
}: {
  v: number;
  tone?: boolean;
  sign?: boolean;
  className?: string;
}) => (
  <span
    className={cn(
      "num whitespace-nowrap",
      tone && (v > 0 ? "text-net-pos" : v < 0 ? "text-net-neg" : ""),
      className,
    )}
  >
    {inr(v, { sign })}
  </span>
);

export const Flow = ({
  v,
  neutral,
  className,
}: {
  v: number;
  neutral?: boolean;
  className?: string;
}) => (
  <span
    className={cn(
      "num inline-block whitespace-nowrap rounded-md px-2 py-0.5 font-semibold",
      neutral || !v
        ? "bg-muted"
        : v > 0
          ? "bg-credit text-credit-foreground"
          : "bg-debit text-debit-foreground",
      className,
    )}
  >
    {inr(v, { sign: true })}
  </span>
);

export function PageHead({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pr-1">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {sub && <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children && <div className="flex min-w-0 max-w-full flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export const Empty = ({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: React.ReactNode;
}) => (
  <div className="px-5 py-10 text-center">
    <p className="font-medium">{title}</p>
    <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
    {children && <div className="mt-4 flex justify-center gap-2">{children}</div>}
  </div>
);

export type StatTone =
  "good" | "bad" | "warn" | "credit" | "debit" | "overdue" | "settled" | "balance";

const STAT: Record<StatTone, [string, string]> = {
  good: ["", "text-net-pos"],
  bad: ["", "text-net-neg"],
  warn: ["", "text-warning"],
  balance: ["", ""],
  credit: ["!bg-credit", "text-credit-foreground"],
  debit: ["!bg-debit", "text-debit-foreground"],
  overdue: ["!bg-overdue", "text-overdue-foreground"],
  settled: ["!bg-settled", "text-settled-foreground"],
};

export const Stat = ({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: StatTone;
}) => {
  const [bg, fg] = tone ? STAT[tone] : ["", ""];
  const tint = bg ? fg + " opacity-85" : "text-muted-foreground";

  return (
    <div className={cn("min-w-0 px-5 py-4", bg)}>
      <dt className={cn("text-[13px]", tint)}>{label}</dt>
      <dd className={cn("num mt-1 text-xl font-semibold", fg)}>{value}</dd>
      {note && <dd className={cn("mt-0.5 text-xs", tint)}>{note}</dd>}
    </div>
  );
};

export const netTone = (v: number): StatTone | undefined =>
  v > 0 ? "good" : v < 0 ? "bad" : undefined;

export const Stats = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <dl
    className={cn(
      "grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border [&>div]:bg-card",
      className,
    )}
  >
    {children}
  </dl>
);

export const Note = ({
  tone = "info",
  children,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) => <div className={cn("rounded-lg px-4 py-3 text-sm", tones[tone], className)}>{children}</div>;
