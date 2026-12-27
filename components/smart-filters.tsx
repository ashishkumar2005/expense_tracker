"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { X } from "lucide-react";
import { PAYMENT_METHODS, type Category } from "@/lib/finance/types";
import { Button } from "./ui/button";
import { Input, Segmented, Select } from "./ui/fields";

export function SmartFilters({
  ranges,
  value,
  from,
  to,
  people,
  categories,
  current,
}: {
  ranges: [string, string][];
  value: string;
  from: string;
  to: string;
  people: string[];
  categories: Category[];
  current: { person?: string; category?: string; method?: string };
}) {
  const router = useRouter();
  const path = usePathname();
  const [k, setK] = useState(value);
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const any = !!(current.person || current.category || current.method);
  const go = (x: Record<string, string | undefined>) => {
    const q = { range: k, ...(k === "custom" ? { from: a, to: b } : {}), ...current, ...x };
    router.push(
      `${path}?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1]))}`,
      { scroll: false },
    );
  };
  const pick = (
    name: "person" | "category" | "method",
    label: string,
    all: string,
    options: React.ReactNode,
  ) => (
    <Select
      aria-label={label}
      className={
        "h-9 w-auto min-w-0 max-w-full flex-1 sm:max-w-48 sm:flex-none " +
        (current[name] ? "border-primary bg-soft font-medium text-soft-foreground" : "")
      }
      value={current[name] ?? ""}
      onChange={(e) => go({ [name]: e.target.value || undefined })}
    >
      <option value="">{all}</option>
      {options}
    </Select>
  );

  return (
    <div className="mb-5 flex flex-col gap-2.5 pr-1">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          className="w-full sm:w-auto [&>button]:whitespace-nowrap max-sm:[&>button]:px-1 max-sm:[&>button]:text-xs sm:[&>button]:px-3.5"
          label="Period"
          value={k}
          options={ranges}
          onChange={(v) => {
            setK(v);
            if (v !== "custom") go({ range: v, from: undefined, to: undefined });
          }}
        />
        {k === "custom" && (
          <form
            className="flex min-w-0 flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              go({});
            }}
          >
            <Input
              type="date"
              aria-label="From"
              required
              value={a}
              onChange={(e) => setA(e.target.value)}
              className="h-9 w-auto"
            />
            <Input
              type="date"
              aria-label="To"
              required
              value={b}
              onChange={(e) => setB(e.target.value)}
              className="h-9 w-auto"
            />
            <Button type="submit" size="sm" className="h-9">
              Apply
            </Button>
          </form>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {pick(
          "person",
          "Person",
          "Person",
          people.map((n) => <option key={n}>{n}</option>),
        )}
        {pick(
          "category",
          "Category",
          "Category",
          (["expense", "income"] as const).map((g) => (
            <optgroup key={g} label={g === "expense" ? "Expenses" : "Income"}>
              {categories
                .filter((c) => c.kind === g)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          )),
        )}
        {pick(
          "method",
          "Mode of payment",
          "Payment",
          PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>),
        )}
        {any && (
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => go({ person: undefined, category: undefined, method: undefined })}
          >
            <X />
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}
