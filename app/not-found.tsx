import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-[70dvh] place-items-center px-4 text-center">
      <div>
        <h1 className="text-2xl font-semibold">This page does not exist</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The record may have been deleted, or the link is wrong.
        </p>
        <Button asChild className="mt-5">
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    </main>
  );
}
