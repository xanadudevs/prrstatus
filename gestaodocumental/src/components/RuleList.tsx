import type { RuleResult, RuleStatus } from "@/lib/contractRules";

const STATUS: Record<RuleStatus, { icon: string; name: string; style: string }> = {
  block: { icon: "✕", name: "Impede a aprovação", style: "bg-google-red/10 text-[#b3261e]" },
  warn: { icon: "!", name: "Atenção", style: "bg-google-yellow/20 text-[#8a4b00]" },
  ok: { icon: "✓", name: "Cumpre", style: "bg-google-green/15 text-[#1e7e3e]" },
};
const ORDER: RuleStatus[] = ["block", "warn", "ok"];

export default function RuleList({ results }: { results: RuleResult[] }) {
  const sorted = [...results].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  return (
    <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {sorted.map((r) => (
        <li key={r.key} className="flex gap-3 text-sm" data-rule={r.key} data-status={r.status}>
          <span
            title={STATUS[r.status].name}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${STATUS[r.status].style}`}
          >
            <span aria-hidden>{STATUS[r.status].icon}</span>
            <span className="sr-only">{STATUS[r.status].name}</span>
          </span>
          <div className="min-w-0">
            <p className="font-medium text-gray-800">{r.label}</p>
            <p className="text-gray-600">{r.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
