const messages: Record<string, string> = {
  saved: "Alteração salva e registrada.",
  recovery_requested: "Pedido de recuperação enviado.",
  recovery_approved: "Aprovação registrada.",
  invalid: "Confira os dados informados.",
};
const successes = ["saved", "recovery_requested", "recovery_approved"];

export function FinanceNotice({ status }: { status?: string }) {
  if (!status) return null;
  return <p className={successes.includes(status) ? "finance-notice" : "finance-error"} role="status">
    {messages[status] ?? "Não foi possível concluir. Confira seu acesso e tente novamente."}
  </p>;
}

export function FinanceIntro({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return <header className="finance-intro"><div><h2>{title}</h2><p>{description}</p></div>{children}</header>;
}

const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
export function monthLabel(month: string) {
  const label = monthName.format(new Date(`${month}-01T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
export function shiftMonth(month: string, delta: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}
export function dayLabel(date: string) { return date.split("-").reverse().join("/"); }
