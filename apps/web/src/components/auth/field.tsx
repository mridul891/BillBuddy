import { Input } from "@billbuddy/ui/components/input";
import { Label } from "@billbuddy/ui/components/label";
import type { ComponentProps } from "react";

type FieldProps = ComponentProps<typeof Input> & { label: string; error?: string };

export function Field({ label, error, id, ...props }: FieldProps) {
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={Boolean(error)} aria-describedby={errorId} {...props} />
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
