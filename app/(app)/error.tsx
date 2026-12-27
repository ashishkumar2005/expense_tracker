"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="grid min-h-[50dvh] place-items-center text-center">
      <div>
        <h1 className="text-xl font-semibold">This page could not load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your records are safe. Check your connection, then try again.
        </p>
        <Button className="mt-5" onClick={reset}>
          Try again
        </Button>
      </div>
    </div>
  );
}
