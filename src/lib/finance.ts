export const MAX_FINANCE_CENTS = BigInt("999999999999");

/** Parses a Brazilian decimal amount without passing through floating point. */
export function parseBrlCents(input: string): bigint {
  const value = input.trim();
  const match = /^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("Informe um valor em reais com até duas casas decimais.");
  const integer = value.split(",")[0].replaceAll(".", "");
  const cents = BigInt(integer) * BigInt("100") + BigInt((match[1] ?? "").padEnd(2, "0") || "0");
  if (cents < BigInt("1") || cents > MAX_FINANCE_CENTS) throw new Error("O valor deve ser maior que zero e estar dentro do limite permitido.");
  return cents;
}

export function formatBrlCents(cents: bigint | string): string {
  const value = typeof cents === "bigint" ? cents : BigInt(cents);
  const absolute = value < BigInt("0") ? -value : value;
  const reais = new Intl.NumberFormat("pt-BR").format(absolute / BigInt("100"));
  return `${value < BigInt("0") ? "−" : ""}R$ ${reais},${String(absolute % BigInt("100")).padStart(2, "0")}`;
}

export type FinanceExportRow = {
  occurred_on: string;
  kind: "receita" | "despesa";
  category_name: string;
  amount_cents: string;
  description: string;
  contributor_name?: string | null;
};

export function csvCell(value: string): string {
  // Leading whitespace can hide a formula prefix in spreadsheet applications.
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildFinanceCsv(rows: FinanceExportRow[], nominal: boolean): string {
  const header = ["Data", "Tipo", "Categoria", "Valor (BRL)", "Descrição", ...(nominal ? ["Contribuinte"] : [])];
  const lines = rows.map(row => [
    row.occurred_on,
    row.kind,
    row.category_name,
    formatBrlCents(row.amount_cents),
    row.description,
    ...(nominal ? [row.contributor_name ?? ""] : []),
  ].map(csvCell).join(";"));
  return `\uFEFF${[header.map(csvCell).join(";"), ...lines].join("\r\n")}\r\n`;
}
