import Link from "next/link";
import {Bookmark,ChevronLeft,ChevronRight,Search} from "lucide-react";
import {notFound} from "next/navigation";
import {CommunityShell} from "@/components/community-shell";
import type {MemberChurch} from "@/lib/member-community";
import "../../comunidade/community-app.css";
import "../../comunidade/community-experience.css";

const base="/visual-test/member-experience-04";
const church:MemberChurch={organization_id:"11111111-1111-4111-8111-111111111111",organization_name:"Comunidade Alfa Sintética",person_name:"Pessoa Sintética"};
const fixture="Este texto é sintético e existe somente para testar a leitura, o espaçamento e a navegação. Não é um versículo bíblico.";

export default function ScriptureReaderPreview(){
 if(process.env.NODE_ENV!=="development")notFound();
 return <CommunityShell church={church} churches={[church]} section="bible" previewBase={base}><div className="community-editorial scripture-library">
  <p className="member-preview-note">Prévia local com fixture sintética. Não contém NVI ou outro texto bíblico licenciado.</p>
  <header className="community-page-head"><p className="community-kicker">Salmo23 · leitura bíblica</p><h1 className="community-title">Bíblia digital</h1><p className="community-lead">Leia no seu ritmo, encontre uma passagem ou guarde versículos para revisitar.</p><p className="scripture-translation-line">Tradução: <strong>Fixture sintética</strong></p></header>
  <section className="scripture-tool-panel"><form className="scripture-select-form"><label>Livro<select defaultValue="Salmos"><optgroup label="Antigo Testamento"><option>Salmos</option><option>Gênesis</option></optgroup><optgroup label="Novo Testamento"><option>João</option></optgroup></select></label><label>Capítulo<select defaultValue="23"><option>22</option><option>23</option><option>24</option></select></label><button className="community-button" type="button">Abrir capítulo</button></form><form className="scripture-search-form"><label htmlFor="scripture-reference-preview"><Search size={17} aria-hidden="true"/>Buscar referência</label><div><input id="scripture-reference-preview" placeholder="Ex.: João 3:16"/><button className="community-button" type="button">Buscar</button></div><p>Exibição sintética de busca, sem consulta externa.</p></form></section>
  <nav className="scripture-library-links"><Link href={`${base}?view=chapter`}>Ler capítulo</Link><Link href={`${base}?view=favorites`}>Meus favoritos (2)</Link></nav>
  <section className="scripture-reading"><div className="scripture-chapter-heading"><div><p className="community-kicker">Antigo Testamento · conteúdo sintético</p><h2>Salmos 23</h2></div><span>Fixture sintética</span></div><div className="scripture-chapter-nav"><Link href="#anterior"><ChevronLeft size={17}/> Capítulo anterior</Link><Link href="#seguinte">Próximo capítulo <ChevronRight size={17}/></Link></div><ol className="scripture-verse-list">{[1,2,3].map(number=><li id={`versiculo-${number}`} key={number}><span className="scripture-verse-number">{number}</span><p>{fixture}</p><button className="scripture-favorite-preview" type="button" aria-label={`Salvar texto sintético ${number}`}><Bookmark size={16}/><span>Favoritar</span></button></li>)}</ol></section>
 </div></CommunityShell>;
}
