// Corre `prisma db push` no build, repetindo quando a base de dados está
// temporariamente sem ligações livres (ex: pooler do Supabase em "session
// mode" com o pool cheio - EMAXCONNSESSION). Outros erros falham logo.
import { spawnSync } from "node:child_process";
import nextEnv from "@next/env";
import { PrismaClient } from "@prisma/client";

// Lê o .env antes de calcular os endereços (na Vercel já vêm no ambiente).
nextEnv.loadEnvConfig(process.cwd());
const { DB_SCHEMA, withDbSchema } = await import("../src/lib/dbSchema.mjs");

if (!process.env.DATABASE_URL || !process.env.DIRECT_URL) {
  console.error("[db-push] Faltam as variáveis DATABASE_URL e/ou DIRECT_URL.");
  process.exit(1);
}

const RETRYABLE = /EMAXCONNSESSION|max clients reached|too many clients|remaining connection slots/i;
const DELAYS_S = [5, 10, 20, 30, 45];

// Tabelas do painel PRR, que pode partilhar esta base de dados. O `db push`
// apaga tabelas que não conhece: nunca o correr no schema onde elas estão.
const PRR_TABLES = ["projects", "project_snapshots", "metas"];

const env = {
  ...process.env,
  DATABASE_URL: withDbSchema(process.env.DATABASE_URL),
  DIRECT_URL: withDbSchema(process.env.DIRECT_URL),
};

async function findPrrTables() {
  const db = new PrismaClient({ datasourceUrl: env.DIRECT_URL, log: [] });
  try {
    const rows = await db.$queryRaw`
      SELECT table_name::text AS name FROM information_schema.tables
      WHERE table_schema = ${DB_SCHEMA} AND table_name = ANY(${PRR_TABLES})`;
    return rows.map((r) => r.name);
  } finally {
    await db.$disconnect();
  }
}

const command = process.env.DB_PUSH_COMMAND ?? "npx prisma db push --skip-generate";

for (let attempt = 0; ; attempt++) {
  let result;
  try {
    const found = await findPrrTables();
    if (found.length) {
      console.error(`[db-push] Parado: o schema "${DB_SCHEMA}" tem tabelas do painel PRR (${found.join(", ")}). Usa outro DB_SCHEMA.`);
      process.exit(1);
    }
    result = spawnSync(command, { shell: true, encoding: "utf8", env });
  } catch (err) {
    result = { status: 1, stderr: `[db-push] ${err instanceof Error ? err.message : err}\n` };
  }
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.status === 0) process.exit(0);

  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (!RETRYABLE.test(output) || attempt >= DELAYS_S.length) process.exit(result.status ?? 1);

  const delay = DELAYS_S[attempt];
  console.log(`\n[db-push] Base de dados sem ligações livres - nova tentativa em ${delay}s (${attempt + 2}/${DELAYS_S.length + 1})\n`);
  await new Promise((resolve) => setTimeout(resolve, delay * 1000));
}
