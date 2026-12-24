/** Each app has its own logo, so people can tell them apart on a phone or in browser tabs. */
const APPS = {
  admin: {
    name: "Gatewatch Admin",
    color: "#00008b",
    // A shield with a tick
    paths: ["M32 11 49 17v13c0 11-7 18-17 23-10-5-17-12-17-23V17z", "m24 32 6 6 11-12"],
  },
  user: {
    name: "Gatewatch User",
    color: "#6d28d9",
    // Bars of a chart
    paths: ["M14 50h36", "M20 42V30", "M32 42V16", "M44 42V24"],
  },
  visitor: {
    name: "Gatewatch Visitor",
    color: "#0f766e",
    // A visitor badge with a person on it
    paths: [
      "M18 17h28a3 3 0 0 1 3 3v30a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3V20a3 3 0 0 1 3-3z",
      "M27 17v-6h10v6",
      "M32 25a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
      "M23 46c1-5 4-7 9-7s8 2 9 7",
    ],
  },
} as const;

export type GatewatchApp = keyof typeof APPS;

export function AppLogo({ app, className = "size-10" }: { app: GatewatchApp; className?: string }) {
  const { color, paths } = APPS[app];
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill={color} />
      <g fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}

export function AppBrand({ app }: { app: GatewatchApp }) {
  return (
    <span className="flex items-center gap-3">
      <AppLogo app={app} />
      <span className="leading-tight">
        <span className="block font-semibold">{APPS[app].name}</span>
        <span className="block text-xs text-muted-foreground">by TrustGrid.ai</span>
      </span>
    </span>
  );
}
