"use client";

import { useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Ctx, useApp, type DialogReq, type Shared } from "./kit";
import { FundForm, KhataForm, PartyForm } from "./khata";
import { LoanForm } from "./loan";
import { RepayForm } from "./repay";
import {
  BudgetForm,
  CategoryForm,
  GoalForm,
  MemberForm,
  MoveForm,
  ScheduledForm,
  WorthForm,
} from "./simple";
import { TxnForm } from "./txn";

const title = (r: DialogReq): string => {
  const e = "edit" in r && r.edit && (!("id" in r.edit) || r.edit.id) ? "Edit " : "";
  switch (r.kind) {
    case "txn":
      return e
        ? "Edit transaction"
        : r.owner
          ? `Add to ${r.owner.name}'s family records`
          : r.type === "income"
            ? "Add income"
            : "Add expense";
    case "loan":
      return e ? "Edit loan" : "Add a loan";
    case "repay":
      return e ? "Edit repayment" : "Record a repayment";
    case "member":
      return e ? "Edit family member" : "Add a family member";
    case "budget":
      return e ? "Edit budget" : "Set a budget";
    case "goal":
      return e ? "Edit goal" : "Add a savings goal";
    case "category":
      return e ? "Edit category" : "Add a category";
    case "asset":
      return e ? "Edit asset" : "Add an asset";
    case "liability":
      return e ? "Edit liability" : "Add a liability";
    case "scheduled":
      return e ? "Edit scheduled item" : "Schedule a payment";
    case "move":
      return r.name;
    case "khata":
      return `${e ? "Edit entry" : r.direction === "gave" ? "You gave" : "You got"}${r.person ? `: ${r.person}` : ""}`;
    case "party":
      return e ? "Edit person" : "Add a person";
    case "fund":
      return e ? "Edit fund" : "Add a fund";
  }
};

export function DialogHost({ shared, children }: { shared: Shared; children: React.ReactNode }) {
  const [req, setReq] = useState<DialogReq | null>(null);
  const [key, setKey] = useState(0);
  const ctx = useMemo(
    () => ({
      shared,
      open: (r: DialogReq) => {
        setReq(r);
        setKey((k) => k + 1);
      },
    }),
    [shared],
  );
  const close = () => setReq(null);

  return (
    <Ctx.Provider value={ctx}>
      {children}
      <Dialog
        open={!!req}
        onOpenChange={(o) => !o && close()}
        title={req ? title(req) : ""}
        wide={req?.kind === "loan" || req?.kind === "goal"}
      >
        {req && (
          <div key={key}>
            {req.kind === "txn" ? (
              <TxnForm req={req} close={close} />
            ) : req.kind === "loan" ? (
              <LoanForm req={req} close={close} />
            ) : req.kind === "repay" ? (
              <RepayForm req={req} close={close} />
            ) : req.kind === "member" ? (
              <MemberForm req={req} close={close} />
            ) : req.kind === "budget" ? (
              <BudgetForm req={req} close={close} />
            ) : req.kind === "goal" ? (
              <GoalForm req={req} close={close} />
            ) : req.kind === "category" ? (
              <CategoryForm req={req} close={close} />
            ) : req.kind === "khata" ? (
              <KhataForm req={req} close={close} />
            ) : req.kind === "party" ? (
              <PartyForm req={req} close={close} />
            ) : req.kind === "fund" ? (
              <FundForm req={req} close={close} />
            ) : req.kind === "scheduled" ? (
              <ScheduledForm req={req} close={close} />
            ) : req.kind === "move" ? (
              <MoveForm req={req} close={close} />
            ) : (
              <WorthForm req={req as never} close={close} />
            )}
          </div>
        )}
      </Dialog>
    </Ctx.Provider>
  );
}

export function OpenButton({
  req,
  children,
  ...p
}: { req: DialogReq } & React.ComponentProps<typeof Button>) {
  const { open } = useApp();

  return (
    <Button {...p} onClick={() => open(req)}>
      {children}
    </Button>
  );
}
