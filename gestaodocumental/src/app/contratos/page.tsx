import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageContracts } from "@/lib/permissions";
import { isDirector } from "@/lib/documents";
import { getPeople } from "@/lib/people";
import { monthlyUsage } from "@/lib/aiBudget";
import { contractMetrics, metricsInclude } from "@/lib/contractMetrics";
import { formatDay, formatEuro, round2 } from "@/lib/contractRules";
import CreateContractForm from "@/components/CreateContractForm";
import { Meter, StatTile } from "@/components/ContractMeters";

// Execução de todos os contratos que o utilizador pode ver.
export default async function ContractsPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const me = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, level: true },
  });
  if (!me) redirect("/login");

  const today = new Date().toISOString().slice(0, 10);
  const all = isDirector(me);
  const canManage = canManageContracts(session.user.role);
  const [rows, people, usage] = await Promise.all([
    prisma.contract.findMany({
      where: all ? {} : { managerId: me.id },
      include: { ...metricsInclude, manager: { select: { name: true, email: true } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    canManage ? getPeople() : [],
    canManage && process.env.ANTHROPIC_API_KEY ? monthlyUsage() : null,
  ]);
  if (!all && rows.length === 0) redirect("/dashboard");

  const contracts = rows.map((c) => ({ ...c, metrics: contractMetrics(c, today) }));
  const active = contracts.filter((c) => c.active);
  const total = (f: (c: (typeof contracts)[number]) => number) => round2(active.reduce((a, c) => a + f(c), 0));
  const noValue = active.filter((c) => c.value === null).length;
  const withAlerts = active.filter((c) => c.metrics.alerts.length > 0).length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="mb-1 text-xl font-semibold">Contratos</h1>
        <p className="text-sm text-gray-600">
          {all ? "Execução de todos os contratos" : "Execução dos contratos que geres"}. Valores sem IVA.
        </p>
      </div>

      {canManage && <CreateContractForm people={people} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Valor contratado"
          value={formatEuro(total((c) => c.value ?? 0))}
          note={`${active.length} ${active.length === 1 ? "contrato ativo" : "contratos ativos"}${noValue ? `, ${noValue} sem valor` : ""}`}
        />
        <StatTile label="Executado" value={formatEuro(total((c) => c.metrics.executed))} />
        <StatTile
          label="Por decidir"
          value={formatEuro(total((c) => c.metrics.pendingNet))}
          note={`${active.reduce((a, c) => a + c.metrics.pendingCount, 0)} fatura(s)`}
        />
        <StatTile label="Saldo" value={formatEuro(total((c) => c.metrics.balance ?? 0))} note={`${withAlerts} com alertas`} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-surface-border bg-white shadow-card">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="border-b bg-surface-sunken text-left text-xs text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Contrato</th>
              <th className="px-4 py-2 font-medium">Valor executado</th>
              <th className="px-4 py-2 font-medium">Tempo decorrido</th>
              <th className="px-4 py-2 text-right font-medium">Saldo</th>
              <th className="px-4 py-2 font-medium">Fim</th>
              <th className="px-4 py-2 font-medium">Alertas</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {contracts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                  Ainda não há contratos.
                </td>
              </tr>
            )}
            {contracts.map(({ metrics: m, ...c }) => (
              <tr key={c.id} className="align-top hover:bg-gray-50">
                <td className="px-4 py-3">
                  <Link href={`/contratos/${c.id}`} className="font-medium text-brand-700 hover:underline">
                    {c.name}
                  </Link>
                  <p className="text-xs text-gray-600">
                    {[c.reference, c.manager.name ?? c.manager.email, !c.active && "inativo"].filter(Boolean).join(" · ")}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <Meter compact label="Valor executado" value={m.executedPct} />
                </td>
                <td className="px-4 py-3">
                  <Meter compact label="Tempo decorrido" value={m.timePct} />
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{m.balance === null ? "—" : formatEuro(m.balance)}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{m.end ? formatDay(m.end) : "—"}</td>
                <td className="max-w-[16rem] px-4 py-3 text-gray-700">
                  {m.alerts.length === 0 ? "Sem alertas" : m.alerts[0].text}
                  {m.alerts.length > 1 && <span className="text-gray-500"> (+{m.alerts.length - 1})</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {usage && (
        <div className="max-w-md">
          <Meter
            label="Leitura automática de faturas este mês"
            value={usage.limit > 0 ? usage.used / usage.limit : null}
            detail={
              usage.limit > 0
                ? `${usage.used.toLocaleString("pt-PT")} de ${usage.limit.toLocaleString("pt-PT")} tokens. Ao chegar ao limite, os dados preenchem-se à mão.`
                : "Desligada: o limite mensal está a zero."
            }
          />
        </div>
      )}
    </div>
  );
}
