"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import * as L from "lucide-react";
import { useTheme } from "next-themes";
import { APP_NAME } from "@/lib/config";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/auth";
import { Button } from "./ui/button";
import { Dialog, Menu } from "./ui/dialog";
import { useApp } from "./forms/kit";

export const NAV = [
  ["/dashboard", "Dashboard", L.LayoutDashboard],
  ["/transactions", "Transactions", L.ArrowLeftRight],
  ["/loans", "Loans", L.Landmark],
  ["/khata", "Khata Book", L.NotebookPen],
  ["/funds", "Funds", L.Wallet],
  ["/family", "Family", L.Users],
  ["/budgets", "Budgets", L.ChartPie],
  ["/goals", "Savings & Goals", L.PiggyBank],
  ["/net-worth", "Net Worth", L.Scale],
  ["/calculator", "Loan Calculator", L.Calculator],
  ["/health", "Financial Health", L.HeartPulse],
  ["/advisor", "AI Financial Advisor", L.Sparkles],
  ["/calendar", "Calendar", L.CalendarDays],
  ["/reports", "Reports", L.FileText],
  ["/notifications", "Notifications", L.Bell],
  ["/settings", "Settings", L.Settings],
] as const;

export const Logo = () => (
  <span className="flex items-center gap-2.5 font-semibold">
    <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M7 5h10M7 9.5h10M7 5h3.5a4.5 4.5 0 0 1 0 9H7l7 6" />
      </svg>
    </span>
    {APP_NAME}
  </span>
);

function Links({ unread, onGo }: { unread: number; onGo?: () => void }) {
  const path = usePathname();

  return (
    <ul className="space-y-0.5">
      {NAV.map(([href, label, I]) => {
        const on = path === href || path.startsWith(href + "/");

        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onGo}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:h-9",
                on && "bg-soft text-soft-foreground hover:bg-soft hover:text-soft-foreground",
              )}
            >
              <I className="size-[18px] shrink-0" aria-hidden />
              {label}
              {href === "/notifications" && unread > 0 && (
                <span className="num ml-auto rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Shell({
  children,
  unread,
  name,
  username,
}: {
  children: React.ReactNode;
  unread: number;
  name: string;
  username: string;
}) {
  const { open } = useApp();
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [nav, setNav] = useState(false);
  const add = [
    {
      label: "Expense",
      icon: <L.ArrowUpRight />,
      onSelect: () => open({ kind: "txn", type: "expense" }),
    },
    {
      label: "Income",
      icon: <L.ArrowDownLeft />,
      onSelect: () => open({ kind: "txn", type: "income" }),
    },
    {
      label: "You gave (Khata)",
      icon: <L.NotebookPen />,
      onSelect: () => open({ kind: "khata", direction: "gave" }),
    },
    {
      label: "You got (Khata)",
      icon: <L.NotebookPen />,
      onSelect: () => open({ kind: "khata", direction: "got" }),
    },
    null,
    { label: "Loan repayment", icon: <L.CircleCheck />, onSelect: () => open({ kind: "repay" }) },
    {
      label: "Money I lend",
      icon: <L.HandCoins />,
      onSelect: () => open({ kind: "loan", direction: "given" }),
    },
    {
      label: "Money I borrow",
      icon: <L.Landmark />,
      onSelect: () => open({ kind: "loan", direction: "taken" }),
    },
    {
      label: "Scheduled payment",
      icon: <L.CalendarClock />,
      onSelect: () => open({ kind: "scheduled" }),
    },
  ];
  const tab = (href: string, label: string, I: L.LucideIcon) => (
    <Link
      href={href}
      aria-current={path.startsWith(href) ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground",
        path.startsWith(href) && "text-primary",
      )}
    >
      <I className="size-5" aria-hidden />
      {label}
    </Link>
  );

  return (
    <div className="min-h-dvh lg:pl-60">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Skip to content
      </a>
      <aside className="no-print fixed inset-y-0 left-0 hidden w-60 flex-col overflow-y-auto border-r bg-card px-3 py-4 lg:flex">
        <Link href="/dashboard" className="mb-5 px-2">
          <Logo />
        </Link>
        <nav aria-label="Main">
          <Links unread={unread} />
        </nav>
      </aside>
      <header className="no-print sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-2 px-4 sm:px-6">
          <Link href="/dashboard" className="lg:hidden">
            <Logo />
          </Link>
          <div className="flex-1" />
          <Menu
            trigger={
              <Button className="hidden sm:inline-flex">
                <L.Plus />
                Add
              </Button>
            }
            items={add}
          />
          <Button variant="ghost" size="icon" asChild className="relative">
            <Link
              href="/notifications"
              aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
            >
              <L.Bell />
              {unread > 0 && (
                <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-negative" />
              )}
            </Link>
          </Button>
          <Menu
            trigger={
              <button
                aria-label="Account menu"
                className="grid size-9 place-items-center rounded-full bg-violet text-sm font-semibold uppercase text-violet-foreground"
              >
                {(name || username).slice(0, 1)}
              </button>
            }
            items={[
              {
                label: resolvedTheme === "dark" ? "Light mode" : "Dark mode",
                icon: resolvedTheme === "dark" ? <L.Sun /> : <L.Moon />,
                onSelect: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
              },
              {
                label: "Sign out",
                icon: <L.LogOut />,
                onSelect: () => {
                  void signOut();
                },
              },
            ]}
          />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1240px] px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
        {children}
      </main>
      <nav
        aria-label="Quick"
        className="no-print fixed inset-x-0 bottom-0 z-30 flex h-16 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {tab("/dashboard", "Home", L.LayoutDashboard)}
        {tab("/transactions", "Money", L.ArrowLeftRight)}
        <div className="flex flex-1 items-center justify-center">
          <Menu
            trigger={
              <button
                aria-label="Add"
                className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg"
              >
                <L.Plus className="size-6" />
              </button>
            }
            items={add}
          />
        </div>
        {tab("/khata", "Khata", L.NotebookPen)}
        <button
          onClick={() => setNav(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground"
        >
          <L.Menu className="size-5" aria-hidden />
          More
        </button>
      </nav>
      <Dialog open={nav} onOpenChange={setNav} title="Menu">
        <nav aria-label="All pages">
          <Links unread={unread} onGo={() => setNav(false)} />
        </nav>
      </Dialog>
    </div>
  );
}
