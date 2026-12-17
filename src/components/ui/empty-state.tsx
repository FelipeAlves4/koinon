import Link from "next/link";
import { Illustration, type IllustrationName } from "./illustrations";

type Props = {
  title: string;
  body: string;
  illustration?: IllustrationName;
  action?: { href: string; label: string };
  /** Nível do título conforme a hierarquia da tela. */
  level?: 2 | 3 | 4;
  /** Para ações que não são links (abrir um formulário, trocar de aba). */
  children?: React.ReactNode;
};

/** Tela ou seção ainda sem conteúdo: convida ao próximo passo em vez de parecer erro. */
export function EmptyState({ title, body, illustration = "tracos", action, level = 3, children }: Props) {
  const Heading = `h${level}` as const;
  return <div className="ds-empty">
    <Illustration name={illustration}/>
    <Heading>{title}</Heading>
    <p>{body}</p>
    {action && <Link className="button button-secondary button-md" href={action.href}>{action.label}</Link>}
    {children}
  </div>;
}
