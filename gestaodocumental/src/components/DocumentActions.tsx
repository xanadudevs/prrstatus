"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Person = { id: string; label: string };
type Contract = { id: string; label: string };
type Action =
  | "FORWARD"
  | "OPINION"
  | "SUBMIT"
  | "APPROVE"
  | "REJECT"
  | "ESCALATE"
  | "REASSIGN"
  | "RETURN"
  | "CLOSE"
  | "SEND"
  | "EDIT";

type ActionConfig = {
  label: string;
  button: string;
  requires?: "person" | "contract";
  personOptional?: boolean;
  text?: "required" | "optional";
  textLabel?: string;
  style: string;
};

const CONFIG: Record<Exclude<Action, "EDIT">, ActionConfig> = {
  FORWARD: {
    label: "Encaminhar",
    button: "Encaminhar",
    requires: "person",
    text: "optional",
    textLabel: "Despacho / instruções (opcional)",
    style: "bg-brand-600 hover:bg-brand-700 text-white",
  },
  OPINION: {
    label: "Dar parecer",
    button: "Enviar parecer",
    requires: "person",
    personOptional: true,
    text: "required",
    textLabel: "Parecer",
    style: "bg-brand-600 hover:bg-brand-700 text-white",
  },
  SUBMIT: {
    label: "Submeter para apreciação",
    button: "Submeter",
    requires: "person",
    text: "optional",
    textLabel: "Nota (opcional)",
    style: "bg-brand-600 hover:bg-brand-700 text-white",
  },
  APPROVE: {
    label: "Aprovar",
    button: "Aprovar",
    text: "optional",
    textLabel: "Despacho (opcional, aparece no Word)",
    style: "bg-green-600 hover:bg-green-700 text-white",
  },
  REJECT: {
    label: "Recusar",
    button: "Recusar",
    text: "required",
    textLabel: "Motivo da recusa",
    style: "bg-red-600 hover:bg-red-700 text-white",
  },
  ESCALATE: {
    label: "Enviar para parecer do dirigente",
    button: "Enviar",
    text: "optional",
    textLabel: "Nota para o dirigente (opcional)",
    style: "bg-blue-600 hover:bg-blue-700 text-white",
  },
  REASSIGN: {
    label: "Reenviar para o contrato certo",
    button: "Reenviar",
    requires: "contract",
    style: "bg-brand-600 hover:bg-brand-700 text-white",
  },
  RETURN: {
    label: "Devolver ao autor",
    button: "Devolver",
    text: "required",
    textLabel: "O que é preciso corrigir",
    style: "bg-red-600 hover:bg-red-700 text-white",
  },
  CLOSE: {
    label: "Concluir",
    button: "Concluir",
    text: "optional",
    textLabel: "Nota de conclusão (opcional)",
    style: "border border-gray-300 text-gray-700 hover:bg-gray-50",
  },
  SEND: {
    label: "Marcar como enviado",
    button: "Marcar como enviado",
    text: "optional",
    textLabel: "Como/quando foi enviado (opcional)",
    style: "bg-green-600 hover:bg-green-700 text-white",
  },
};

// Numa fatura com contrato, as mesmas ações dizem outra coisa.
function configFor(action: Exclude<Action, "EDIT">, invoice: boolean, exception: boolean): ActionConfig {
  const base = CONFIG[action];
  if (!invoice) return base;
  if (action === "APPROVE")
    return exception
      ? { ...base, label: "Aprovar com exceção", text: "required", textLabel: "Justificação para aprovar com regras por cumprir" }
      : { ...base, textLabel: "Nota (opcional)" };
  if (action === "RETURN") return { ...base, label: "Devolver (não é minha)", textLabel: "Motivo da devolução" };
  return base;
}

export default function DocumentActions({
  documentId,
  actions,
  people,
  contracts,
  defaults,
  invoice = false,
  exception = false,
}: {
  documentId: string;
  actions: Action[];
  people: Person[];
  // Só é preciso quando REASSIGN está disponível.
  contracts?: Contract[];
  // pessoa sugerida por ação, ex: para quem volta o parecer
  defaults: Partial<Record<Action, string>>;
  invoice?: boolean; // fatura com contrato
  exception?: boolean; // há regras do contrato por cumprir
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Exclude<Action, "EDIT"> | null>(null);
  const [toUserId, setToUserId] = useState("");
  const [contractId, setContractId] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function choose(action: Exclude<Action, "EDIT">) {
    setOpen(action);
    setToUserId(defaults[action] ?? "");
    setContractId("");
    setText("");
    setError(null);
  }

  async function run() {
    if (!open) return;
    const cfg = configFor(open, invoice, exception);
    if (cfg.requires === "person" && !cfg.personOptional && !toUserId) return setError("Escolhe a pessoa.");
    if (cfg.requires === "contract" && !contractId) return setError("Escolhe o contrato.");
    if (cfg.text === "required" && !text.trim()) return setError(`Preenche: ${cfg.textLabel}.`);
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/documents/${documentId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: open,
          toUserId: toUserId || undefined,
          contractId: contractId || undefined,
          text: text.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao registar");
      setOpen(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setSubmitting(false);
    }
  }

  if (actions.length === 0) return null;
  const cfg = open ? configFor(open, invoice, exception) : null;

  return (
    <div className="rounded-xl border border-surface-border bg-white shadow-card p-4">
      <h2 className="mb-3 text-sm font-semibold">O que queres fazer?</h2>
      <div className="flex flex-wrap gap-2">
        {actions.includes("EDIT") && (
          <Link
            href={`/documents/${documentId}/editar`}
            className="rounded-full border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Editar
          </Link>
        )}
        {actions
          .filter((a): a is Exclude<Action, "EDIT"> => a !== "EDIT")
          .map((a) => (
            <button
              key={a}
              onClick={() => choose(a)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${open === a ? "ring-2 ring-brand-500 ring-offset-1" : ""} ${CONFIG[a].style}`}
            >
              {configFor(a, invoice, exception).label}
            </button>
          ))}
      </div>

      {open && cfg && (
        <div className="mt-4 flex flex-col gap-3 border-t pt-4">
          {cfg.requires === "person" && (
            <div>
              <label className="mb-1 block text-sm font-medium">
                {open === "OPINION" ? "Enviar parecer para" : open === "SUBMIT" ? "Superior que vai apreciar" : "Encaminhar para"}
              </label>
              <select
                value={toUserId}
                onChange={(e) => setToUserId(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 text-sm"
              >
                <option value="">{cfg.personOptional ? "Quem me enviou o documento" : "Escolhe"}</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {cfg.requires === "contract" && (
            <div>
              <label className="mb-1 block text-sm font-medium">Contrato correto</label>
              <select
                value={contractId}
                onChange={(e) => setContractId(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 text-sm"
              >
                <option value="">Escolhe</option>
                {(contracts ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {cfg.text && (
            <div>
              <label className="mb-1 block text-sm font-medium">{cfg.textLabel}</label>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 text-sm"
              />
            </div>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={run}
              disabled={submitting}
              className={`rounded-full px-4 py-2 text-sm font-medium disabled:opacity-60 ${cfg.style}`}
            >
              {submitting ? "A registar..." : cfg.button}
            </button>
            <button onClick={() => setOpen(null)} className="rounded-full border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
