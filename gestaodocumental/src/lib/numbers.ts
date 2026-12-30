// Lê um número escrito à portuguesa: "1.234,56", "1 234,56", "38,5" ou "38.5".
// Devolve null se estiver vazio e NaN se não for um número.
export function parseNumber(text: string): number | null {
  const v = text.replace(/[\s\u00a0\u202f€]/g, "");
  if (v === "") return null;
  if (v.includes(",")) return /^\d+(\.\d{3})*,\d*$/.test(v) ? Number(v.replace(/\./g, "").replace(",", ".")) : NaN;
  if (/^\d{1,3}(\.\d{3})+$/.test(v)) return Number(v.replace(/\./g, ""));
  return /^\d*\.?\d+$/.test(v) || /^\d+\.$/.test(v) ? Number(v) : NaN;
}

export function numberText(n: number | null) {
  return n === null ? "" : String(n).replace(".", ",");
}
