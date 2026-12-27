"use client";

import { useState } from "react";
import { acceptInvite, inviteMember, removeAccess, setAccessRole } from "@/lib/actions/money";
import type { Member } from "@/lib/finance/types";
import { Button } from "./ui/button";
import { Confirm, Dialog } from "./ui/dialog";
import { Field, Input, Select } from "./ui/fields";
import { Badge } from "./ui/bits";
import { FormFoot, useAct, useForm, useSave } from "./forms/kit";
import Link from "next/link";

export interface Access {
  id: string;
  name: string;
  role: "viewer" | "contributor";
  status: string;
  owner_id: string;
  member?: string;
}

export function InviteButton({ members }: { members: Member[] }) {
  const [open, setOpen] = useState(false);
  const save = useSave(() => setOpen(false));
  const { v, bind } = useForm({ username: "", role: "viewer", member: "" });

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Invite by username
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Give family access"
        description="They need their own account. They will only see entries you mark as Family and not private."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => inviteMember({ ...v, member: v.member || null }));
          }}
        >
          <Field label="Their username" error={save.err("username")}>
            {(p) => <Input autoFocus autoCapitalize="none" {...p} {...bind("username")} />}
          </Field>
          <Field label="They can">
            {(p) => (
              <Select {...p} {...bind("role")}>
                <option value="viewer">View family transactions</option>
                <option value="contributor">View, and add their own family entries</option>
              </Select>
            )}
          </Field>
          <Field label="This is">
            {(p) => (
              <Select {...p} {...bind("member")}>
                <option value="">Not linked to a member</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <FormFoot save={save} label="Send invitation" onCancel={() => setOpen(false)} />
        </form>
      </Dialog>
    </>
  );
}

export function AccessList({ items, mine }: { items: Access[]; mine: boolean }) {
  const { act, pending } = useAct();
  const [ask, setAsk] = useState<Access | null>(null);

  return (
    <>
      <ul className="divide-y border-t">
        {items.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{a.name}</p>
              <p className="text-xs text-muted-foreground">
                {a.member ? `${a.member} · ` : ""}
                {a.role === "viewer" ? "Can view" : "Can view and add"}
              </p>
            </div>
            {a.status === "pending" && (
              <Badge tone="warn">{mine ? "Invited" : "Waiting for you"}</Badge>
            )}
            {mine ? (
              <Select
                aria-label={`Access for ${a.name}`}
                className="h-8 w-36"
                value={a.role}
                disabled={pending}
                onChange={(e) => act(() => setAccessRole(a.id, e.target.value as "viewer"))}
              >
                <option value="viewer">Can view</option>
                <option value="contributor">Can add too</option>
              </Select>
            ) : a.status === "pending" ? (
              <Button size="sm" disabled={pending} onClick={() => act(() => acceptInvite(a.id))}>
                Accept
              </Button>
            ) : (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/family/shared/${a.owner_id}`}>Open</Link>
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsk(a)}>
              {mine ? "Remove" : a.status === "pending" ? "Decline" : "Leave"}
            </Button>
          </li>
        ))}
      </ul>
      <Confirm
        open={!!ask}
        onOpenChange={() => setAsk(null)}
        title={
          mine ? `Remove ${ask?.name}'s access?` : `Stop seeing ${ask?.name}'s family records?`
        }
        body="This takes effect immediately. No transactions are deleted."
        action={mine ? "Remove access" : "Confirm"}
        onConfirm={() => ask && act(() => removeAccess(ask.id))}
      />
    </>
  );
}
