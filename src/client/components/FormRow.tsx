import type { ReactNode } from "react";
import { Label } from "@/client/components/ui/label";

/** A labelled form control. */
export function FormRow({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p data-testid="form-error" role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
