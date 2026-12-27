"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { SUGGESTED } from "@/lib/finance/chat";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

interface Msg {
  role: "user" | "assistant";
  text: string;
  source?: "ai" | "records";
  unverified?: string[];
  note?: string;
  error?: boolean;
}

export function AdvisorChat({ ask, live }: { ask?: string; live: boolean }) {
  const [log, setLog] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const sent = useRef(false);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const history = log.filter((m) => !m.error).map(({ role, text }) => ({ role, text }));
    setLog((l) => [...l, { role: "user", text: question }]);
    setQ("");
    setBusy(true);
    try {
      const r = await fetch("/api/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });
      const d = await r.json();
      setLog((l) => [
        ...l,
        r.ok
          ? { role: "assistant", ...d }
          : { role: "assistant", text: d.error ?? "That did not work. Try again.", error: true },
      ]);
    } catch {
      setLog((l) => [
        ...l,
        {
          role: "assistant",
          text: "The connection dropped. Check your internet and ask again.",
          error: true,
        },
      ]);
    }

    setBusy(false);
  }

  useEffect(() => {
    if (ask && !sent.current) {
      sent.current = true;
      void send(ask);
    }
  }, []);

  useEffect(() => {
    if (log.length) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [log, busy]);

  return (
    <Card className="flex h-[620px] max-h-[80dvh] flex-col">
      <div className="flex items-center gap-2.5 border-b px-5 py-3.5">
        <Sparkles className="size-4 text-violet-foreground" />
        <h2 className="text-[15px] font-semibold">Ask about your money</h2>
        <span className="ml-auto hidden text-xs text-muted-foreground sm:block">
          {live ? "AI with your records" : "Answers from your records"}
        </span>
      </div>
      <div ref={box} className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
        {!log.length && (
          <div>
            <p className="text-sm text-muted-foreground">
              Every answer uses the income, expenses and loans you recorded. Try one of these:
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTED.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-full border px-3 py-1.5 text-left text-[13px] hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {log.map((m, i) =>
          m.role === "user" ? (
            <p
              key={i}
              className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground"
            >
              {m.text}
            </p>
          ) : (
            <div key={i} className="max-w-[92%]">
              <p
                className={
                  "num whitespace-pre-wrap rounded-xl rounded-bl-sm px-4 py-3 text-sm leading-relaxed " +
                  (m.error ? "bg-negative-soft text-negative" : "bg-muted")
                }
              >
                {m.text}
              </p>
              {m.note && <p className="mt-1 text-xs text-muted-foreground">{m.note}</p>}
              {!!m.unverified?.length && (
                <p className="mt-1 text-xs text-warning">
                  Not found in your records, so treat as estimates: {m.unverified.join(", ")}
                </p>
              )}
              {!m.error && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {m.source === "ai"
                    ? "Written by AI from your records"
                    : "Calculated from your records"}
                </p>
              )}
            </div>
          ),
        )}
        {busy && (
          <p className="w-fit animate-pulse rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
            Checking your records…
          </p>
        )}
      </div>
      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(q);
        }}
      >
        <input
          aria-label="Your question"
          value={q}
          maxLength={1000}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask about spending, loans or savings"
          className="h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25"
        />
        <Button
          type="submit"
          size="icon"
          className="size-10"
          aria-label="Send"
          disabled={busy || !q.trim()}
        >
          <ArrowUp />
        </Button>
      </form>
    </Card>
  );
}
