"use client";

import { Dialog as D, AlertDialog as A, DropdownMenu as M } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "./button";

const overlay =
  "fixed inset-0 z-50 bg-black/35 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0";

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={overlay} />
        <D.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "dialog-body fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-xl border bg-popover p-5 shadow-xl duration-200 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-8 data-[state=open]:fade-in-0 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:data-[state=open]:slide-in-from-bottom-2",
            wide ? "sm:max-w-2xl" : "sm:max-w-md",
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-lg font-semibold">{title}</D.Title>
              {description && (
                <D.Description className="mt-0.5 text-sm text-muted-foreground">
                  {description}
                </D.Description>
              )}
            </div>
            <D.Close asChild>
              <Button variant="ghost" size="icon" className="-mr-2 -mt-1" aria-label="Close">
                <X />
              </Button>
            </D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Confirm({
  open,
  onOpenChange,
  title,
  body,
  action,
  onConfirm,
  danger = true,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  body: React.ReactNode;
  action: string;
  onConfirm: () => void;
  danger?: boolean;
}) {
  return (
    <A.Root open={open} onOpenChange={onOpenChange}>
      <A.Portal>
        <A.Overlay className={overlay} />
        <A.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-popover p-5 shadow-xl">
          <A.Title className="font-semibold">{title}</A.Title>
          <A.Description asChild>
            <div className="mt-1.5 text-sm text-muted-foreground">{body}</div>
          </A.Description>
          <div className="mt-5 flex justify-end gap-2">
            <A.Cancel className={buttonVariants({ variant: "outline" })}>Cancel</A.Cancel>
            <A.Action
              className={buttonVariants({ variant: danger ? "danger" : "default" })}
              onClick={onConfirm}
            >
              {action}
            </A.Action>
          </div>
        </A.Content>
      </A.Portal>
    </A.Root>
  );
}

export function Menu({
  trigger,
  items,
  align = "end",
}: {
  trigger: React.ReactNode;
  align?: "start" | "end";
  items: ({
    label: string;
    icon?: React.ReactNode;
    onSelect: () => void;
    danger?: boolean;
  } | null)[];
}) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content
          align={align}
          sideOffset={6}
          className="z-50 min-w-44 rounded-lg border bg-popover p-1 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          {items.map((x, i) =>
            x ? (
              <M.Item
                key={i}
                onSelect={x.onSelect}
                className={cn(
                  "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground",
                  x.danger && "text-negative [&_svg]:text-negative",
                )}
              >
                {x.icon}
                {x.label}
              </M.Item>
            ) : (
              <M.Separator key={i} className="my-1 h-px bg-border" />
            ),
          )}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}
