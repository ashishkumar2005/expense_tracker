"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function Tabs({ items }: { items: [string, string][] }) {
  const p = usePathname();

  return (
    <nav className="mb-5 flex gap-5 border-b">
      {items.map(([h, l]) => (
        <Link
          key={h}
          href={h}
          aria-current={p === h ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent pb-2.5 text-sm font-medium text-muted-foreground",
            p === h && "border-primary text-foreground",
          )}
        >
          {l}
        </Link>
      ))}
    </nav>
  );
}
