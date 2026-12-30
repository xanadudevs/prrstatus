"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Person = { id: string; label: string };

const field = "rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-60";

// O que só o ADMIN decide: quem é o gestor, se está ativo e o limite de meses.
export default function ContractEditForm({
  contractId,
  currentManagerId,
  currentActive,
  currentMaxMonths,
  people,
}: {
  contractId: string;
  currentManagerId: string;
  currentActive: boolean;
  currentMaxMonths: number;
  people: Person[];
}) {
  const router = useRouter();
  const [managerId, setManagerId] = useState(currentManagerId);
  const [active, setActive] = useState(currentActive);
  const [maxMonths, setMaxMonths] = useState(String(currentMaxMonths));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/contracts/${contractId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ managerId, active, maxMonths: Number(maxMonths) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Erro ao guardar");
      setMessage({ ok: true, text: "Guardado." });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Erro inesperado" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-4 text-sm">
      <div>
        <label htmlFor="a-manager" className="mb-1 block font-medium">
          Gestor do contrato
        </label>
        <select id="a-manager" value={managerId} onChange={(e) => setManagerId(e.target.value)} className={`${field} w-72`}>
          {!people.some((p) => p.id === managerId) && <option value={managerId}>Gestor atual</option>}
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="a-months" className="mb-1 block font-medium">
          Limite (meses)
        </label>
        <input
          id="a-months"
          type="number"
          min={1}
          max={120}
          required
          value={maxMonths}
          onChange={(e) => setMaxMonths(e.target.value)}
          className={`${field} w-28`}
        />
      </div>
      <label className="flex items-center gap-2 pb-2">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4" />
        Contrato ativo
      </label>
      <button
        type="submit"
        disabled={saving}
        className="rounded-full border border-brand-600 px-4 py-2 font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60"
      >
        {saving ? "A guardar..." : "Guardar"}
      </button>
      {message && <p className={`pb-2 ${message.ok ? "text-gray-600" : "text-red-600"}`}>{message.text}</p>}
    </form>
  );
}
