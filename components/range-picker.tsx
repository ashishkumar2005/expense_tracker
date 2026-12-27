"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { RANGES, type RangeKey } from "@/lib/range";
import { Segmented, Input } from "./ui/fields";
import { Button } from "./ui/button";

export function RangePicker({ value, from, to }: { value: RangeKey; from: string; to: string }) {
  const router = useRouter();
  const path = usePathname();
  const [k, setK] = useState(value);
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <Segmented
        className="max-w-full overflow-x-auto [&>button]:whitespace-nowrap [&>button]:px-2.5 sm:[&>button]:px-3"
        label="Period"
        value={k}
        options={RANGES}
        onChange={(v) => {
          setK(v);
          if (v !== "custom") router.push(`${path}?range=${v}`, { scroll: false });
        }}
      />
      {k === "custom" && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`${path}?range=custom&from=${a}&to=${b}`, { scroll: false });
          }}
        >
          <Input
            type="date"
            aria-label="From"
            required
            value={a}
            onChange={(e) => setA(e.target.value)}
            className="h-9"
          />
          <Input
            type="date"
            aria-label="To"
            required
            value={b}
            onChange={(e) => setB(e.target.value)}
            className="h-9"
          />
          <Button type="submit" size="sm" className="h-9">
            Apply
          </Button>
        </form>
      )}
    </div>
  );
}
