"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Table2, ChartColumn } from "lucide-react";
import { inr, inrShort } from "@/lib/finance/money";
import { Card, CardHead } from "./ui/card";
import { Button } from "./ui/button";

export interface Series {
  key: string;
  name: string;
  color: "c1" | "c2" | "c3" | "c4" | "bar-in" | "bar-out" | "bar-pos";
  signed?: boolean;
}

type Row = Record<string, string | number | null>;

interface Props {
  data: Row[];
  series: Series[];
  type: "bar" | "stack" | "line";
  money?: boolean;
  height?: number;
  domain?: [number, number];
  ariaLabel: string;
}

const f = (v: unknown, money: boolean) =>
  v == null ? "No data" : money ? inr(Number(v)) : String(v);

export function Chart({
  data,
  series,
  type,
  money = true,
  height = 240,
  domain,
  ariaLabel,
}: Props) {
  const axis = {
    tick: { fill: "var(--muted-foreground)", fontSize: 12 },
    tickLine: false,
    axisLine: false,
  } as const;
  const common = (
    <>
      <CartesianGrid vertical={false} stroke="var(--grid)" />
      <XAxis
        dataKey="label"
        {...axis}
        tickMargin={8}
        minTickGap={8}
        interval="equidistantPreserveStart"
      />
      <YAxis
        {...axis}
        width={52}
        domain={domain}
        tickFormatter={(v: number) => (money ? inrShort(v) : String(v))}
      />
      <ReferenceLine y={0} stroke="var(--input)" />
      <Tooltip
        cursor={
          type === "line" ? { stroke: "var(--input)" } : { fill: "var(--muted)", opacity: 0.6 }
        }
        content={({ active, payload, label }) =>
          active && payload?.length ? (
            <div className="num rounded-lg border bg-popover px-3 py-2 text-[13px] shadow-lg">
              <p className="mb-1 font-medium">{label}</p>
              {payload.map((p) => (
                <p key={String(p.dataKey)} className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-[3px]"
                    style={{
                      background: series.find((s) => s.key === p.dataKey)?.signed
                        ? Number(p.value) < 0
                          ? "var(--bar-neg)"
                          : "var(--bar-pos)"
                        : p.color,
                    }}
                  />
                  <span className="text-muted-foreground">{p.name}</span>
                  <span className="ml-auto pl-3 font-medium">{f(p.value, money)}</span>
                </p>
              ))}
            </div>
          ) : null
        }
      />
    </>
  );

  return (
    <div>
      <div role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height={height}>
          {type === "line" ? (
            <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              {common}
              {series.map((s) => (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  type="monotone"
                  stroke={`var(--${s.color})`}
                  strokeWidth={2}
                  dot={
                    data.length < 14
                      ? { r: 3.5, fill: `var(--${s.color})`, stroke: "var(--card)", strokeWidth: 2 }
                      : false
                  }
                  activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart
              data={data}
              margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
              barGap={2}
              barCategoryGap="28%"
            >
              {common}
              {series.map((s, i) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  fill={`var(--${s.color})`}
                  stackId={type === "stack" ? "a" : undefined}
                  stroke={type === "stack" ? "var(--card)" : undefined}
                  strokeWidth={type === "stack" ? 1 : 0}
                  maxBarSize={28}
                  radius={type === "stack" && i < series.length - 1 ? 0 : [4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  {s.signed &&
                    data.map((r, n) => (
                      <Cell
                        key={n}
                        fill={Number(r[s.key]) < 0 ? "var(--bar-neg)" : "var(--bar-pos)"}
                      />
                    ))}
                </Bar>
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {series.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[13px] text-muted-foreground">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-[3px]"
                style={{ background: `var(--${s.color})` }}
              />
              {s.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ChartCard({
  title,
  hint,
  empty,
  children,
  className,
  ...p
}: Omit<Props, "ariaLabel"> & {
  title: string;
  hint?: string;
  empty?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const [table, setTable] = useState(false);
  const money = p.money ?? true;
  const blank = !p.data.some((r) => p.series.some((s) => r[s.key]));

  return (
    <Card className={className}>
      <CardHead title={title} hint={hint}>
        {!blank && (
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 text-muted-foreground"
            aria-label={table ? `Show ${title} as a chart` : `Show ${title} as a table`}
            onClick={() => setTable(!table)}
          >
            {table ? <ChartColumn /> : <Table2 />}
          </Button>
        )}
      </CardHead>
      <div className="px-4 pb-4">
        {blank ? (
          <p className="grid h-40 place-items-center px-6 text-center text-sm text-muted-foreground">
            {empty ?? "This chart fills in as you add records."}
          </p>
        ) : table ? (
          <div className="max-h-72 overflow-auto">
            <table className="num w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1.5 font-medium">Period</th>
                  {p.series.map((s) => (
                    <th key={s.key} className="py-1.5 pl-3 text-right font-medium">
                      {s.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.data.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1.5">{r.label}</td>
                    {p.series.map((s) => (
                      <td key={s.key} className="py-1.5 pl-3 text-right">
                        {f(r[s.key], money)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Chart {...p} ariaLabel={`${title}. Use the table button for the figures.`} />
        )}
        {children}
      </div>
    </Card>
  );
}

export function RankBars({
  items,
  total,
  empty = "Nothing recorded for this period.",
  color = "var(--c1)",
}: {
  items: { name: string; value: number; href?: string; color?: string }[];
  total?: number;
  empty?: string;
  color?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length)
    return <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>;

  return (
    <ul className="space-y-1">
      {items.map((i) => {
        const body = (
          <>
            <span className="flex justify-between gap-3 text-sm">
              <span className="truncate">{i.name}</span>
              <span className="num shrink-0 font-medium">
                {inr(i.value)}
                {total ? (
                  <span className="ml-2 inline-block w-9 text-right font-normal text-muted-foreground">
                    {Math.round((i.value / total) * 100)}%
                  </span>
                ) : null}
              </span>
            </span>
            <span className="mt-1.5 block h-1.5 rounded-full bg-muted">
              <span
                className="block h-full rounded-full"
                style={{
                  background: i.color ?? color,
                  width: `${Math.max(1, (i.value / max) * 100)}%`,
                }}
              />
            </span>
          </>
        );

        return (
          <li key={i.name}>
            {i.href ? (
              <Link href={i.href} className="-mx-2 block rounded-md px-2 py-2 hover:bg-muted/60">
                {body}
              </Link>
            ) : (
              <div className="py-2">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
