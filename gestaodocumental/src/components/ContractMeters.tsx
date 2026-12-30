// Barras de execução: valor consumido e tempo decorrido.
const pct = (v: number) => `${(v * 100).toLocaleString("pt-PT", { maximumFractionDigits: 0 })}%`;

function tone(level: "ok" | "warn" | "block") {
  return level === "block"
    ? { fill: "bg-[#d93025]", track: "bg-google-red/15" }
    : level === "warn"
      ? { fill: "bg-[#e37400]", track: "bg-google-yellow/25" }
      : { fill: "bg-brand-600", track: "bg-brand-100" };
}

export function Meter({
  label,
  value,
  detail,
  compact = false,
}: {
  label: string;
  value: number | null;
  detail?: string;
  compact?: boolean;
}) {
  const t = tone(value === null ? "ok" : value > 1 ? "block" : value >= 0.9 ? "warn" : "ok");
  const bar = (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.min(100, Math.round(value * 100))}
      aria-valuetext={value === null ? "Por preencher" : pct(value)}
      className={`h-2 w-full overflow-hidden rounded-full ${value === null ? "bg-gray-100" : t.track}`}
    >
      <div className={`h-full rounded-full ${t.fill}`} style={{ width: `${Math.min(1, value ?? 0) * 100}%` }} />
    </div>
  );
  if (compact) {
    return (
      <div className="flex min-w-[7rem] items-center gap-2">
        {bar}
        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-gray-600">{value === null ? "—" : pct(value)}</span>
      </div>
    );
  }
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-gray-800">{label}</span>
        <span className="font-medium tabular-nums text-gray-800">{value === null ? "—" : pct(value)}</span>
      </div>
      {bar}
      {detail && <p className="mt-1.5 text-sm text-gray-600">{detail}</p>}
    </div>
  );
}

export function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-surface-border bg-white p-4 shadow-card">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 text-xl font-medium text-gray-900">{value}</p>
      {note && <p className="mt-1 text-sm text-gray-600">{note}</p>}
    </div>
  );
}

export function AlertList({ alerts }: { alerts: { level: "block" | "warn"; text: string }[] }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {alerts.map((a) => (
        <li key={a.text} className="flex gap-3">
          <span
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
              a.level === "block" ? "bg-google-red/10 text-[#b3261e]" : "bg-google-yellow/20 text-[#8a4b00]"
            }`}
          >
            <span aria-hidden>{a.level === "block" ? "✕" : "!"}</span>
            <span className="sr-only">{a.level === "block" ? "Problema" : "Atenção"}</span>
          </span>
          <span className="text-gray-800">{a.text}</span>
        </li>
      ))}
    </ul>
  );
}
