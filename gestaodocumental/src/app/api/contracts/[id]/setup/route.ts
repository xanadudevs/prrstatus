import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canEditContract, day, fromDay } from "@/lib/contracts";
import { addDays, formatDay, formatEuro, formatHours, monthsLimit, normalizeNif, normalizeText } from "@/lib/contractRules";
import { dayField, money } from "@/lib/contractSchema";

const schema = z.object({
  supplierNif: z.string().trim().max(20).nullable(),
  value: money.nullable(),
  priorExecuted: money,
  startDate: dayField,
  endDate: dayField,
  vatRate: z.number().finite().min(0).max(100),
  resources: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1, "Há um recurso sem nome").max(200),
        profile: z.string().trim().max(200).nullable(),
        rate: z.number({ invalid_type_error: "Há um recurso sem rate" }).finite().positive("O rate tem de ser maior que zero"),
        maxHours: z.number().finite().min(0).nullable(),
        active: z.boolean(),
      })
    )
    .max(200),
});

const euro = (v: number | null) => (v === null ? "—" : formatEuro(v));
const date = (v: string | null) => (v === null ? "—" : formatDay(v));

// Back office do gestor do contrato: valor, prazos, recursos e rates, com
// que as faturas são comparadas. Tudo o que muda fica no histórico.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const { id } = await params;
  const [contract, me] = await Promise.all([
    prisma.contract.findUnique({ where: { id }, include: { resources: { include: { _count: { select: { invoiceLines: true } } } } } }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, level: true } }),
  ]);
  if (!contract) return NextResponse.json({ error: "Contrato não encontrado" }, { status: 404 });
  if (!me || !canEditContract(me, contract)) {
    return NextResponse.json({ error: "Só o gestor do contrato pode alterar estes dados" }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }
  const data = parsed.data;
  const nif = data.supplierNif ? normalizeNif(data.supplierNif) : null;

  if (data.startDate && data.endDate && data.endDate <= data.startDate) {
    return NextResponse.json({ error: "A data de fim tem de ser depois do início" }, { status: 400 });
  }
  const limit = monthsLimit({ startDate: data.startDate, maxMonths: contract.maxMonths });
  if (limit && data.endDate && data.endDate >= limit) {
    return NextResponse.json(
      { error: `O contrato não pode passar dos ${contract.maxMonths} meses: a data de fim vai no máximo até ${formatDay(addDays(limit, -1))}` },
      { status: 400 }
    );
  }
  if (data.value !== null && data.priorExecuted > data.value) {
    return NextResponse.json({ error: "O já faturado antes não pode ser maior que o valor contratado" }, { status: 400 });
  }
  const keys = data.resources.filter((r) => r.active).map((r) => normalizeText(r.name));
  if (new Set(keys).size !== keys.length) {
    return NextResponse.json(
      { error: "Há dois recursos ativos com o mesmo nome. Para mudar um rate, desativa o antigo e cria outro" },
      { status: 400 }
    );
  }
  const current = new Map(contract.resources.map((r) => [r.id, r]));
  if (data.resources.some((r) => r.id && !current.has(r.id))) {
    return NextResponse.json({ error: "A lista de recursos mudou entretanto, atualiza a página" }, { status: 409 });
  }

  const changes: string[] = [];
  const changed = (label: string, from: string, to: string) => {
    if (from !== to) changes.push(`${label}: ${from} → ${to}`);
  };
  changed("NIF do fornecedor", contract.supplierNif ?? "—", nif ?? "—");
  changed("Valor contratado", euro(contract.value), euro(data.value));
  changed("Já faturado antes", euro(contract.priorExecuted), euro(data.priorExecuted));
  changed("Início", date(day(contract.startDate)), date(data.startDate));
  changed("Fim", date(day(contract.endDate)), date(data.endDate));
  changed("IVA habitual", `${contract.vatRate}%`, `${data.vatRate}%`);

  const describe = (r: { name: string; profile: string | null; rate: number; maxHours: number | null; active: boolean }) =>
    [r.name, r.profile, `${formatEuro(r.rate)}/h`, r.maxHours !== null && `máx. ${formatHours(r.maxHours)}`, !r.active && "inativo"]
      .filter(Boolean)
      .join(", ");
  const kept = new Set(data.resources.map((r) => r.id).filter(Boolean));
  const removed = contract.resources.filter((r) => !kept.has(r.id));
  const inUse = removed.find((r) => r._count.invoiceLines > 0);
  if (inUse) {
    return NextResponse.json({ error: `${inUse.name} já aparece em faturas: desativa em vez de remover` }, { status: 400 });
  }
  for (const r of removed) changes.push(`Recurso removido: ${describe(r)}`);
  for (const r of data.resources) {
    const before = r.id ? current.get(r.id)! : null;
    if (!before) changes.push(`Recurso novo: ${describe(r)}`);
    else if (describe(before) !== describe(r)) changes.push(`Recurso: ${describe(before)} → ${describe(r)}`);
  }

  await prisma.$transaction([
    prisma.contract.update({
      where: { id },
      data: {
        supplierNif: nif,
        value: data.value,
        priorExecuted: data.priorExecuted,
        startDate: fromDay(data.startDate),
        endDate: fromDay(data.endDate),
        vatRate: data.vatRate,
      },
    }),
    ...(removed.length > 0 ? [prisma.contractResource.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } })] : []),
    ...data.resources.map(({ id: resourceId, ...r }, order) =>
      resourceId
        ? prisma.contractResource.update({ where: { id: resourceId }, data: { ...r, order } })
        : prisma.contractResource.create({ data: { ...r, order, contractId: id } })
    ),
    ...(changes.length > 0
      ? [prisma.contractEvent.create({ data: { contractId: id, actorId: me.id, detail: changes.join("\n") } })]
      : []),
  ]);

  return NextResponse.json({ ok: true });
}
