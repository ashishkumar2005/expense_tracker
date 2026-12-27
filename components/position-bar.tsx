import { inr } from "@/lib/finance/money";

const SHADE = ["100%", "72%", "50%", "34%", "24%", "16%"];

export function PositionBar({
  assets,
  liabilities,
}: {
  assets: { name: string; value: number }[];
  liabilities: { name: string; value: number }[];
}) {
  const sumOf = (x: { value: number }[]) => x.reduce((s, i) => s + Math.max(0, i.value), 0);
  const a = sumOf(assets);
  const l = sumOf(liabilities);
  const max = Math.max(a, l, 1);
  const Row = ({
    label,
    items,
    total,
    color,
  }: {
    label: string;
    items: typeof assets;
    total: number;
    color: string;
  }) => (
    <div>
      <div className="mb-1.5 flex justify-between text-[13px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="num font-medium">{inr(total)}</span>
      </div>
      <div
        className="flex h-7 gap-0.5"
        role="img"
        aria-label={`${label}: ${items.map((i) => `${i.name} ${inr(i.value)}`).join(", ") || "none"}`}
      >
        {items
          .filter((i) => i.value > 0)
          .map((i, n) => (
            <div
              key={i.name}
              title={`${i.name}: ${inr(i.value)}`}
              className="min-w-1 rounded-[4px]"
              style={{
                width: `${(i.value / max) * 100}%`,
                background: `color-mix(in oklab, ${color} ${SHADE[n % 6]}, var(--card))`,
              }}
            />
          ))}
        {!total && <div className="h-full w-full rounded-[4px] border border-dashed" />}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
        {items
          .filter((i) => i.value > 0)
          .map((i, n) => (
            <li key={i.name} className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-[2px]"
                style={{ background: `color-mix(in oklab, ${color} ${SHADE[n % 6]}, var(--card))` }}
              />
              {i.name} <span className="num">{inr(i.value)}</span>
            </li>
          ))}
      </ul>
    </div>
  );

  return (
    <div className="space-y-4">
      <Row label="You own" items={assets} total={a} color="var(--bar-in)" />
      <Row label="You owe" items={liabilities} total={l} color="var(--bar-out)" />
    </div>
  );
}
