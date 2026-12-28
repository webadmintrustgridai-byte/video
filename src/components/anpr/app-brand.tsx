const NAMES = {
  admin: "Gatewatch Admin",
  user: "Gatewatch User",
  visitor: "Gatewatch Visitor",
} as const;

export type GatewatchApp = keyof typeof NAMES;

/** On white in the dark theme too, so the red and blue shield stays clear. */
export function IsiLogo({ className = "h-11" }: { className?: string }) {
  return (
    <span className="inline-flex shrink-0 rounded-md border border-border bg-white px-1 py-0.5">
      <img src="/isi-logo.png" alt="ISI" className={`w-auto object-contain ${className}`} />
    </span>
  );
}

export function AppBrand({ app }: { app: GatewatchApp }) {
  return (
    <span className="flex items-center gap-3">
      <IsiLogo />
      <span className="leading-tight">
        <span className="block font-semibold">{NAMES[app]}</span>
        <span className="block text-xs text-muted-foreground">by ISI</span>
      </span>
    </span>
  );
}
