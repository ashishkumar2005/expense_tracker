"use client";

import Link from "next/link";
import { markRead } from "@/lib/actions/money";
import { Badge } from "./ui/bits";
import { Button } from "./ui/button";
import { useAct } from "./forms/kit";

export interface Note {
  id: string;
  title: string;
  body: string;
  href: string;
  severity: string;
  kind?: string;
  is_read: boolean;
  when: string;
}

export function MarkAll() {
  const { act, pending } = useAct();

  return (
    <Button variant="outline" disabled={pending} onClick={() => act(() => markRead("all"))}>
      Mark all as read
    </Button>
  );
}

export function NoteRow({ n }: { n: Note }) {
  const { act, pending } = useAct();

  return (
    <li
      className={
        "flex items-start gap-3 px-5 py-4 " + (n.is_read ? "text-muted-foreground" : "bg-soft/40")
      }
    >
      <span
        aria-hidden
        className={
          "mt-1.5 size-2 shrink-0 rounded-full " +
          (n.is_read
            ? "bg-border"
            : ({ critical: "bg-overdue", warning: "bg-[#e0a021]", success: "bg-positive" }[
                n.severity
              ] ?? "bg-primary"))
        }
      />
      <div className="min-w-0 flex-1 text-sm">
        <Link
          href={n.href || "#"}
          onClick={() => {
            if (!n.is_read) act(() => markRead(n.id));
          }}
          className="font-medium hover:underline"
        >
          {n.title}
        </Link>
        {n.kind === "overdue" && (
          <Badge tone="overdue" className="ml-2">
            Overdue
          </Badge>
        )}
        <p className="num text-muted-foreground">{n.body}</p>
        <p className="mt-1 text-xs text-muted-foreground">{n.when}</p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => act(() => markRead(n.id, !n.is_read))}
      >
        {n.is_read ? "Mark unread" : "Mark read"}
      </Button>
    </li>
  );
}
