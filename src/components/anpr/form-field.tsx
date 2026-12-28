import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";

export function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

/** A label above its box. The box needs the id `reg-` and this name. */
export function Field({
  name,
  label,
  children,
}: {
  name: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`reg-${name}`}>{label}</Label>
      {children}
    </div>
  );
}
