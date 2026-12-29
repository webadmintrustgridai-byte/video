import type { VehicleAnswer, VehicleKind } from "@/lib/anpr/whose-vehicle";

const KNOWN = "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
const LOOK: Record<VehicleKind, string> = {
  employee: KNOWN,
  company: KNOWN,
  registered: KNOWN,
  visitor: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
  watchlist: "bg-red-500/12 text-red-700 dark:text-red-300",
  unknown: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
};

export const VehicleKindPill = ({ answer }: { answer: VehicleAnswer }) => (
  <span
    className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${LOOK[answer.kind]}`}
  >
    {answer.label}
  </span>
);
