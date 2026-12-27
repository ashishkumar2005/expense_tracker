"use client";

import { saveSettings } from "@/lib/actions/money";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { useAct } from "./forms/kit";

export function AiConsent({ host }: { host: string }) {
  const { act, pending } = useAct();

  return (
    <Card className="mb-5 p-5">
      <h2 className="font-semibold">Turn on AI-written answers?</h2>
      <p className="mt-1.5 max-w-[75ch] text-sm text-muted-foreground">
        If you agree, each question you ask is sent to {host} with a summary: monthly totals by
        category, balances, loan names and terms, goals and your score. Individual transactions,
        notes, people you lent to and documents are never sent. Without this, answers are still
        calculated from your records inside the app.
      </p>
      <Button
        className="mt-4"
        disabled={pending}
        onClick={() => act(() => saveSettings({ ai_consent: true }))}
      >
        I agree, turn it on
      </Button>
    </Card>
  );
}
