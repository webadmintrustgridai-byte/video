import { createContext, useContext } from "react";

/** The company name is always written like this, never as "TrustGrid" alone. */
export const BRAND = "TRUSTGRID.AI";

export const APP_NAMES = {
  admin: "Command Center",
  visitor: "Visitor",
  integration: "Integration",
} as const;

export type BrandApp = keyof typeof APP_NAMES;

/** Which app this is, so that the shared sign-in page shows the right name. */
export const ThisApp = createContext<BrandApp>("admin");

/** On white in the dark theme too, because the sign is dark blue. */
export function BrandLogo({ className = "h-7" }: { className?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-lg border border-border bg-white px-2 py-1.5">
      <img src="/trustgrid-logo.svg" alt={BRAND} className={`w-auto object-contain ${className}`} />
    </span>
  );
}

export function AppBrand({ app }: { app?: BrandApp }) {
  const here = useContext(ThisApp);
  return (
    <span className="flex items-center gap-3">
      <BrandLogo />
      <span className="leading-tight">
        <span className="block font-bold tracking-wide text-primary">{BRAND}</span>
        <span className="block text-xs text-muted-foreground">{APP_NAMES[app ?? here]}</span>
      </span>
    </span>
  );
}
