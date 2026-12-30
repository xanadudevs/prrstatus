// A app vive num schema próprio do PostgreSQL ("danad"), para poder partilhar
// o projeto Supabase do painel PRR sem tocar nas tabelas dele (que estão no
// "public", exposto na API pública do Supabase). Usado pela app e pelo build.
export const DB_SCHEMA = process.env.DB_SCHEMA?.trim() || "danad";

if (!/^[a-z_][a-z0-9_]*$/.test(DB_SCHEMA)) {
  throw new Error("DB_SCHEMA inválido: usa só letras minúsculas, números e _.");
}

/**
 * Põe o schema da app no endereço da base de dados.
 * @param {string | undefined} url
 * @returns {string | undefined}
 */
export function withDbSchema(url) {
  if (!url) return url;
  const [base, query = ""] = url.split("?");
  const params = query.split("&").filter((p) => p && !p.startsWith("schema="));
  return `${base}?${[...params, `schema=${DB_SCHEMA}`].join("&")}`;
}
