import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canEditContract, day } from "@/lib/contracts";
import ContractSetupForm from "@/components/ContractSetupForm";

export default async function EditContractPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const { id } = await params;
  const [contract, me] = await Promise.all([
    prisma.contract.findUnique({
      where: { id },
      include: {
        resources: { include: { _count: { select: { invoiceLines: true } } }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
      },
    }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, level: true } }),
  ]);
  if (!me) redirect("/login");
  if (!contract || !canEditContract(me, contract)) notFound();

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/contratos/${id}`} className="text-sm text-gray-600 hover:text-brand-600">
        ← {contract.name}
      </Link>
      <div>
        <h1 className="mb-1 text-xl font-semibold">Dados do contrato</h1>
        <p className="text-sm text-gray-600">
          É com estes dados que cada fatura é comparada. Copia-os do contrato assinado, com valores sem IVA.
        </p>
      </div>
      <ContractSetupForm
        contractId={id}
        maxMonths={contract.maxMonths}
        initial={{
          supplierNif: contract.supplierNif,
          value: contract.value,
          priorExecuted: contract.priorExecuted,
          startDate: day(contract.startDate),
          endDate: day(contract.endDate),
          vatRate: contract.vatRate,
          resources: contract.resources.map((r) => ({
            id: r.id,
            name: r.name,
            profile: r.profile,
            rate: r.rate,
            maxHours: r.maxHours,
            active: r.active,
            used: r._count.invoiceLines > 0,
          })),
        }}
      />
    </div>
  );
}
