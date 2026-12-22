import Link from "next/link";
import type { FinanceRole } from "@/lib/finance-server";
import "./finance.css";

export function FinanceNav({ org, current, role }: { org: string; current: string; role: FinanceRole | null }) {
  const pages = [
    ["", "Resumo"], ["/lancamentos", "Lançamentos"], ["/categorias", "Categorias"],
    ...(role === "administrador_financeiro" ? [["/configuracoes", "Contribuições e Pix"], ["/acessos", "Acessos"]] : []),
  ];
  return <nav className="finance-tabs" aria-label="Seções financeiras" tabIndex={0}>{pages.map(([path, label]) =>
    <Link key={path} href={`/area/financeiro${path}?org=${encodeURIComponent(org)}`}
      aria-current={current === path ? "page" : undefined}>{label}</Link>)}</nav>;
}

export function FinanceNotice({ status }: { status?: string }) {
  if (!status) return null;
  return <p className={status === "saved" ? "finance-notice" : "finance-error"} role="status">
    {status === "saved" ? "Alteração salva e registrada." : status === "invalid" ? "Confira os dados informados." : "Não foi possível concluir. Confira seu acesso e tente novamente."}
  </p>;
}

export function FinanceIntro({ title, description }: { title: string; description: string }) {
  return <header className="finance-intro"><h2>{title}</h2><p>{description}</p></header>;
}
