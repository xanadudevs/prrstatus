import type { Prisma, PrismaClient } from "@prisma/client";
import { DocumentStatus, Role } from "@/lib/enums";
import { isDirector, type Actor } from "@/lib/documents";
import type { RuleContract, RuleInvoice } from "@/lib/contractRules";

type Db = PrismaClient | Prisma.TransactionClient;

export const PENDING_INVOICE: string[] = [DocumentStatus.PENDING_VALIDATION, DocumentStatus.PENDING_OPINION];

export const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
export const fromDay = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00Z`) : null);

// Ver o dashboard e os rates: ADMIN, dirigentes e o gestor do contrato.
export function canViewContract(user: Actor, contract: { managerId: string }) {
  return isDirector(user) || contract.managerId === user.id;
}

// Preencher valores, prazos, recursos e rates: ADMIN e o gestor do contrato.
export function canEditContract(user: Actor, contract: { managerId: string }) {
  return user.role === Role.ADMIN || contract.managerId === user.id;
}

// O contrato consome o valor sem IVA. Faturas validadas antes de haver esse
// campo só têm o total, que era a soma das linhas.
export const consumed = (d: { invoiceNet: number | null; invoiceTotal: number | null }) => d.invoiceNet ?? d.invoiceTotal ?? 0;

const contractInclude = {
  resources: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.ContractInclude;

// Contrato + o que as outras faturas já consumiram, para as regras.
export async function loadRuleContract(db: Db, contractId: string, documentId: string | null): Promise<RuleContract | null> {
  const contract = await db.contract.findUnique({ where: { id: contractId }, include: contractInclude });
  if (!contract) return null;

  const others = await db.document.findMany({
    where: {
      ...(documentId ? { id: { not: documentId } } : {}),
      status: { not: DocumentStatus.REJECTED },
      OR: [
        { contractId },
        ...(contract.supplierNif ? [{ contract: { supplierNif: contract.supplierNif } }] : []),
      ],
    },
    select: {
      reference: true,
      status: true,
      contractId: true,
      externalRef: true,
      invoiceNet: true,
      invoiceTotal: true,
      periodStart: true,
      periodEnd: true,
    },
  });
  const hours = await db.invoiceLine.groupBy({
    by: ["contractResourceId"],
    where: {
      contractResourceId: { not: null },
      document: {
        contractId,
        status: DocumentStatus.APPROVED,
        ...(documentId ? { id: { not: documentId } } : {}),
      },
    },
    _sum: { hours: true },
  });
  const usedHours = new Map(hours.map((h) => [h.contractResourceId, h._sum.hours ?? 0]));
  const same = others.filter((o) => o.contractId === contractId);

  return {
    active: contract.active,
    supplierNif: contract.supplierNif,
    value: contract.value,
    priorExecuted: contract.priorExecuted,
    startDate: day(contract.startDate),
    endDate: day(contract.endDate),
    maxMonths: contract.maxMonths,
    vatRate: contract.vatRate,
    resources: contract.resources.map((r) => ({
      id: r.id,
      name: r.name,
      profile: r.profile,
      rate: r.rate,
      maxHours: r.maxHours,
      active: r.active,
      usedHours: usedHours.get(r.id) ?? 0,
    })),
    approvedNet: same.filter((o) => o.status === DocumentStatus.APPROVED).reduce((a, o) => a + consumed(o), 0),
    pendingNet: same.filter((o) => PENDING_INVOICE.includes(o.status)).reduce((a, o) => a + consumed(o), 0),
    otherInvoices: others.map((o) => ({
      reference: o.reference,
      number: o.externalRef,
      sameContract: o.contractId === contractId,
      periodStart: day(o.periodStart),
      periodEnd: day(o.periodEnd),
    })),
  };
}

type InvoiceRow = Prisma.DocumentGetPayload<{ include: { invoiceLines: true } }>;

export function toRuleInvoice(doc: InvoiceRow): RuleInvoice {
  return {
    number: doc.externalRef,
    nif: doc.invoiceNif,
    date: day(doc.invoiceDate),
    periodStart: day(doc.periodStart),
    periodEnd: day(doc.periodEnd),
    receivedAt: day(doc.receivedAt),
    net: doc.invoiceNet,
    vat: doc.invoiceVat,
    total: doc.invoiceTotal,
    lines: doc.invoiceLines.map((l) => ({
      resourceId: l.contractResourceId,
      resource: l.resource,
      hours: l.hours,
      rate: l.rate,
      amount: l.amount,
    })),
  };
}
