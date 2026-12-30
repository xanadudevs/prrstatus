import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageContracts } from "@/lib/permissions";
import { nameSchema, optional } from "@/lib/userSchema";

const schema = z.object({
  name: nameSchema,
  reference: optional(z.string().trim()),
  managerId: z.string().min(1, "Escolhe o gestor do contrato"),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const contracts = await prisma.contract.findMany({
    // Sem valores nem rates: qualquer utilizador pode pedir esta lista.
    select: {
      id: true,
      name: true,
      reference: true,
      active: true,
      manager: { select: { id: true, name: true, email: true } },
    },
    orderBy: { name: "asc" },
  });
  return NextResponse.json(contracts);
}

// ADMIN cria um contrato, com o gestor que vai validar as faturas dele.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!canManageContracts(session.user.role)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }
  const data = parsed.data;

  const manager = await prisma.user.findUnique({ where: { id: data.managerId } });
  if (!manager) return NextResponse.json({ error: "Gestor inválido" }, { status: 400 });

  const contract = await prisma.contract.create({
    data: { name: data.name, reference: data.reference ?? null, managerId: manager.id },
    select: { id: true },
  });

  return NextResponse.json(contract, { status: 201 });
}
