// Regras de validação das faturas com contrato. Módulo puro (sem base de
// dados): corre no servidor, antes de aprovar, e no browser, para o gestor
// ver o resultado enquanto preenche. As datas são sempre "AAAA-MM-DD" e os
// valores são sem IVA, em euros, salvo indicação em contrário.

export type RuleStatus = "ok" | "warn" | "block";

// "block": o gestor não pode aprovar. Pode corrigir, recusar, devolver ou
// enviar ao dirigente, que só aprova com justificação escrita.
// "warn": chama a atenção mas não impede.
export type RuleResult = { key: string; label: string; status: RuleStatus; detail: string };

export type RuleResource = {
  id: string;
  name: string;
  profile: string | null;
  rate: number;
  maxHours: number | null;
  active: boolean;
  usedHours: number; // horas em faturas já aprovadas (sem contar esta)
};

export type RuleOtherInvoice = {
  reference: string | null;
  number: string | null;
  sameContract: boolean;
  periodStart: string | null;
  periodEnd: string | null;
};

export type RuleContract = {
  active: boolean;
  supplierNif: string | null;
  value: number | null;
  priorExecuted: number;
  startDate: string | null;
  endDate: string | null;
  maxMonths: number;
  vatRate: number;
  resources: RuleResource[];
  approvedNet: number; // outras faturas aprovadas
  pendingNet: number; // outras faturas ainda por decidir
  otherInvoices: RuleOtherInvoice[]; // não recusadas, para apanhar repetidas
};

export type RuleLine = {
  resourceId: string | null;
  resource: string | null;
  hours: number | null;
  rate: number | null;
  amount: number | null;
};

export type RuleInvoice = {
  number: string | null;
  nif: string | null;
  date: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  receivedAt: string | null;
  net: number | null;
  vat: number | null;
  total: number | null;
  lines: RuleLine[];
};

const CENT = 0.011; // diferenças de arredondamento ao cêntimo
export const LOW_BALANCE = 0.1; // avisa com menos de 10% do valor disponível
export const MONTHS_WARNING = 3; // avisa a menos de 3 meses do limite

export function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatEuro(n: number) {
  return `${n.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions)} €`;
}

export function formatHours(n: number) {
  return `${n.toLocaleString("pt-PT", { maximumFractionDigits: 2 })} h`;
}

