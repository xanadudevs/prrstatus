import { loadEnvConfig } from "@next/env";
import { upsertOrgChart } from "../src/lib/orgChart";

loadEnvConfig(process.cwd());

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  console.log("A criar/atualizar a estrutura organizacional...");
  const result = await upsertOrgChart(prisma);
  console.log("Estrutura organizacional pronta:", result);

  console.log(
    "Os utilizadores são criados automaticamente no primeiro login (OAuth). " +
      "O primeiro a entrar torna-se ADMIN automaticamente. Atribui unidade/nível em /admin/users."
  );
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
