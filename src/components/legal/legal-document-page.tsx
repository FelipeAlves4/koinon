import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingBrand } from "@/components/landing/landing-brand";
import { contentHash } from "@/legal/hash";
import { LEGAL_DOCUMENTS, findVersion, isInForce } from "@/legal/registry";
import type { Block, LegalSlug } from "@/legal/types";
import { LegalLinks } from "./legal-links";

function formatDate(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "p": return <p>{block.text}</p>;
    case "ul": return <ul>{block.items.map(item => <li key={item}>{item}</li>)}</ul>;
    case "table": return <div className="legal-table-wrap" tabIndex={0} role="region" aria-label="Tabela"><table className="legal-table"><thead><tr>{block.head.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead><tbody>{block.rows.map(row => <tr key={row[0]}>{row.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody></table></div>;
    case "pending": return <p className="legal-pending"><strong>Pendente de aprovação.</strong> {block.text}</p>;
  }
}

/** Página pública de um documento legal: sem login, com sumário, versão, vigência e histórico. */
export function LegalDocumentPage({ slug, requestedVersion, children }: { slug: LegalSlug; requestedVersion?: string; children?: React.ReactNode }) {
  const document = LEGAL_DOCUMENTS[slug];
  const version = findVersion(slug, requestedVersion);
  if (!version) notFound();
  const inForce = isInForce(version);
  const latest = document.versions[0];
  return <div className="legal-page">
    <div className="legal-wrap">
      <header className="legal-top"><Link href="/" aria-label="Salmo23, página inicial"><LandingBrand/></Link><LegalLinks/></header>
      <div className="legal-hero">
        <h1>{document.title}</h1>
        <dl className="legal-meta">
          <div><dt>Versão: </dt><dd>{version.version}</dd></div>
          <div><dt>Vigência: </dt><dd>{version.effectiveDate ? `desde ${formatDate(version.effectiveDate)}` : "ainda não definida"}</dd></div>
        </dl>
        {!inForce && <p className="legal-draft" role="note"><strong>Minuta em revisão.</strong> Este texto ainda não foi aprovado juridicamente e não está em vigor. Os pontos que dependem da empresa ou do jurídico aparecem marcados como pendentes.</p>}
        {version !== latest && <p className="legal-draft" role="note">Você está vendo uma versão anterior. <Link className="text-link" href={document.route}>Ver a versão atual</Link>.</p>}
      </div>
      <div className="legal-grid">
        <nav className="legal-toc" aria-label="Sumário"><h2>Neste documento</h2><ol>{version.sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol></nav>
        <article className="legal-body">
          {version.sections.map(section => <section key={section.id} id={section.id}><h2>{section.title}</h2>{section.blocks.map((block, index) => <BlockView key={index} block={block}/>)}</section>)}
          {children}
          <div className="legal-history">
            <h2 style={{ fontSize: 18 }}>Histórico de versões</h2>
            <ul>{document.versions.map(item => <li key={item.version}>{item.version === version.version ? <strong>{item.version}</strong> : <Link className="text-link" href={`${document.route}?versao=${item.version}`}>{item.version}</Link>} · {item.effectiveDate ? `em vigor desde ${formatDate(item.effectiveDate)}` : "minuta, sem vigência"}</li>)}</ul>
            <p className="legal-hash">Identificador do conteúdo (SHA-256): {contentHash(version)}</p>
          </div>
        </article>
      </div>
    </div>
    <footer className="legal-footer"><div className="legal-wrap"><LegalLinks/></div></footer>
  </div>;
}
