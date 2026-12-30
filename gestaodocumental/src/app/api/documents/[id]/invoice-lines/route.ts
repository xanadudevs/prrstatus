import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DocumentStatus, Role } from "@/lib/enums";
import { isContractInvoice } from "@/lib/documents";
import { fromDay } from "@/lib/contracts";
import { lineAmount, netOf } from "@/lib/contractRules";
import { dayField, money } from "@/lib/contractSchema";

const lineSchema = z.object({
  resourceId: z.string().nullable(),
  resource: z.string().trim().max(200).nullable(),
  description: z.string().trim().max(500).nullable(),
  hours: money.nullable(),
  rate: money.nullable(),
  amount: money.nullable(),
});

const schema = z.object({
  number: z.string().trim().max(100).nullable(),
  nif: z.string().trim().max(20).nullable(),
  date: dayField,
  periodStart: dayField,
  periodEnd: dayField,
  net: money.nullable(),
  vat: money.nullable(),
  total: money.nullable(),
  lines: z.array(lineSchema).max(200),
});

// O gestor do contrato (ou ADMIN) confirma os dados da fatura enquanto está
// com ele para validar. As regras são avaliadas ao decidir (action/route.ts).
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const { id } = await params;
  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: "Documento não encontrado" }, { status: 404 });
  if (!isContractInvoice(doc)) return NextResponse.json({ error: "Este documento não tem contrato" }, { status: 400 });
  if (
    doc.status !== DocumentStatus.PENDING_VALIDATION ||
    (doc.holderId !== session.user.id && session.user.role !== Role.ADMIN)
  ) {
    return NextResponse.json({ error: "Só o gestor do contrato pode editar a fatura, em validação" }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }
  const { lines, ...data } = parsed.data;

  const ids = [...new Set(lines.map((l) => l.resourceId).filter((v): v is string => v !== null))];
  if ((await prisma.contractResource.count({ where: { id: { in: ids }, contractId: doc.contractId! } })) !== ids.length) {
    return NextResponse.json({ error: "Há um recurso que já não está neste contrato, atualiza a página" }, { status: 400 });
  }

  // Preenche o valor em falta a partir de horas × rate. O valor sem IVA é a
  // soma das linhas; só se nenhuma tiver valor é que se aceita o indicado.
  const resolved = lines.map((l) => ({ ...l, amount: lineAmount(l) }));
  const net = netOf(resolved, data.net);

  const saved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.document.updateMany({
      where: { id, status: doc.status, holderId: doc.holderId, contractId: doc.contractId },
      data: {
        externalRef: data.number || null,
        invoiceNif: data.nif || null,
        invoiceDate: fromDay(data.date),
        periodStart: fromDay(data.periodStart),
        periodEnd: fromDay(data.periodEnd),
        invoiceNet: net,
        invoiceVat: data.vat,
        invoiceTotal: data.total,
        validatedAt: new Date(),
      },
    });
    if (count === 0) return false;
    await tx.invoiceLine.deleteMany({ where: { documentId: id } });
    await tx.invoiceLine.createMany({
      data: resolved.map(({ resourceId, resource, description, ...l }, order) => ({
        ...l,
        documentId: id,
        contractResourceId: resourceId,
        resource: resource || null,
        description: description || null,
        order,
      })),
    });
    return true;
  });
  if (!saved) return NextResponse.json({ error: "O documento mudou entretanto, atualiza a página" }, { status: 409 });

  return NextResponse.json({ ok: true, net });
}
