export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse space-y-5">
      <div className="h-8 w-48 rounded-md bg-muted" />
      <div className="h-36 rounded-xl bg-muted" />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="h-64 rounded-xl bg-muted" />
        <div className="h-64 rounded-xl bg-muted" />
      </div>
    </div>
  );
}
