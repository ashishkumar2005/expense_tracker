import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border bg-card hover:bg-muted",
        ghost: "hover:bg-muted",
        soft: "bg-soft text-soft-foreground hover:bg-soft/70",
        danger: "bg-negative text-white dark:text-background hover:bg-negative/90",
      },
      size: { default: "h-10 px-4", sm: "h-8 px-3 text-[13px]", icon: "size-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild,
  ...p
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const C = asChild ? Slot.Root : "button";

  return (
    <C
      {...(asChild ? {} : { type: p.type ?? "button" })}
      className={cn(buttonVariants({ variant, size }), className)}
      {...p}
    />
  );
}
