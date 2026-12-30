import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canManageLicenses, canManageUsers } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { DocumentStatus, LicenseStatus } from "@/lib/enums";
import { isDirector } from "@/lib/documents";
import { ROLE_LABELS } from "@/lib/labels";
import SignOutButton from "@/components/SignOutButton";

export default async function Navbar() {
  const session = await getServerSession(authOptions);
  if (!session) return null;

  // Sem emails, é este contador que avisa o coordenador de pedidos para
  // aprovar e o Apoio Administrativo de pedidos para dar acesso.
  const inboxDocuments = await prisma.document.count({
    where: {
      holderId: session.user.id,
      status: { notIn: [DocumentStatus.CLOSED, DocumentStatus.SENT, DocumentStatus.REJECTED] },
    },
  });
  const pendingLicenses = await prisma.licenseRequest.count({
    where: {
      OR: [
        { status: LicenseStatus.PENDING, coordinatorId: session.user.id },
        ...(canManageLicenses(session.user.role) ? [{ status: LicenseStatus.APPROVED }] : []),
      ],
    },
  });

  // Contratos: ADMIN e dirigentes veem todos; os gestores, os seus.
  const me = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, level: true, _count: { select: { contractsManaged: true } } },
  });
  const seesContracts = me !== null && (isDirector(me) || me._count.contractsManaged > 0);

  // Sistemas que não estão OK (em baixo ou degradados): o que interessa
  // ver à primeira vista numa crise.
  const problemSystems = await prisma.statusSystem.count({
    where: { components: { some: { status: { in: ["DOWN", "DEGRADED"] } } } },
  });

  return (
    <header className="sticky top-0 z-10 bg-white shadow-card">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/dashboard" className="flex items-center gap-2 text-lg font-medium text-gray-800">
            <span className="inline-block h-6 w-6 rounded-full bg-gradient-to-br from-google-blue via-google-green to-google-yellow" />
            Gestão e Suporte DANAD
          </Link>
          <nav className="flex flex-wrap gap-x-1 gap-y-1 text-sm font-medium text-gray-600">
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 hover:bg-brand-50 hover:text-brand-700"
            >
              Documentos
              {inboxDocuments > 0 && (
                <span
                  className="rounded-full bg-google-red px-1.5 text-xs font-medium text-white"
                  title="Documentos na tua caixa"
                >
                  {inboxDocuments}
                </span>
              )}
            </Link>
            <Link href="/documents/new" className="rounded-full px-3 py-1.5 hover:bg-brand-50 hover:text-brand-700">
              Novo documento
            </Link>
            <Link
              href="/licencas"
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 hover:bg-brand-50 hover:text-brand-700"
            >
              Licenças
              {pendingLicenses > 0 && (
                <span
                  className="rounded-full bg-google-red px-1.5 text-xs font-medium text-white"
                  title="Pedidos à espera de ti"
                >
                  {pendingLicenses}
                </span>
              )}
            </Link>
            <Link
              href="/estado"
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 hover:bg-brand-50 hover:text-brand-700"
            >
              Estado dos sistemas
              {problemSystems > 0 && (
                <span
                  className="rounded-full bg-google-red px-1.5 text-xs font-medium text-white"
                  title="Sistemas com problemas"
                >
                  {problemSystems}
                </span>
              )}
            </Link>
            {seesContracts && (
              <Link href="/contratos" className="rounded-full px-3 py-1.5 hover:bg-brand-50 hover:text-brand-700">
                Contratos
              </Link>
            )}
            {canManageUsers(session.user.role) && (
              <Link href="/admin/users" className="rounded-full px-3 py-1.5 hover:bg-brand-50 hover:text-brand-700">
                Utilizadores
              </Link>
            )}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/conta"
            className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm text-gray-600 hover:bg-gray-100"
            title="A minha conta"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
              {(session.user.name ?? session.user.email ?? "?").slice(0, 1).toUpperCase()}
            </span>
            {session.user.name ?? session.user.email}
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
              {ROLE_LABELS[session.user.role] ?? session.user.role}
            </span>
          </Link>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
