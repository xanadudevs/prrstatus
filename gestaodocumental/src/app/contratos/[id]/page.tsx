import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageContracts } from "@/lib/permissions";
import { canEditContract, canViewContract, consumed, day } from "@/lib/contracts";
import { contractMetrics, metricsInclude } from "@/lib/contractMetrics";
import { formatDay, formatEuro, formatHours } from "@/lib/contractRules";
import { formatDate } from "@/lib/labels";
import { getPeople } from "@/lib/people";
import { AlertList, Meter, StatTile } from "@/components/ContractMeters";
import ContractEditForm from "@/components/ContractEditForm";
import DocumentStatusBadge from "@/components/DocumentStatusBadge";
import MonthlyExecutionChart from "@/components/MonthlyExecutionChart";

const card = "rounded-xl border border-surface-border bg-white p-5 shadow-card";

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const { id } = await params;
  const [contract, me] = await Promise.all([
    prisma.contract.findUnique({
      where: { id },
      include: {
        ...metricsInclude,
        manager: { select: { name: true, email: true } },
        events: { include: { actor: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 50 },
      },
    }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, level: true } }),
  ]);
  if (!me) redirect("/login");
  if (!contract || !canViewContract(me, contract)) notFound();

  const m = contractMetrics(contract, new Date().toISOString().slice(0, 10));
  const canEdit = canEditContract(me, contract);
  const people = canManageContracts(session.user.role) ? await getPeople() : null;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/contratos" className="text-sm text-gray-600 hover:text-brand-600">
        ← Contratos
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{contract.name}</h1>
          <p className="text-sm text-gray-600">
            {[
              contract.reference,
              contract.supplierNif && `NIF ${contract.supplierNif}`,
              `Gestor: ${contract.manager.name ?? contract.manager.email}`,
              !contract.active && "Inativo",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {canEdit && (
          <Link
            href={`/contratos/${id}/editar`}
            className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-shadow hover:bg-brand-700 hover:shadow-md"
          >
            {m.missing.length > 0 ? "Preencher contrato" : "Editar contrato e rates"}
          </Link>
        )}
      </div>

      {m.alerts.length > 0 && (
        <div className={card}>
          <h2 className="mb-3 text-sm font-semibold">Alertas</h2>
          <AlertList alerts={m.alerts} />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Valor contratado" value={contract.value === null ? "—" : formatEuro(contract.value)} note="Sem IVA" />
        <StatTile
          label="Executado"
          value={formatEuro(m.executed)}
          note={contract.priorExecuted > 0 ? `${formatEuro(contract.priorExecuted)} antes desta aplicação` : undefined}
        />
        <StatTile label="Por decidir" value={formatEuro(m.pendingNet)} note={`${m.pendingCount} fatura(s)`} />
        <StatTile
          label="Saldo"
          value={m.balance === null ? "—" : formatEuro(m.balance)}
          note={m.pace ? `Ritmo de ${formatEuro(m.pace)}/mês` : undefined}
        />
      </div>

      <div className={`${card} grid gap-6 sm:grid-cols-2`}>
        <Meter
          label="Valor executado"
          value={m.executedPct}
          detail={contract.value === null ? "Falta o valor contratado." : `${formatEuro(m.executed)} de ${formatEuro(contract.value)}`}
        />
        <Meter
          label="Tempo decorrido"
          value={m.timePct}
          detail={
            m.start && m.end
              ? `${m.months} meses completos, de um limite de ${contract.maxMonths}. De ${formatDay(m.start)} a ${formatDay(m.end)}.`
              : "Falta a data de início."
          }
        />
      </div>

      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold">Valor por mês dos serviços</h2>
        <p className="mb-4 text-sm text-gray-600">
          Em euros, sem IVA{contract.priorExecuted > 0 ? "; não inclui o faturado antes desta aplicação" : ""}.
        </p>
        {m.monthly.length === 0 ? (
          <p className="text-sm text-gray-500">Ainda não há faturas com valor neste contrato.</p>
        ) : (
          <MonthlyExecutionChart points={m.monthly} />
        )}
      </div>

      <div className={card}>
        <h2 className="mb-3 text-sm font-semibold">Recursos e rates</h2>
        {m.resources.length === 0 ? (
          <p className="text-sm text-gray-500">Ainda não há recursos. São eles que permitem comparar as horas e os rates das faturas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="text-left text-xs text-gray-600">
                <tr>
                  <th className="py-1 pr-4 font-medium">Recurso</th>
                  <th className="py-1 pr-4 text-right font-medium">Rate acordado</th>
                  <th className="py-1 pr-4 text-right font-medium">Horas aprovadas</th>
                  <th className="py-1 pr-4 text-right font-medium">Previstas</th>
                  <th className="py-1 font-medium">Utilização</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {m.resources.map((r) => (
                  <tr key={r.id} className={r.active ? "" : "text-gray-500"}>
                    <td className="py-2 pr-4">
                      {r.name}
                      {(r.profile || !r.active) && (
                        <span className="text-gray-500"> · {[r.profile, !r.active && "inativo"].filter(Boolean).join(", ")}</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatEuro(r.rate)}/h</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatHours(r.usedHours)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{r.maxHours === null ? "Sem limite" : formatHours(r.maxHours)}</td>
                    <td className="w-40 py-2">
                      {r.maxHours ? <Meter compact label={`Horas de ${r.name}`} value={r.usedHours / r.maxHours} /> : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className={card}>
        <h2 className="mb-3 text-sm font-semibold">Faturas</h2>
        {contract.invoices.length === 0 ? (
          <p className="text-sm text-gray-500">Sem faturas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="text-left text-xs text-gray-600">
                <tr>
                  <th className="py-1 pr-4 font-medium">Referência</th>
                  <th className="py-1 pr-4 font-medium">N.º da fatura</th>
                  <th className="py-1 pr-4 font-medium">Período</th>
                  <th className="py-1 pr-4 text-right font-medium">Sem IVA</th>
                  <th className="py-1 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {contract.invoices.map((d) => {
                  const [from, to] = [day(d.periodStart), day(d.periodEnd)];
                  return (
                    <tr key={d.id}>
                      <td className="py-2 pr-4">
                        <Link href={`/documents/${d.id}`} className="text-brand-700 hover:underline">
                          {d.reference ?? d.title}
                        </Link>
                      </td>
                      <td className="py-2 pr-4">{d.externalRef ?? "—"}</td>
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                        {from && to ? `${formatDay(from)} a ${formatDay(to)}` : "—"}
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{consumed(d) ? formatEuro(consumed(d)) : "—"}</td>
                      <td className="py-2">
                        <DocumentStatusBadge status={d.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {people && (
        <div className={card}>
          <h2 className="mb-1 text-sm font-semibold">Administração</h2>
          <p className="mb-3 text-sm text-gray-600">
            Só administradores. Ao mudar o gestor, as faturas em validação passam para a caixa do novo.
          </p>
          <ContractEditForm
            contractId={id}
            currentManagerId={contract.managerId}
            currentActive={contract.active}
            currentMaxMonths={contract.maxMonths}
            people={people}
          />
        </div>
      )}

      {contract.events.length > 0 && (
        <details className={card}>
          <summary className="cursor-pointer text-sm font-semibold">Histórico de alterações</summary>
          <ol className="mt-3 flex flex-col gap-3 text-sm">
            {contract.events.map((e) => (
              <li key={e.id}>
                <p className="text-gray-600">
                  <span className="font-medium text-gray-800">{e.actor.name ?? e.actor.email}</span> · {formatDate(e.createdAt)}
                </p>
                <p className="whitespace-pre-wrap text-gray-800">{e.detail}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
