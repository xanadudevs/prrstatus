"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Person = { id: string; label: string };

const inputClass = "w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 text-sm";

export default function CreateContractForm({ people }: { people: Person[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Erro ao criar contrato");
      router.push(`/contratos/${body.id}/editar`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="self-start rounded-full bg-brand-600 shadow-sm transition-shadow hover:shadow-md px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
      >
        + Novo contrato
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-xl border border-surface-border bg-white shadow-card p-4">
      <h2 className="text-sm font-semibold">Novo contrato</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Nome (fornecedor / contrato)</label>
          <input name="name" required className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Nº do contrato (opcional)</label>
          <input name="reference" className={inputClass} />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Gestor de contrato</label>
          <select name="managerId" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Escolhe
            </option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-500">
            Preenche valor, prazo, recursos e rates, e valida as faturas deste contrato.
          </p>
        </div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-full bg-brand-600 shadow-sm transition-shadow hover:shadow-md px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {submitting ? "A criar..." : "Criar contrato"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-full border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
        >
          Fechar
        </button>
      </div>
    </form>
  );
}
