"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { PAYMENT_METHODS, type Category, type Fund, type Member } from "@/lib/finance/types";
import { Button } from "./ui/button";
import { Field, Input, MoneyInput, Select } from "./ui/fields";

export function TxnFilters({
  initial,
  categories,
  members,
  people,
  funds,
}: {
  initial: Record<string, string>;
  categories: Category[];
  members: Member[];
  people: string[];
  funds: Fund[];
}) {
  const router = useRouter();
  const path = usePathname();
  const [v, setV] = useState(initial);
  const active = Object.keys(initial).filter((k) => !["q", "sort", "dir"].includes(k)).length;
  const [more, setMore] = useState(active > 0);
  const go = (x: Record<string, string>) =>
    router.push(`${path}?${new URLSearchParams(Object.entries(x).filter(([, y]) => y))}`, {
      scroll: false,
    });
  const change = (k: string, y: string) => {
    const x = { ...v, [k]: y };
    setV(x);
    if (!["q", "min", "max"].includes(k)) go(x);
  };
  const b = (k: string) => ({
    value: v[k] ?? "",
    onChange: (e: { target: { value: string } }) => change(k, e.target.value),
  });

  return (
    <form
      className="p-4"
      onSubmit={(e) => {
        e.preventDefault();
        go(v);
      }}
    >
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search transactions"
            placeholder="Search title, person, notes or category"
            className="pl-9"
            {...b("q")}
          />
        </div>
        <Select
          aria-label="Sort"
          className="w-44"
          value={`${v.sort ?? "date"}:${v.dir ?? "desc"}`}
          onChange={(e) => {
            const [sort, dir] = e.target.value.split(":");
            const x = { ...v, sort, dir };
            setV(x);
            go(x);
          }}
        >
          <option value="date:desc">Newest first</option>
          <option value="date:asc">Oldest first</option>
          <option value="amount:desc">Largest first</option>
          <option value="amount:asc">Smallest first</option>
          <option value="title:asc">Title A to Z</option>
        </Select>
        <Button variant="outline" aria-expanded={more} onClick={() => setMore(!more)}>
          <SlidersHorizontal />
          Filters{active ? ` (${active})` : ""}
        </Button>
        <Button type="submit" variant="soft">
          Search
        </Button>
      </div>
      {more && (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="From">{(p) => <Input type="date" {...p} {...b("from")} />}</Field>
          <Field label="To">{(p) => <Input type="date" {...p} {...b("to")} />}</Field>
          <Field label="Type">
            {(p) => (
              <Select {...p} {...b("type")}>
                <option value="">All</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
                <option value="transfer">Loans, khata and transfers</option>
              </Select>
            )}
          </Field>
          <Field label="Category">
            {(p) => (
              <Select {...p} {...b("category")}>
                <option value="">All</option>
                {(["expense", "income"] as const).map((k) => (
                  <optgroup key={k} label={k === "expense" ? "Expenses" : "Income"}>
                    {categories
                      .filter((c) => c.kind === k)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Person">
            {(p) => (
              <Select {...p} {...b("person")}>
                <option value="">Anyone</option>
                {people.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Fund">
            {(p) => (
              <Select {...p} {...b("fund")}>
                <option value="">Any</option>
                {funds.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Mode of payment">
            {(p) => (
              <Select {...p} {...b("method")}>
                <option value="">All</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Group">
            {(p) => (
              <Select {...p} {...b("scope")}>
                <option value="">All</option>
                <option value="personal">Personal</option>
                <option value="family">Family</option>
              </Select>
            )}
          </Field>
          <Field label="Family member">
            {(p) => (
              <Select {...p} {...b("member")}>
                <option value="">Anyone</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Minimum">{(p) => <MoneyInput {...p} {...b("min")} />}</Field>
            <Field label="Maximum">{(p) => <MoneyInput {...p} {...b("max")} />}</Field>
          </div>
          {active > 0 && (
            <Button
              variant="ghost"
              className="col-span-full justify-self-start"
              onClick={() => {
                setV({});
                go({});
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
