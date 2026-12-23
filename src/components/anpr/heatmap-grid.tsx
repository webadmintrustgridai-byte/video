/** One hue, light to dark, so more colour always means more people. Null is drawn as a gap. */
export function HeatmapGrid({
  label,
  rows,
  unit,
  max,
}: {
  label: string;
  rows: Array<{ name: string; values: Array<number | null>; max?: number }>;
  unit: string;
  /** Value drawn at full strength. A row can set its own, such as a zone's capacity. */
  max?: number;
}) {
  const highest = max ?? Math.max(1, ...rows.flatMap((r) => r.values.map((v) => v ?? 0)));
  return (
    <div>
      <div className="relative overflow-x-auto">
        <table
          aria-label={label}
          className="w-full min-w-[640px] table-fixed border-separate border-spacing-0.5 text-xs"
        >
          <thead>
            <tr className="text-muted-foreground">
              <th className="w-32 text-left font-medium">
                <span className="sr-only">Row</span>
              </th>
              {Array.from({ length: 24 }, (_, hour) => (
                <th key={hour} className="font-normal tabular-nums">
                  {hour % 3 === 0 ? (
                    String(hour).padStart(2, "0")
                  ) : (
                    <span className="sr-only">{hour}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row" className="truncate pr-2 text-left font-medium" title={row.name}>
                  {row.name}
                </th>
                {row.values.map((value, hour) => {
                  const share = value === null ? 0 : Math.min(1, value / (row.max ?? highest));
                  return (
                    <td
                      key={hour}
                      title={`${row.name}, ${String(hour).padStart(2, "0")}:00: ${
                        value === null ? "no data" : `${value} ${unit}`
                      }`}
                      className={`h-7 rounded-sm ${value === null ? "border border-dashed border-border" : ""}`}
                      style={
                        value === null
                          ? undefined
                          : {
                              background: `color-mix(in oklab, var(--series-in) ${Math.round(share * 100)}%, var(--secondary))`,
                            }
                      }
                    >
                      <span className="sr-only">{value ?? "no data"}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"
        aria-hidden="true"
      >
        <span>Fewer</span>
        <span className="h-2 w-24 rounded-sm bg-linear-to-r from-secondary to-[var(--series-in)]" />
        <span>More</span>
        <span className="ml-3 size-3 rounded-sm border border-dashed border-border" />
        <span>No data</span>
      </div>
    </div>
  );
}
