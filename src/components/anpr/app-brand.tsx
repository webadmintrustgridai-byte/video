const NAMES = {
  admin: "Gatewatch Admin",
  user: "Gatewatch User",
  visitor: "Gatewatch Visitor",
} as const;

export type GatewatchApp = keyof typeof NAMES;

/** On white in the dark theme too, because the logo is dark blue. */
export function TrustgridLogo({ className = "h-9" }: { className?: string }) {
  return (
    <span className="inline-flex shrink-0 rounded-md border border-border bg-white px-1.5 py-1">
      <img
        src="/trustgrid-logo.png"
        alt="TRUSTGRID.AI"
        className={`w-auto object-contain ${className}`}
      />
    </span>
  );
}

export function AppBrand({ app }: { app: GatewatchApp }) {
  return (
    <span className="flex items-center gap-3">
      <TrustgridLogo />
      <span className="leading-tight">
        <span className="block font-semibold">{NAMES[app]}</span>
        <span className="block text-xs text-muted-foreground">by TRUSTGRID.AI</span>
      </span>
    </span>
  );
}
