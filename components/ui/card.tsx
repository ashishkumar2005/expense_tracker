import { cn } from "@/lib/utils";

export const Card = ({ className, ...p }: React.ComponentProps<"section">) => (
  <section
    className={cn("min-w-0 rounded-xl border bg-card shadow-[var(--shadow)]", className)}
    {...p}
  />
);

export function CardHead({
  title,
  hint,
  children,
  className,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pt-4 pb-3",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
