import { prisma } from "@/lib/prisma";

// Teto mensal de tokens da leitura automática, para a aplicação não gastar
// mais do que o previsto. É um travão da aplicação: quem garante que não há
// custos extra é a conta Anthropic (ver README).
const DEFAULT_MONTHLY_TOKENS = 500_000;

export function monthlyTokenLimit() {
  const raw = process.env.INVOICE_READ_MONTHLY_TOKENS?.trim();
  if (!raw) return DEFAULT_MONTHLY_TOKENS;
  const n = Number(raw);
  // Um valor mal escrito desliga a leitura, em vez de a deixar sem limite.
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

const currentMonth = () => new Date().toISOString().slice(0, 7);

async function usedIn(db: Pick<typeof prisma, "aiUsage">, month: string) {
  const { _sum } = await db.aiUsage.aggregate({ where: { month }, _sum: { tokens: true } });
  return _sum.tokens ?? 0;
}

export async function monthlyUsage() {
  return { used: await usedIn(prisma, currentMonth()), limit: monthlyTokenLimit() };
}

// Reserva o máximo que a leitura pode gastar, antes de a fazer. Devolve null
// se passar o teto. O lock impede que duas leituras usem a mesma margem.
export async function reserveTokens(documentId: string, tokens: number) {
  const month = currentMonth();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ai-usage'))`;
    if ((await usedIn(tx, month)) + tokens > monthlyTokenLimit()) return null;
    const { id } = await tx.aiUsage.create({ data: { month, documentId, tokens }, select: { id: true } });
    return id;
  });
}

// Troca a reserva pelo que foi mesmo gasto.
export async function settleTokens(id: string, tokens: number) {
  await prisma.aiUsage.update({ where: { id }, data: { tokens } });
}
