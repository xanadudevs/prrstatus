import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageContracts } from "@/lib/permissions";
import { nameSchema, optional } from "@/lib/userSchema";
import { AuditAction, DocumentStatus } from "@/lib/enums";
import { day } from "@/lib/contracts";
import { addDays, formatDay, monthsLimit } from "@/lib/contractRules";

const schema = z.object({
  name: optional(nameSchema),
  reference: optional(z.string().trim()),
  managerId: optional(z.string()),
  active: z.boolean().optional(),
  maxMonths: z.number().int().min(1, "O limite tem de ser pelo menos 1 mês").max(120).optional(),
});

// ADMIN edita um contrato (nome, gestor, referência, ativo/inativo, limite
// de meses). Valores, prazos e rates são do gestor - ver setup/route.ts.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!canManageContracts(session.user.role)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.contract.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Contrato não encontrado" }, { status: 404 });

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }
  const data = parsed.data;

  const people = await prisma.user.findMany({
    where: { id: { in: [existing.managerId, ...(data.managerId ? [data.managerId] : [])] } },
    select: { id: true, name: true, email: true },
  });
  const nameOf = (userId: string) => {
    const u = people.find((p) => p.id === userId);
    return u?.name ?? u?.email ?? "—";
  };
  if (data.managerId && !people.some((p) => p.id === data.managerId)) {
    return NextResponse.json({ error: "Gestor inválido" }, { status: 400 });
  }

  const endDate = day(existing.endDate);
  if (data.maxMonths !== undefined && endDate) {
    const limit = monthsLimit({ startDate: day(existing.startDate), maxMonths: data.maxMonths });
    if (limit && endDate >= limit) {
      return NextResponse.json(
        { error: `O contrato termina a ${formatDay(endDate)}, depois do novo limite (${formatDay(addDays(limit, -1))})` },
        { status: 400 }
      );
    }
  }

  const changes = [
    ...(data.name && data.name !== existing.name ? [`Nome: ${existing.name} → ${data.name}`] : []),
    ...(data.managerId && data.managerId !== existing.managerId
      ? [`Gestor: ${nameOf(existing.managerId)} → ${nameOf(data.managerId)}`]
      : []),
    ...(data.active !== undefined && data.active !== existing.active ? [data.active ? "Contrato ativado" : "Contrato desativado"] : []),
    ...(data.maxMonths !== undefined && data.maxMonths !== existing.maxMonths
      ? [`Limite de execução: ${existing.maxMonths} → ${data.maxMonths} meses`]
      : []),
  ];

  await prisma.$transaction(async (tx) => {
    if (changes.length > 0) {
      await tx.contractEvent.create({ data: { contractId: id, actorId: session.user.id, detail: changes.join("\n") } });
    }
    // As faturas por validar passam para a caixa do novo gestor.
    if (data.managerId && data.managerId !== existing.managerId) {
      const moving = { contractId: id, status: DocumentStatus.PENDING_VALIDATION, holderId: existing.managerId };
      const invoices = await tx.document.findMany({ where: moving, select: { id: true } });
      await tx.document.updateMany({ where: { ...moving, id: { in: invoices.map((d) => d.id) } }, data: { holderId: data.managerId } });
      await tx.auditLog.createMany({
        data: invoices.map((d) => ({
          documentId: d.id,
          actorId: session.user.id,
          action: AuditAction.FORWARDED,
          targetId: data.managerId,
          meta: "Mudança de gestor do contrato",
        })),
      });
    }
    await tx.contract.update({
    where: { id },
    data: {
      ...(data.name ? { name: data.name } : {}),
      ...(data.reference !== undefined ? { reference: data.reference ?? null } : {}),
      ...(data.managerId ? { managerId: data.managerId } : {}),
      ...(data.active !== undefined ? { active: data.active } : {}),
      ...(data.maxMonths !== undefined ? { maxMonths: data.maxMonths } : {}),
    },
    });
  });

  return NextResponse.json({ ok: true });
}
