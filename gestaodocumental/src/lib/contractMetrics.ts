import type { Prisma } from "@prisma/client";
import { DocumentStatus } from "@/lib/enums";
import { PENDING_INVOICE, consumed, day } from "@/lib/contracts";
import {
  LOW_BALANCE,
  MONTHS_WARNING,
  addDays,
  addMonths,
  executionDay,
  formatDay,
  formatEuro,
  formatHours,
  monthsBetween,
  monthsLimit,
  round2,
  setupMissing,
} from "@/lib/contractRules";

export const metricsInclude = {
  resources: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
  invoices: { include: { invoiceLines: true }, orderBy: { createdAt: "desc" } },
} satisfies Prisma.ContractInclude;

type ContractRow = Prisma.ContractGetPayload<{ include: typeof metricsInclude }>;

export type Alert = { level: "block" | "warn"; text: string };
export type MonthPoint = { month: string; approved: number; pending: number };

const DAY_MS = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const invoiceDay = (d: ContractRow["invoices"][number]) =>
  executionDay({ periodEnd: day(d.periodEnd), date: day(d.invoiceDate), receivedAt: day(d.receivedAt) }) ?? day(d.createdAt)!;

// Execução financeira e de prazo de um contrato. Valores sem IVA.
export function contractMetrics(c: ContractRow, today: string) {
  const approved = c.invoices.filter((d) => d.status === DocumentStatus.APPROVED);
  const pending = c.invoices.filter((d) => PENDING_INVOICE.includes(d.status));
  const sum = (ds: typeof approved) => round2(ds.reduce((a, d) => a + consumed(d), 0));

  const executed = round2(c.priorExecuted + sum(approved));
  const pendingNet = sum(pending);
  const balance = c.value === null ? null : round2(c.value - executed);
  const executedPct = c.value ? executed / c.value : null;

  const start = day(c.startDate);
  const limit = monthsLimit({ startDate: start, maxMonths: c.maxMonths });
  const limitEnd = limit ? addDays(limit, -1) : null; // último dia permitido
  const end = day(c.endDate) ?? limitEnd;
  const months = start ? monthsBetween(start, today) : null;
  const timePct = start && end ? Math.min(1, Math.max(0, days(start, today) / Math.max(1, days(start, end) + 1))) : null;

  // Ritmo médio desde o início; só faz sentido com algum tempo decorrido.
  const elapsed = start ? days(start, today) / 30.4375 : 0;
  const pace = elapsed >= 3 && executed > 0 ? round2(executed / elapsed) : null;
  const runsOutOn =
    pace && balance !== null && balance > 0 && end && today < end
      ? addDays(today, Math.min(36500, Math.round((balance / pace) * 30.4375)))
      : null;

  const resources = c.resources.map((r) => ({
    ...r,
    usedHours: approved
      .flatMap((d) => d.invoiceLines)
      .filter((l) => l.contractResourceId === r.id)
      .reduce((a, l) => a + (l.hours ?? 0), 0),
  }));

  const alerts: Alert[] = [];
  const missing = setupMissing({
    value: c.value,
    startDate: start,
    endDate: day(c.endDate),
    supplierNif: c.supplierNif,
    resources: resources,
  });
  if (missing.length > 0) alerts.push({ level: "warn", text: `Falta preencher: ${missing.join(", ")}.` });
  if (limitEnd && today > limitEnd) alerts.push({ level: "block", text: `Passou o limite de ${c.maxMonths} meses (${formatDay(limitEnd)}).` });
  else if (limitEnd && today >= addMonths(limitEnd, -MONTHS_WARNING) && end === limitEnd)
    alerts.push({ level: "warn", text: `O limite de ${c.maxMonths} meses termina a ${formatDay(limitEnd)}.` });
  if (c.endDate && end && end !== limitEnd) {
    if (today > end) alerts.push({ level: "block", text: `O contrato terminou a ${formatDay(end)}.` });
    else if (today >= addMonths(end, -MONTHS_WARNING)) alerts.push({ level: "warn", text: `O contrato termina a ${formatDay(end)}.` });
  }
  if (balance !== null) {
    if (balance < 0) alerts.push({ level: "block", text: `Valor contratado ultrapassado em ${formatEuro(-balance)}.` });
    else if (pendingNet > balance)
      alerts.push({ level: "block", text: `As faturas por decidir (${formatEuro(pendingNet)}) passam o saldo (${formatEuro(balance)}).` });
    else if (balance < c.value! * LOW_BALANCE) alerts.push({ level: "warn", text: `Restam menos de 10% do valor (${formatEuro(balance)}).` });
    if (runsOutOn && end && runsOutOn < end)
      alerts.push({
        level: "warn",
        text: `Ao ritmo atual (${formatEuro(pace!)}/mês), o saldo acaba por volta de ${formatDay(runsOutOn).slice(3)}, antes do fim do contrato.`,
      });
  }
  for (const r of resources) {
    if (r.maxHours && r.usedHours >= r.maxHours * (1 - LOW_BALANCE))
      alerts.push({
        level: r.usedHours > r.maxHours ? "block" : "warn",
        text: `${r.name}: ${formatHours(r.usedHours)} de ${formatHours(r.maxHours)} previstas.`,
      });
  }

  // Um ponto por mês, do início do contrato (ou da 1ª fatura) até hoje.
  const byMonth = new Map<string, MonthPoint>();
  for (const [key, list] of [["approved", approved], ["pending", pending]] as const) {
    for (const d of list) {
      const month = invoiceDay(d).slice(0, 7);
      const point = byMonth.get(month) ?? { month, approved: 0, pending: 0 };
      point[key] = round2(point[key] + consumed(d));
      byMonth.set(month, point);
    }
  }
  const known = [...byMonth.keys()].sort();
  const monthly: MonthPoint[] = [];
  if (known.length > 0) {
    const last = [known[known.length - 1], (end && end < today ? end : today).slice(0, 7)].sort()[1];
    let month = [known[0], (start ?? known[0] + "-01").slice(0, 7)].sort()[0];
    // Limite de segurança: uma data errada não pode gerar milhares de meses.
    if (monthsBetween(`${month}-01`, `${last}-01`) > 60) month = addMonths(`${last}-01`, -60).slice(0, 7);
    for (; month <= last; month = addMonths(`${month}-01`, 1).slice(0, 7))
      monthly.push(byMonth.get(month) ?? { month, approved: 0, pending: 0 });
  }

  return {
    executed,
    pendingNet,
    pendingCount: pending.length,
    balance,
    executedPct,
    start,
    end,
    limitEnd,
    months,
    timePct,
    pace,
    resources,
    alerts,
    missing,
    monthly,
  };
}
