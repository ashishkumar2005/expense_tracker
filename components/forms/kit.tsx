"use client";

import { createContext, useContext, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/actions/core";
import type {
  Category,
  Goal,
  Loan,
  Member,
  Repayment,
  Scheduled,
  Settings,
  Txn,
  Budget,
  Asset,
  Liability,
  Party,
  KhataEntry,
  Fund,
} from "@/lib/finance/types";

export interface Shared {
  today: string;
  categories: Category[];
  members: Member[];
  settings: Settings;
  loans: Loan[];
  repayments: Repayment[];
  goals: (Goal & { saved: number })[];
  parties: Party[];
  khata: KhataEntry[];
  funds: Fund[];
}

export type DialogReq =
  | {
      kind: "txn";
      type?: "income" | "expense";
      edit?: Txn;
      person?: string;
      fund?: string;
      owner?: { id: string; name: string; categories: Category[]; members: Member[] };
    }
  | { kind: "loan"; direction?: "given" | "taken"; edit?: Loan }
  | { kind: "repay"; loanId?: string; edit?: Repayment; amount?: number; prepay?: boolean }
  | { kind: "member"; edit?: Member }
  | { kind: "budget"; month?: string; edit?: Partial<Budget> }
  | { kind: "goal"; edit?: Goal }
  | { kind: "category"; edit?: Category; type?: "income" | "expense" }
  | { kind: "asset"; edit?: Asset }
  | { kind: "liability"; edit?: Liability }
  | { kind: "scheduled"; edit?: Scheduled }
  | {
      kind: "khata";
      direction: "gave" | "got";
      person?: string;
      amount?: number;
      edit?: KhataEntry;
      stay?: boolean;
    }
  | { kind: "party"; edit?: Party }
  | { kind: "fund"; edit?: Fund }
  | {
      kind: "move";
      move: "saving_in" | "saving_out" | "asset_buy" | "asset_sell" | "liability_pay";
      id: string;
      name: string;
      max?: number;
    };

export const Ctx = createContext<{ shared: Shared; open: (r: DialogReq) => void } | null>(null);

export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("App context missing");
  return c;
};

export const nowTime = () =>
  new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function useForm<T extends object>(initial: T) {
  const [v, setV] = useState(initial);
  const set = (p: Partial<T>) => setV((o) => ({ ...o, ...p }));
  const bind = <K extends keyof T>(k: K) => ({
    value: (v[k] ?? "") as string,
    onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value } as Partial<T>),
  });

  return { v, set, bind };
}

// The same request id is reused on retries so a double tap cannot save twice
export function useSave(onDone?: () => void) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<{ text: string; field?: string; duplicate?: boolean } | null>(
    null,
  );
  const requestId = useRef<string>(undefined);
  requestId.current ??=
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;

  const run = <R,>(
    fn: (o: { requestId?: string; allowDuplicate: boolean }) => Promise<Result<R>>,
    after?: (data: R) => void,
  ) =>
    start(async () => {
      try {
        const r = await fn({ requestId: requestId.current, allowDuplicate: !!error?.duplicate });
        if (!r.ok) {
          setError({ text: r.error, field: r.field, duplicate: r.duplicate });
          return;
        }

        setError(null);
        if (r.message) toast.success(r.message);
        after?.(r.data);
        onDone?.();
      } catch {
        setError({
          text: "The connection dropped before this was confirmed. Check your internet and try again.",
        });
      }
    });
  const err = (f: string) => (error?.field === f ? error.text : null);

  return useMemo(
    () => ({ pending, error, run, err, clear: () => setError(null) }),
    [pending, error],
  );
}

export function FormFoot({
  save,
  label,
  onCancel,
}: {
  save: ReturnType<typeof useSave>;
  label: string;
  onCancel?: () => void;
}) {
  return (
    <div className="form-foot mt-5">
      {save.error && (
        <p
          role="alert"
          className="mb-3 rounded-md bg-negative-soft px-3 py-2 text-sm text-negative"
        >
          {save.error.text}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={save.pending}>
          {save.pending ? "Saving…" : save.error?.duplicate ? "Save anyway" : label}
        </Button>
      </div>
    </div>
  );
}

export function useAct() {
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<Result<unknown>>, after?: () => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          if (r.message) toast.success(r.message);
          after?.();
        } else toast.error(r.error);
      } catch {
        toast.error("The connection dropped. Check your internet and try again.");
      }
    });
  return { pending, act };
}
