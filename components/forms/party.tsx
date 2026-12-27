"use client";

import { useId, useState } from "react";
import { Plus, UserRound } from "lucide-react";
import { Input } from "@/components/ui/fields";
import { cn } from "@/lib/utils";
import { useApp } from "./kit";

export function PartyPicker({
  value,
  onChange,
  names,
  ...p
}: {
  value: string;
  onChange: (v: string) => void;
  names?: string[];
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  autoFocus?: boolean;
}) {
  const { shared } = useApp();
  const list = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const all =
    names ??
    [...new Set([...shared.parties.map((x) => x.name), ...shared.members.map((m) => m.name)])].sort(
      (a, b) => a.localeCompare(b),
    );
  const q = value.trim().toLowerCase();
  const exact = all.some((n) => n.toLowerCase() === q);
  const hits = all.filter((n) => !q || exact || n.toLowerCase().includes(q)).slice(0, 30);
  const opts = q && !exact ? [...hits, value.trim()] : hits;
  const pick = (n: string) => {
    onChange(n);
    setOpen(false);
    setAt(-1);
  };

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <UserRound className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
      <Input
        {...p}
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && at >= 0 ? `${list}-${at}` : undefined}
        autoComplete="off"
        maxLength={80}
        className="select-caret pl-9 pr-8"
        placeholder="Choose or type a new name"
        value={value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setAt(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setAt(Math.min(opts.length - 1, at + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAt(Math.max(-1, at - 1));
          } else if (e.key === "Enter" && open && at >= 0) {
            e.preventDefault();
            pick(opts[at]);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && opts.length > 0 && (
        <ul
          id={list}
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
        >
          {opts.map((n, i) => {
            const fresh = i === hits.length;

            return (
              <li
                key={n + i}
                id={`${list}-${i}`}
                role="option"
                aria-selected={i === at}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(n);
                }}
                className={cn(
                  "flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm hover:bg-muted",
                  i === at && "bg-muted",
                  fresh && "font-medium text-primary",
                )}
              >
                {fresh ? (
                  <>
                    <Plus className="size-4" />
                    Add “{n}”
                  </>
                ) : (
                  n
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
