"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays, addMonths, formatDay, formatEuro, round2 } from "@/lib/contractRules";
import { numberText, parseNumber } from "@/lib/numbers";

type Resource = { id?: string; name: string; profile: string; rate: string; maxHours: string; active: boolean; used: boolean };

const input =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";
const cell = "w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm focus:border-brand-500 focus:outline-none";
const label = "mb-1 block text-sm font-medium";
const hint = "mt-1 text-xs text-gray-600";
const card = "rounded-xl border border-surface-border bg-white p-5 shadow-card";
const NEW: Resource = { name: "", profile: "", rate: "", maxHours: "", active: true, used: false };

export default function ContractSetupForm({
  contractId,
  maxMonths,
  initial,
}: {
  contractId: string;
  maxMonths: number;
  initial: {
    supplierNif: string | null;
    value: number | null;
    priorExecuted: number;
    startDate: string | null;
    endDate: string | null;
    vatRate: number;
    resources: {
      id: string;
      name: string;
      profile: string | null;
      rate: number;
      maxHours: number | null;
      active: boolean;
      used: boolean;
    }[];
  };
}) {
  const router = useRouter();
  const [data, setData] = useState({
    supplierNif: initial.supplierNif ?? "",
    value: numberText(initial.value),
    priorExecuted: initial.priorExecuted ? numberText(initial.priorExecuted) : "",
    startDate: initial.startDate ?? "",
    endDate: initial.endDate ?? "",
    vatRate: numberText(initial.vatRate),
  });
  const [resources, setResources] = useState<Resource[]>(
    initial.resources.length > 0
      ? initial.resources.map((r) => ({
          ...r,
          profile: r.profile ?? "",
          rate: numberText(r.rate),
          maxHours: numberText(r.maxHours),
        }))
      : [NEW]
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (field: keyof typeof data) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setData((d) => ({ ...d, [field]: e.target.value }));
  const setResource = (i: number, patch: Partial<Resource>) =>
    setResources((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const lastDay = data.startDate ? addDays(addMonths(data.startDate, maxMonths), -1) : null;
  // Quanto valem as horas previstas, para comparar com o valor contratado.
  const planned = resources
    .filter((r) => r.active)
    .reduce((a, r) => a + (parseNumber(r.rate) || 0) * (parseNumber(r.maxHours) || 0), 0);
  const value = parseNumber(data.value);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const rows = resources.filter((r) => r.id || r.name.trim() || r.profile.trim() || r.rate.trim() || r.maxHours.trim());
    const bad = [data.value, data.priorExecuted, data.vatRate, ...rows.flatMap((r) => [r.rate, r.maxHours])].find((v) =>
      Number.isNaN(parseNumber(v))
    );
    if (bad !== undefined) return setError(`"${bad}" não é um número válido. Usa, por exemplo, 1234,56.`);
    setSaving(true);
    try {
      const res = await fetch(`/api/contracts/${contractId}/setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierNif: data.supplierNif.trim() || null,
          value,
          priorExecuted: parseNumber(data.priorExecuted) ?? 0,
          startDate: data.startDate || null,
          endDate: data.endDate || null,
          vatRate: parseNumber(data.vatRate) ?? 0,
          resources: rows.map((r) => ({
            id: r.id,
            name: r.name,
            profile: r.profile.trim() || null,
            rate: parseNumber(r.rate),
            maxHours: parseNumber(r.maxHours),
            active: r.active,
          })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Erro ao guardar");
      router.push(`/contratos/${contractId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <section className={card}>
        <h2 className="mb-4 text-base font-semibold">1. Fornecedor e valor</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="c-nif" className={label}>
              NIF do fornecedor
            </label>
            <input id="c-nif" value={data.supplierNif} onChange={set("supplierNif")} className={input} />
            <p className={hint}>Apanha faturas enviadas para o contrato errado.</p>
          </div>
          <div>
            <label htmlFor="c-value" className={label}>
              Valor contratado, sem IVA (€)
            </label>
            <input id="c-value" value={data.value} onChange={set("value")} inputMode="decimal" className={input} />
            <p className={hint}>Obrigatório para aprovar faturas. É daqui que sai o saldo.</p>
          </div>
          <div>
            <label htmlFor="c-prior" className={label}>
              Já faturado antes, sem IVA (€)
            </label>
            <input id="c-prior" value={data.priorExecuted} onChange={set("priorExecuted")} inputMode="decimal" className={input} />
            <p className={hint}>Só se o contrato já ia a meio: o que foi pago fora desta aplicação.</p>
          </div>
          <div>
            <label htmlFor="c-vat" className={label}>
              IVA habitual (%)
            </label>
            <input id="c-vat" value={data.vatRate} onChange={set("vatRate")} inputMode="decimal" className={input} />
            <p className={hint}>Só serve para sugerir o IVA ao validar.</p>
          </div>
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-4 text-base font-semibold">2. Prazo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="c-start" className={label}>
              Início
            </label>
            <input id="c-start" type="date" value={data.startDate} onChange={set("startDate")} className={input} />
            <p className={hint}>Obrigatório para aprovar faturas.</p>
          </div>
          <div>
            <label htmlFor="c-end" className={label}>
              Fim
            </label>
            <input id="c-end" type="date" value={data.endDate} onChange={set("endDate")} className={input} />
            <p className={hint}>
              {lastDay ? `No máximo ${formatDay(lastDay)}, para não passar dos ${maxMonths} meses.` : `Limite de ${maxMonths} meses desde o início.`}
            </p>
          </div>
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-base font-semibold">3. Recursos e rates</h2>
        <p className="mb-4 text-sm text-gray-600">
          Uma linha por pessoa ou perfil. Usa o nome como aparece na fatura, para ser reconhecido na leitura automática.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="text-left text-xs text-gray-600">
              <tr>
                <th className="pb-1 pr-2 font-medium">Nome</th>
                <th className="pb-1 pr-2 font-medium">Perfil (opcional)</th>
                <th className="pb-1 pr-2 text-right font-medium">Rate (€/h, sem IVA)</th>
                <th className="pb-1 pr-2 text-right font-medium">Horas previstas (opcional)</th>
                <th className="pb-1 pr-2 font-medium">Ativo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {resources.map((r, i) => (
                <tr key={r.id ?? `n${i}`} className="border-t">
                  <td className="py-1.5 pr-2">
                    <input aria-label="Nome do recurso" value={r.name} onChange={(e) => setResource(i, { name: e.target.value })} className={cell} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input aria-label="Perfil" value={r.profile} onChange={(e) => setResource(i, { profile: e.target.value })} className={cell} />
                  </td>
                  <td className="w-36 py-1.5 pr-2">
                    <input
                      aria-label="Rate"
                      value={r.rate}
                      onChange={(e) => setResource(i, { rate: e.target.value })}
                      inputMode="decimal"
                      className={`${cell} text-right tabular-nums`}
                    />
                  </td>
                  <td className="w-40 py-1.5 pr-2">
                    <input
                      aria-label="Horas previstas"
                      value={r.maxHours}
                      onChange={(e) => setResource(i, { maxHours: e.target.value })}
                      inputMode="decimal"
                      className={`${cell} text-right tabular-nums`}
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input
                      aria-label="Ativo"
                      type="checkbox"
                      checked={r.active}
                      onChange={(e) => setResource(i, { active: e.target.checked })}
                      className="h-4 w-4"
                    />
                  </td>
                  <td className="py-1.5 text-right">
                    {!r.used && (
                      <button
                        type="button"
                        onClick={() => setResources((rs) => rs.filter((_, idx) => idx !== i))}
                        className="text-xs text-[#b3261e] hover:underline"
                      >
                        Remover
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => setResources((rs) => [...rs, NEW])} className="mt-2 text-sm text-brand-700 hover:underline">
          + Adicionar recurso
        </button>
        {planned > 0 && (
          <p className="mt-3 text-sm text-gray-600">
            As horas previstas valem {formatEuro(round2(planned))}
            {value && planned > value + 0.01 ? `, mais do que o valor contratado (${formatEuro(value)}).` : "."}
          </p>
        )}
        <p className="mt-3 text-sm text-gray-600">
          Para uma revisão de preços, desativa a linha antiga e cria outra com o novo rate. As faturas já decididas não mudam.
        </p>
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-shadow hover:bg-brand-700 hover:shadow-md disabled:opacity-60"
        >
          {saving ? "A guardar..." : "Guardar contrato"}
        </button>
        <button
          type="button"
          onClick={() => router.push(`/contratos/${contractId}`)}
          className="rounded-full border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