export function formatDay(day: string) {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

// Soma meses a um dia, sem saltar para o mês seguinte (31 jan + 1 = 28 fev).
export function addMonths(day: string, months: number) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

// Meses completos entre dois dias (0 se "to" for antes de "from").
export function monthsBetween(from: string, to: string) {
  let months = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
  while (months > 0 && addMonths(from, months) > to) months--;
  return Math.max(0, months);
}

// Primeiro dia já fora do limite de execução.
export function monthsLimit(contract: { startDate: string | null; maxMonths: number }) {
  return contract.startDate ? addMonths(contract.startDate, contract.maxMonths) : null;
}

export function normalizeText(v: string) {
  return v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function invoiceKey(v: string) {
  return normalizeText(v).replace(/ /g, "");
}

export function normalizeNif(v: string) {
  return v.replace(/\s/g, "").replace(/^PT/i, "");
}

// Recurso do contrato com o mesmo nome (ou perfil, se só houver um).
export function matchResource<T extends { id: string; name: string; profile: string | null }>(
  resources: T[],
  text: string | null
): T | undefined {
  if (!text) return undefined;
  const key = normalizeText(text);
  if (!key) return undefined;
  const byName = resources.filter((r) => normalizeText(r.name) === key);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) return undefined;
  const byProfile = resources.filter((r) => r.profile && normalizeText(r.profile) === key);
  return byProfile.length === 1 ? byProfile[0] : undefined;
}

export function lineAmount(l: { hours: number | null; rate: number | null; amount: number | null }) {
  return l.amount ?? (l.hours !== null && l.rate !== null ? round2(l.hours * l.rate) : null);
}

// Valor sem IVA: a soma das linhas, ou o indicado se nenhuma tiver valor.
export function netOf(lines: RuleLine[], net: number | null) {
  const amounts = lines.map(lineAmount).filter((a): a is number => a !== null);
  return amounts.length > 0 ? round2(amounts.reduce((a, b) => a + b, 0)) : net;
}

// Dia a que a execução diz respeito: fim do período, data da fatura ou entrada.
export function executionDay(inv: Pick<RuleInvoice, "periodEnd" | "date" | "receivedAt">) {
  return inv.periodEnd ?? inv.date ?? inv.receivedAt;
}

export function available(c: Pick<RuleContract, "value" | "priorExecuted" | "approvedNet">) {
  return c.value === null ? null : round2(c.value - c.priorExecuted - c.approvedNet);
}

export function setupMissing(c: Pick<RuleContract, "value" | "startDate" | "endDate" | "supplierNif" | "resources">) {
  return [
    ...(c.value === null ? ["valor contratado"] : []),
    ...(c.startDate === null ? ["data de início"] : []),
    ...(c.endDate === null ? ["data de fim"] : []),
    ...(c.supplierNif === null ? ["NIF do fornecedor"] : []),
    ...(c.resources.some((r) => r.active) ? [] : ["recursos e rates"]),
  ];
}

export function evaluateInvoice(contract: RuleContract, inv: RuleInvoice): RuleResult[] {
  const results: RuleResult[] = [];
  const add = (key: string, label: string, status: RuleStatus, detail: string) =>
    results.push({ key, label, status, detail });

  const net = netOf(inv.lines, inv.net);
  const timeLines = inv.lines.filter((l) => l.hours !== null || l.rate !== null);
  const byId = new Map(contract.resources.map((r) => [r.id, r]));

  // 1. Dados do contrato
  const essential = [
    ...(contract.value === null ? ["valor contratado"] : []),
    ...(contract.startDate === null ? ["data de início"] : []),
  ];
  if (!contract.active) add("contract", "Contrato ativo", "block", "O contrato está inativo.");
  else if (essential.length > 0)
    add("contract", "Dados do contrato", "block", `Falta preencher no contrato: ${essential.join(" e ")}.`);
  else add("contract", "Contrato ativo e preenchido", "ok", "Valor e data de início definidos.");

  // 2. Fornecedor (apanha faturas enviadas para o contrato errado)
  if (contract.supplierNif && inv.nif) {
    const same = normalizeNif(contract.supplierNif) === normalizeNif(inv.nif);
    add(
      "supplier",
      "Fornecedor",
      same ? "ok" : "block",
      same
        ? "O NIF da fatura é o do contrato."
        : `O NIF da fatura (${inv.nif}) não é o do contrato (${contract.supplierNif}). Se for de outro contrato, devolve.`
    );
  } else {
    add("supplier", "Fornecedor", "warn", `Falta o NIF ${inv.nif ? "no contrato" : "na fatura"} para confirmar o fornecedor.`);
  }

  // 3. Nº da fatura e repetidas
  if (!inv.number) {
    add("duplicate", "Fatura repetida", "warn", "Sem nº da fatura não dá para saber se é repetida.");
  } else {
    const key = invoiceKey(inv.number);
    const dup = contract.otherInvoices.find((o) => o.number && invoiceKey(o.number) === key);
    add(
      "duplicate",
      "Fatura repetida",
      dup ? "block" : "ok",
      dup ? `O nº ${inv.number} já está registado em ${dup.reference ?? "outro documento"}.` : "Nº ainda não registado."
    );
  }

  // 4. Período, vigência e limite de meses
  const { periodStart, periodEnd } = inv;
  if (periodStart && periodEnd && periodStart > periodEnd) {
    add("period", "Período faturado", "block", "O início do período é depois do fim.");
  } else if (!periodStart || !periodEnd) {
    add("period", "Período faturado", "warn", "Falta o período; é usada a data da fatura (ou de entrada).");
  } else {
    const overlap = contract.otherInvoices.find(
      (o) => o.sameContract && o.periodStart && o.periodEnd && o.periodStart <= periodEnd && o.periodEnd >= periodStart
    );
    add(
      "period",
      "Período faturado",
      overlap ? "warn" : "ok",
      overlap
        ? `Sobrepõe-se ao período de ${overlap.reference ?? "outra fatura"}. Confirma que não são os mesmos serviços.`
        : `${formatDay(periodStart)} a ${formatDay(periodEnd)}, sem sobreposição.`
    );
  }

  const last = executionDay(inv);
  const first = periodStart ?? last;
  if (contract.startDate && first && last) {
    const before = first < contract.startDate;
    const after = contract.endDate !== null && last > contract.endDate;
    add(
      "term",
      "Dentro da vigência",
      before || after ? "block" : contract.endDate ? "ok" : "warn",
      before
        ? `Os serviços começam antes do contrato (${formatDay(contract.startDate)}).`
        : after
          ? `Os serviços terminam depois do fim do contrato (${formatDay(contract.endDate!)}).`
          : contract.endDate
            ? `Contrato de ${formatDay(contract.startDate)} a ${formatDay(contract.endDate)}.`
            : "O contrato não tem data de fim."
    );

    const limit = monthsLimit(contract)!;
    const near = last >= addMonths(limit, -MONTHS_WARNING);
    add(
      "months",
      `Menos de ${contract.maxMonths} meses de execução`,
      last >= limit ? "block" : near ? "warn" : "ok",
      last >= limit
        ? `O limite de ${contract.maxMonths} meses terminou a ${formatDay(addDays(limit, -1))}.`
        : `${monthsBetween(contract.startDate, last)} meses completos; o limite termina a ${formatDay(addDays(limit, -1))}.`
    );
  }

  // 5. Saldo
  const free = available(contract);
  if (net === null) {
    add("balance", "Saldo do contrato", "block", "Falta o valor da fatura sem IVA.");
  } else if (free !== null) {
    const after = round2(free - net);
    const afterPending = round2(after - contract.pendingNet);
    if (after < 0)
      add("balance", "Saldo do contrato", "block", `Saldo de ${formatEuro(free)}; faltam ${formatEuro(-after)} para esta fatura.`);
    else if (afterPending < 0)
      add(
        "balance",
        "Saldo do contrato",
        "warn",
        `Chega para esta (sobram ${formatEuro(after)}), mas não para as outras faturas por decidir (${formatEuro(contract.pendingNet)}).`
      );
    else
      add(
        "balance",
        "Saldo do contrato",
        after < contract.value! * LOW_BALANCE ? "warn" : "ok",
        `Saldo de ${formatEuro(free)}; depois desta fatura sobram ${formatEuro(after)}.`
      );
  }

  // 6. Recursos, rates e horas
  if (timeLines.length === 0) {
    add("resources", "Recursos e rates", "warn", "Sem linhas com horas: não há rates para comparar com o contrato.");
  } else {
    const unknown = timeLines.filter((l) => !l.resourceId || !byId.has(l.resourceId));
    const inactive = timeLines.filter((l) => l.resourceId && byId.get(l.resourceId)?.active === false);
    const names = (ls: RuleLine[]) => [...new Set(ls.map((l) => l.resource || "linha sem nome"))].join(", ");
    if (unknown.length > 0) add("resources", "Recursos do contrato", "block", `Fora do contrato: ${names(unknown)}.`);
    else if (inactive.length > 0)
      add("resources", "Recursos do contrato", "block", `Inativos no contrato: ${names(inactive)}.`);
    else add("resources", "Recursos do contrato", "ok", "Todos os recursos estão no contrato.");

    const incomplete = timeLines.filter((l) => l.hours === null || l.rate === null);
    const known = timeLines.filter((l) => l.rate !== null && l.resourceId && byId.has(l.resourceId));
    const above = known.filter((l) => l.rate! > byId.get(l.resourceId!)!.rate + 0.001);
    const below = known.filter((l) => l.rate! < byId.get(l.resourceId!)!.rate - 0.001);
    const show = (l: RuleLine) => {
      const r = byId.get(l.resourceId!)!;
      return `${r.name}: ${formatEuro(l.rate!)}/h (acordado ${formatEuro(r.rate)})`;
    };
    if (above.length > 0) add("rates", "Rates acordados", "block", `Acima do acordado. ${above.map(show).join("; ")}.`);
    else if (known.length < timeLines.length)
      add("rates", "Rates acordados", "block", "Há linhas sem rate ou sem recurso do contrato para comparar.");
    else if (below.length > 0) add("rates", "Rates acordados", "warn", `Abaixo do acordado. ${below.map(show).join("; ")}.`);
    else add("rates", "Rates acordados", "ok", "Os rates são os acordados.");

    const wrong = timeLines.filter(
      (l) => l.hours !== null && l.rate !== null && l.amount !== null && Math.abs(round2(l.hours * l.rate) - l.amount) > CENT
    );
    add(
      "math",
      "Horas × rate = valor",
      wrong.length > 0 || incomplete.length > 0 ? "block" : "ok",
      wrong.length > 0
        ? wrong
            .map((l) => `${l.resource || "Linha"}: ${formatEuro(round2(l.hours! * l.rate!))} calculado, ${formatEuro(l.amount!)} faturado`)
            .join("; ") + "."
        : incomplete.length > 0
          ? "Há linhas só com horas ou só com rate."
          : "As contas de todas as linhas batem certo."
    );

    const hours = new Map<string, number>();
    for (const l of timeLines) if (l.resourceId) hours.set(l.resourceId, (hours.get(l.resourceId) ?? 0) + (l.hours ?? 0));
    const over = [...hours].flatMap(([id, h]) => {
      const r = byId.get(id);
      return r && r.maxHours !== null && r.usedHours + h > r.maxHours + 0.001
        ? [`${r.name}: ${formatHours(r.usedHours + h)} de ${formatHours(r.maxHours)}`]
        : [];
    });
    if (contract.resources.some((r) => r.maxHours !== null))
      add("hours", "Horas previstas", over.length > 0 ? "block" : "ok", over.length > 0 ? `Ultrapassadas. ${over.join("; ")}.` : "Dentro do previsto.");
  }
  if (inv.lines.some((l) => lineAmount(l) !== null && l.hours === null && l.rate === null)) {
    add("fixed", "Linhas sem horas", "warn", "Há valores sem horas nem rate: confirma-os com o contrato.");
  }

  // 7. Total da fatura
  if (inv.total === null || net === null) {
    add("total", "Total da fatura", "block", "Falta o total da fatura.");
  } else {
    const expected = round2(net + (inv.vat ?? 0));
    const ok = Math.abs(expected - inv.total) <= CENT;
    add(
      "total",
      "Sem IVA + IVA = total",
      ok ? "ok" : "block",
      ok
        ? `${formatEuro(net)} + ${formatEuro(inv.vat ?? 0)} de IVA = ${formatEuro(inv.total)}.`
        : `${formatEuro(net)} + ${formatEuro(inv.vat ?? 0)} de IVA dá ${formatEuro(expected)}, mas a fatura diz ${formatEuro(inv.total)}.`
    );
  }

  return results;
}

export function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const isBlocked = (results: RuleResult[]) => results.some((r) => r.status === "block");
