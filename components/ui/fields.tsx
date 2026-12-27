"use client";

import { useId } from "react";
import { Switch as S, Slider as R } from "radix-ui";
import { cn } from "@/lib/utils";

const base =
  "w-full rounded-md border border-input bg-card px-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:opacity-60 aria-invalid:border-negative";

export const Input = ({ className, ...p }: React.ComponentProps<"input">) => (
  <input className={cn(base, "h-10", className)} {...p} />
);

export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => (
  <textarea rows={2} className={cn(base, "py-2", className)} {...p} />
);

export const Select = ({ className, ...p }: React.ComponentProps<"select">) => (
  <select className={cn(base, "h-10 select-caret appearance-none pr-8", className)} {...p} />
);

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  children: (id: {
    id: string;
    "aria-invalid"?: boolean;
    "aria-describedby"?: string;
  }) => React.ReactNode;
  className?: string;
}) {
  const id = useId();

  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error || hint ? id + "h" : undefined,
      })}
      {(error || hint) && (
        <p
          id={id + "h"}
          className={cn("mt-1 text-xs", error ? "text-negative" : "text-muted-foreground")}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function MoneyInput({
  className,
  big,
  ...p
}: Omit<React.ComponentProps<"input">, "type"> & { big?: boolean }) {
  return (
    <div className="relative">
      <span
        className={cn(
          "pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground",
          big && "text-2xl",
        )}
      >
        ₹
      </span>
      <Input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        className={cn("num pl-7", big && "h-14 pl-10 text-2xl font-semibold", className)}
        {...p}
        onChange={(e) => {
          e.target.value = e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
          p.onChange?.(e);
        }}
      />
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();

  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <label htmlFor={id} className="min-w-0 cursor-pointer text-sm font-medium">
        {label}
        {hint && (
          <span className="mt-0.5 block text-[13px] font-normal text-muted-foreground">{hint}</span>
        )}
      </label>
      <S.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="relative mt-0.5 h-6 w-10 shrink-0 rounded-full bg-input transition-colors data-[state=checked]:bg-primary"
      >
        <S.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </S.Root>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("flex rounded-md bg-muted p-1", className)}
    >
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "min-h-8 flex-1 rounded-[6px] px-3 text-[13px] font-medium text-muted-foreground transition-colors",
            value === v && "bg-card text-foreground shadow-sm",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function Range({
  value,
  onChange,
  min,
  max,
  step,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step: number;
  label: string;
}) {
  return (
    <R.Root
      value={[value]}
      onValueChange={([v]) => onChange(v)}
      min={min}
      max={max}
      step={step}
      className="relative flex h-8 w-full touch-none items-center"
    >
      <R.Track className="relative h-1.5 grow rounded-full bg-muted">
        <R.Range className="absolute h-full rounded-full bg-primary" />
      </R.Track>
      <R.Thumb
        aria-label={label}
        className="block size-5 rounded-full border-2 border-primary bg-card shadow"
      />
    </R.Root>
  );
}
