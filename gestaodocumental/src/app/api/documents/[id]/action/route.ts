import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DB_SCHEMA } from "@/lib/dbSchema.mjs";
import { AuditAction, DocumentStatus } from "@/lib/enums";
import { loadRuleContract, toRuleInvoice } from "@/lib/contracts";
import { type RuleResult, evaluateInvoice, isBlocked, matchResource } from "@/lib/contractRules";
import { DocumentActionType, availableActions, findDirector, isContractInvoice } from "@/lib/documents";

const schema = z.object({
  action: z.nativeEnum(DocumentActionType),
  toUserId: z.string().optional(),
  contractId: z.string().optional(),
  text: z.string().trim().max(5000).optional(),
});

// Faz avançar o documento no circuito. Quem pode fazer o quê está em
// availableActions (src/lib/documents.ts).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  const { action, toUserId, contractId } = parsed.data;
  const text = parsed.data.text || null;

  const { id } = await params;
  const [doc, me] = await Promise.all([
    prisma.document.findUnique({ where: { id } }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, level: true } }),
  ]);
  if (!doc) return NextResponse.json({ error: "Documento não encontrado" }, { status: 404 });
  if (!me) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!availableActions(doc, me).includes(action) || action === DocumentActionType.EDIT) {
    return NextResponse.json({ error: "Não podes fazer esta ação neste documento" }, { status: 403 });
  }

  async function target(required: boolean) {
    if (!toUserId) return required ? null : undefined;
    const user = await prisma.user.findUnique({ where: { id: toUserId } });
    return user && user.id !== me!.id ? user : null;
  }

  // Fatura: aprovar, recusar ou escalar são decisões que só fazem sentido
  // depois de o gestor confirmar os dados ("valida horas vs rates e valor
  // final"); a leitura automática não conta como confirmação. "Devolver"
  // (gestor errado) fica de fora, é um passo anterior a sequer validar.
  const deciding =
    isContractInvoice(doc) &&
    (action === DocumentActionType.APPROVE ||
      action === DocumentActionType.REJECT ||
      action === DocumentActionType.ESCALATE);
  if (deciding && doc.status === DocumentStatus.PENDING_VALIDATION && !doc.validatedAt) {
    return NextResponse.json({ error: "Confirma e guarda os dados da fatura antes de decidir" }, { status: 400 });
  }

  let data: Record<string, unknown> = {};
  let log: { action: string; targetId?: string | null } = { action: "" };

  switch (action) {
    case DocumentActionType.FORWARD: {
      const to = await target(true);
      if (!to) return NextResponse.json({ error: "Escolhe para quem encaminhas" }, { status: 400 });
      data = { holderId: to.id, ...(doc.status === DocumentStatus.RECEIVED ? { status: DocumentStatus.IN_PROGRESS } : {}) };
      log = { action: AuditAction.FORWARDED, targetId: to.id };
      break;
    }
    case DocumentActionType.OPINION: {
      if (!text) return NextResponse.json({ error: "Escreve o parecer" }, { status: 400 });
      // Por omissão, o parecer sobe para quem encaminhou o documento a
      // esta pessoa (não para quem lhe respondeu com outro parecer).
      let to = await target(false);
      if (to === undefined) {
        const last = await prisma.auditLog.findFirst({
          where: {
            documentId: id,
            targetId: me.id,
            action: { in: [AuditAction.FORWARDED, AuditAction.SUBMITTED, AuditAction.REGISTERED] },
          },
          orderBy: { createdAt: "desc" },
        });
        to = last && last.actorId !== me.id ? await prisma.user.findUnique({ where: { id: last.actorId } }) : null;
      }
      if (!to) return NextResponse.json({ error: "Escolhe a quem envias o parecer" }, { status: 400 });
      data = { holderId: to.id };
      log = { action: AuditAction.OPINION, targetId: to.id };
      break;
    }
    case DocumentActionType.SUBMIT: {
      const to = await target(true);
      if (!to) return NextResponse.json({ error: "Escolhe o superior que vai apreciar" }, { status: 400 });
      data = { holderId: to.id, status: DocumentStatus.IN_REVIEW, submittedAt: new Date() };
      log = { action: AuditAction.SUBMITTED, targetId: to.id };
      break;
    }
    case DocumentActionType.APPROVE:
      if (isContractInvoice(doc)) {
        // Fatura: aprovar fecha o processo (não volta para a DF).
        data = { status: DocumentStatus.APPROVED, decidedAt: new Date(), decisionReason: text, holderId: null };
        log = { action: AuditAction.APPROVED };
      } else {
        data = { status: DocumentStatus.APPROVED, decidedAt: new Date(), decisionReason: text, holderId: doc.uploadedById };
        log = { action: AuditAction.APPROVED, targetId: doc.uploadedById };
      }
      break;
    case DocumentActionType.REJECT:
      if (!text) return NextResponse.json({ error: "Escreve o motivo da recusa" }, { status: 400 });
      data = { status: DocumentStatus.REJECTED, decidedAt: new Date(), decisionReason: text, holderId: null };
      log = { action: AuditAction.REJECTED };
      break;
    case DocumentActionType.ESCALATE: {
      const director = await findDirector(prisma);
      if (!director) return NextResponse.json({ error: "Não há dirigente configurado" }, { status: 400 });
      data = { status: DocumentStatus.PENDING_OPINION, holderId: director.id };
      log = { action: AuditAction.ESCALATED, targetId: director.id };
      break;
    }
    case DocumentActionType.REASSIGN: {
      if (!contractId) return NextResponse.json({ error: "Escolhe o contrato correto" }, { status: 400 });
      const contract = await prisma.contract.findFirst({ where: { id: contractId, active: true } });
      if (!contract) return NextResponse.json({ error: "Contrato inválido" }, { status: 400 });
      // O novo gestor volta a confirmar, com os recursos do contrato dele.
      data = {
        status: DocumentStatus.PENDING_VALIDATION,
        holderId: contract.managerId,
        contractId: contract.id,
        validatedAt: null,
      };
      log = { action: AuditAction.FORWARDED, targetId: contract.managerId };
      break;
    }
    case DocumentActionType.RETURN:
      if (!text) return NextResponse.json({ error: "Indica o que é preciso corrigir" }, { status: 400 });
      data = { status: DocumentStatus.RETURNED, holderId: doc.uploadedById };
      log = { action: AuditAction.RETURNED, targetId: doc.uploadedById };
      break;
    case DocumentActionType.CLOSE:
      data = { status: DocumentStatus.CLOSED, holderId: null, decidedAt: new Date() };
      log = { action: AuditAction.CLOSED };
      break;
    case DocumentActionType.SEND:
      data = { status: DocumentStatus.SENT, holderId: null, sentAt: new Date() };
      log = { action: AuditAction.SENT };
      break;
  }

  const error = await prisma.$transaction(async (tx) => {
    if (deciding) {
      // Bloqueia o contrato até ao fim: duas aprovações ao mesmo tempo não
      // podem gastar o mesmo saldo.
      await tx.$queryRaw`SELECT id FROM ${Prisma.raw(`"${DB_SCHEMA}"."Contract"`)} WHERE id = ${doc.contractId} FOR UPDATE`;
      const [contract, invoice] = await Promise.all([
        loadRuleContract(tx, doc.contractId!, id),
        tx.document.findUniqueOrThrow({ where: { id }, include: { invoiceLines: true } }),
      ]);
      const results: RuleResult[] = contract ? evaluateInvoice(contract, toRuleInvoice(invoice)) : [];
      if (action === DocumentActionType.APPROVE && isBlocked(results)) {
        const failed = results.filter((r) => r.status === "block").map((r) => `${r.label}: ${r.detail}`);
        if (doc.status === DocumentStatus.PENDING_VALIDATION) {
          return { status: 400, error: `Não podes aprovar. ${failed.join(" ")}` };
        }
        // O dirigente pode autorizar a exceção, mas tem de a justificar.
        if (!text) return { status: 400, error: "Há regras por cumprir: escreve a justificação para aprovar na mesma" };
      }
      data.ruleResults = results;
    }

    // Só avança se o documento não mudou entretanto (duas pessoas ao mesmo tempo).
    const { count } = await tx.document.updateMany({
      where: {
        id,
        status: doc.status,
        holderId: doc.holderId,
        ...(deciding ? { validatedAt: doc.validatedAt } : {}),
      },
      data,
    });
    if (count === 0) return { status: 409, error: "O documento mudou entretanto, atualiza a página" };

    if (action === DocumentActionType.REASSIGN) {
      const [lines, resources] = await Promise.all([
        tx.invoiceLine.findMany({ where: { documentId: id } }),
        tx.contractResource.findMany({ where: { contractId, active: true } }),
      ]);
      for (const l of lines) {
        await tx.invoiceLine.update({
          where: { id: l.id },
          data: { contractResourceId: matchResource(resources, l.resource)?.id ?? null },
        });
      }
    }

    await tx.auditLog.create({
      data: { documentId: id, actorId: me.id, action: log.action, targetId: log.targetId ?? null, meta: text },
    });
    return null;
  });
  if (error) return NextResponse.json({ error: error.error }, { status: error.status });

  return NextResponse.json({ ok: true });
}
