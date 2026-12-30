"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import RuleList from "@/components/RuleList";
import { numberText, parseNumber } from "@/lib/numbers";
import {
  type RuleContract,
  type RuleInvoice,
  type RuleResult,
  evaluateInvoice,
  formatEuro,
  lineAmount,
  netOf,
  round2,
} from "@/lib/contractRules";

type Line = { resourceId: string; resource: string; description: string; hours: string; rate: string; amount: string };
type Initial = Omit<RuleInvoice, "lines"> & { lines: (RuleInvoice["lines"][number] & { description: string | null })[] };

const EMPTY: Line = { resourceId: "", resource: "", description: "", hours: "", rate: "", amount: "" };
const input =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";
const cell = "w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm focus:border-brand-500 focus:outline-none";
const label = "mb-1 block text-sm font-medium";

// NaN (texto que não é número) conta como vazio nas contas ao vivo.
const num = (v: string) => {
  const n = parseNumber(v);
  return n === null || Number.isNaN(n) ? null : n;
};

export default function InvoiceValidation({
  documentId,
  contractId,
  contract,
  initial,
  editable,
  confirmed,
  decided,
  canEditSetup,
}: {
  documentId: string;
  contractId: string;
  // null se quem vê não pode ver os rates e o saldo do contrato
  contract: RuleContract | null;
  initial: Initial;
  editable: boolean;
  confirmed: boolean;
  // regras tal como estavam no momento da decisão
  decided: RuleResult[] | null;
  canEditSetup: boolean;
}) {
  const router = useRouter();
  const [head, setHead] = useState({
    number: initial.number ?? "",
    nif: initial.nif ?? "",
    date: initial.date ?? "",
    periodStart: initial.periodStart ?? "",
    periodEnd: initial.periodEnd ?? "",
    net: numberText(initial.net),
    vat: numberText(initial.vat),
    total: numberText(initial.total),
  });
  const [lines, setLines] = useState<Line[]>(
    initial.lines.length > 0
      ? initial.lines.map((l) => ({
          resourceId: l.resourceId ?? "",
          resource: l.resource ?? "",
          description: l.description ?? "",
          hours: numberText(l.hours),
          rate: numberText(l.rate),
          amount: numberText(l.amount),
        }))
      : [EMPTY]
  );
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filled = lines.filter((l) => Object.values(l).some((v) => v.trim() !== ""));
  const invoice: RuleInvoice = {
    number: head.number.trim() || null,
    nif: head.nif.trim() || null,
    date: head.date || null,
    periodStart: head.periodStart || null,
    periodEnd: head.periodEnd || null,
    receivedAt: initial.receivedAt,
    net: num(head.net),
    vat: num(head.vat),
    total: num(head.total),
    lines: filled.map((l) => ({
      resourceId: l.resourceId || null,
      resource: l.resource || null,
      hours: num(l.hours),
      rate: num(l.rate),
      amount: num(l.amount),
    })),
  };
  // Na decisão conta o valor já calculado (horas × rate) se faltar o da linha.
  const net = netOf(invoice.lines, invoice.net);
  const fromLines = invoice.lines.some((l) => lineAmount(l) !== null);
  const results = decided ?? (contract ? evaluateInvoice(contract, invoice) : null);
  const blocks = results?.filter((r) => r.status === "block").length ?? 0;
  const warns = results?.filter((r) => r.status === "warn").length ?? 0;
  const resources = useMemo(() => contract?.resources ?? [], [contract]);

  function setField(field: keyof typeof head, value: string) {
    setHead((h) => ({ ...h, [field]: value }));
    setDirty(true);
  }

  function setLine(i: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
    setDirty(true);
  }

  function chooseResource(i: number, id: string) {
    const r = resources.find((x) => x.id === id);
    const l = lines[i];
    // Sugere o rate acordado só se a linha ainda não tiver o que foi faturado.
    setLine(i, {
      resourceId: id,
      ...(r && !l.resource.trim() ? { resource: r.name } : {}),
      ...(r && !l.rate.trim() && !l.amount.trim() ? { rate: numberText(r.rate) } : {}),
    });
  }

  function suggestTotals() {
    if (net === null || !contract) return;
    const vat = round2((net * contract.vatRate) / 100);
    setHead((h) => ({ ...h, vat: numberText(vat), total: numberText(round2(net + vat)) }));
    setDirty(true);
  }

  async function save() {
    setError(null);
    const texts = [head.vat, head.total, ...(fromLines ? [] : [head.net]), ...filled.flatMap((l) => [l.hours, l.rate, l.amount])];
    const bad = texts.find((v) => Number.isNaN(parseNumber(v)));
    if (bad !== undefined) return setError(`"${bad}" não é um número válido. Usa, por exemplo, 1234,56.`);
    setSaving(true);
    try {
      const { receivedAt: _, ...data } = invoice;
      const res = await fetch(`/api/documents/${documentId}/invoice-lines`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          net,
          lines: data.lines.map((l, i) => ({ ...l, description: filled[i].description || null })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Erro ao guardar");
      setLines((ls) =>
        ls.map((l) => ({ ...l, amount: l.amount || numberText(lineAmount({ hours: num(l.hours), rate: num(l.rate), amount: null })) }))
      );
      setDirty(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 rounded-xl border border-surface-border bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Validação da fatura</h2>
        {contract && (
          <Link href={`/contratos/${contractId}`} className="text-sm text-brand-700 hover:underline">
            Ver execução do contrato
          </Link>
        )}
      </div>

      <fieldset disabled={!editable} className="contents">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="inv-number" className={label}>
              N.º da fatura
            </label>
            <input id="inv-number" value={head.number} onChange={(e) => setField("number", e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="inv-nif" className={label}>
              NIF do fornecedor
            </label>
            <input id="inv-nif" value={head.nif} onChange={(e) => setField("nif", e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="inv-date" className={label}>
              Data da fatura
            </label>
            <input id="inv-date" type="date" value={head.date} onChange={(e) => setField("date", e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="inv-start" className={label}>
              Serviços de
            </label>
            <input
              id="inv-start"
              type="date"
              value={head.periodStart}
              onChange={(e) => setField("periodStart", e.target.value)}
              className={input}
            />
          </div>
          <div>
            <label htmlFor="inv-end" className={label}>
              Serviços até
            </label>
            <input
              id="inv-end"
              type="date"
              value={head.periodEnd}
              onChange={(e) => setField("periodEnd", e.target.value)}
              className={input}
            />
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Horas e rates</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <thead className="text-left text-xs text-gray-500">
                <tr>
                  <th className="pb-1 pr-2 font-medium">Na fatura</th>
                  {contract && <th className="pb-1 pr-2 font-medium">Recurso do contrato</th>}
                  <th className="pb-1 pr-2 font-medium">Descrição</th>
                  <th className="pb-1 pr-2 text-right font-medium">Horas</th>
                  <th className="pb-1 pr-2 text-right font-medium">Rate faturado</th>
                  {contract && <th className="pb-1 pr-2 text-right font-medium">Rate acordado</th>}
                  <th className="pb-1 pr-2 text-right font-medium">Valor sem IVA</th>
                  {editable && <th />}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const agreed = resources.find((r) => r.id === l.resourceId);
                  const rate = num(l.rate);
                  const diff = agreed && rate !== null ? round2(rate - agreed.rate) : 0;
                  const auto = lineAmount({ hours: num(l.hours), rate, amount: null });
                  return (
                    <tr key={i} className="border-t align-top">
                      <td className="py-1.5 pr-2">
                        <input
                          aria-label="Recurso na fatura"
                          value={l.resource}
                          onChange={(e) => setLine(i, { resource: e.target.value })}
                          className={cell}
                        />
                      </td>
                      {contract && (
                        <td className="py-1.5 pr-2">
                          <select
                            aria-label="Recurso do contrato"
                            value={l.resourceId}
                            onChange={(e) => chooseResource(i, e.target.value)}
                            className={cell}
                          >
                            <option value="">Escolhe</option>
                            {resources
                              .filter((r) => r.active || r.id === l.resourceId)
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                  {r.profile ? ` (${r.profile})` : ""}
                                </option>
                              ))}
                          </select>
                        </td>
                      )}
                      <td className="py-1.5 pr-2">
                        <input
                          aria-label="Descrição"
                          value={l.description}
                          onChange={(e) => setLine(i, { description: e.target.value })}
                          className={cell}
                        />
                      </td>
                      <td className="w-20 py-1.5 pr-2">
                        <input
                          aria-label="Horas"
                          value={l.hours}
                          onChange={(e) => setLine(i, { hours: e.target.value })}
                          inputMode="decimal"
                          className={`${cell} text-right tabular-nums`}
                        />
                      </td>
                      <td className="w-24 py-1.5 pr-2">
                        <input
                          aria-label="Rate faturado"
                          value={l.rate}
                          onChange={(e) => setLine(i, { rate: e.target.value })}
                          inputMode="decimal"
                          className={`${cell} text-right tabular-nums`}
                        />
                      </td>
                      {contract && (
                        <td className="w-28 py-2.5 pr-2 text-right tabular-nums text-gray-600">
                          {agreed ? formatEuro(agreed.rate) : "—"}
                          {diff !== 0 && (
                            <span className={`block text-xs font-medium ${diff > 0 ? "text-[#b3261e]" : "text-[#8a4b00]"}`}>
                              {diff > 0 ? "+" : "−"}
                              {formatEuro(Math.abs(diff))}
                            </span>
                          )}
                        </td>
                      )}
                      <td className="w-28 py-1.5 pr-2">
                        <input
                          aria-label="Valor sem IVA"
                          value={l.amount}
                          placeholder={auto !== null ? numberText(auto) : ""}
                          onChange={(e) => setLine(i, { amount: e.target.value })}
                          inputMode="decimal"
                          className={`${cell} text-right tabular-nums`}
                        />
                      </td>
                      {editable && (
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLines((ls) => ls.filter((_, idx) => idx !== i));
                              setDirty(true);
                            }}
                            className="text-xs text-[#b3261e] hover:underline"
                          >
                            Remover
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {editable && (
            <button
              type="button"
              onClick={() => setLines((ls) => [...ls, EMPTY])}
              className="mt-2 text-sm text-brand-700 hover:underline"
            >
              + Adicionar linha
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-4 border-t pt-4">
          <div className="w-36">
            <label htmlFor="inv-net" className={label}>
              Sem IVA
            </label>
            <input
              id="inv-net"
              value={fromLines ? numberText(net) : head.net}
              readOnly={fromLines}
              title={fromLines ? "Soma das linhas" : undefined}
              onChange={(e) => setField("net", e.target.value)}
              inputMode="decimal"
              className={`${input} text-right tabular-nums read-only:bg-surface-sunken`}
            />
          </div>
          <div className="w-36">
            <label htmlFor="inv-vat" className={label}>
              IVA
            </label>
            <input
              id="inv-vat"
              value={head.vat}
              onChange={(e) => setField("vat", e.target.value)}
              inputMode="decimal"
              className={`${input} text-right tabular-nums`}
            />
          </div>
          <div className="w-40">
            <label htmlFor="inv-total" className={label}>
              Total da fatura
            </label>
            <input
              id="inv-total"
              value={head.total}
              onChange={(e) => setField("total", e.target.value)}
              inputMode="decimal"
              className={`${input} text-right font-medium tabular-nums`}
            />
          </div>
          {editable && contract && net !== null && !head.vat && !head.total && (
            <button type="button" onClick={suggestTotals} className="pb-2 text-sm text-brand-700 hover:underline">
              Calcular com IVA a {numberText(contract.vatRate)}%
            </button>
          )}
        </div>
      </fieldset>

      {results && (
        <div className="border-t pt-4">
          <h3 className="mb-1 text-sm font-semibold">
            {decided ? "Regras no momento da decisão" : "Regras do contrato"}
          </h3>
          <p className="mb-3 text-sm text-gray-600">
            {blocks > 0
              ? `${blocks} ${blocks === 1 ? "regra impede" : "regras impedem"} a aprovação pelo gestor.`
              : warns > 0
                ? "Nada impede a aprovação, mas há pontos a confirmar."
                : "Cumpre todas as regras."}
          </p>
          <RuleList results={results} />
          {!decided && canEditSetup && (
            <Link href={`/contratos/${contractId}/editar`} className="mt-3 inline-block text-sm text-brand-700 hover:underline">
              Editar dados, recursos e rates do contrato
            </Link>
          )}
        </div>
      )}

      {editable && (
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-shadow hover:bg-brand-700 hover:shadow-md disabled:opacity-60"
          >
            {saving ? "A guardar..." : "Confirmar e guardar dados"}
          </button>
          <p className="text-sm text-gray-600">
            {dirty
              ? "Tens alterações por guardar."
              : confirmed
                ? "Dados confirmados. Podes decidir abaixo."
                : "Confirma os dados com a fatura e guarda antes de decidir."}
          </p>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
