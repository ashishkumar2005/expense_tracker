"use client";

import { useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface Uploaded {
  path: string;
  name: string;
  mime: string;
  size: number;
}

export function Upload({
  onDone,
  label = "Attach a file",
}: {
  onDone: (f: Uploaded) => void;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(f?: File) {
    if (!f) return;
    setError("");
    if (f.size > 4 * 1024 * 1024) return setError("Choose a file under 4 MB.");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", f);
      const r = await fetch("/api/upload", { method: "POST", body });
      const d = await r.json();
      if (r.ok) onDone(d);
      else setError(d.error ?? "The file could not be uploaded.");
    } catch {
      setError("The file could not be uploaded. Check your internet and try again.");
    }

    setBusy(false);
    if (ref.current) ref.current.value = "";
  }

  return (
    <div>
      <input
        ref={ref}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(e) => send(e.target.files?.[0])}
      />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>
        <Paperclip />
        {busy ? "Uploading…" : label}
      </Button>
      <span className="ml-2 text-xs text-muted-foreground">PDF or photo, up to 4 MB</span>
      {error && (
        <p role="alert" className="mt-1 text-xs text-negative">
          {error}
        </p>
      )}
    </div>
  );
}

export const FileChip = ({
  path,
  name,
  onRemove,
}: {
  path: string;
  name: string;
  onRemove?: () => void;
}) => (
  <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted px-2.5 py-1 text-[13px]">
    <Paperclip className="size-3.5 shrink-0" />
    <a
      href={`/api/file?path=${encodeURIComponent(path)}`}
      target="_blank"
      rel="noreferrer"
      className="truncate underline-offset-2 hover:underline"
    >
      {name}
    </a>
    {onRemove && (
      <button type="button" onClick={onRemove} aria-label="Remove file">
        <X className="size-3.5" />
      </button>
    )}
  </span>
);
