import { z } from "zod";

// Dia "AAAA-MM-DD" que exista mesmo (2026-02-31 não passa), ou vazio.
export const dayField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Data inválida")
  .nullable();

export const money = z.number().finite().min(0, "Os valores não podem ser negativos").max(1e10, "Valor demasiado alto");
