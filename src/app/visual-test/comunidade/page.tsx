import Link from "next/link";
import { notFound } from "next/navigation";
import "../../comunidade/community.css";

export default async function CommunityPrototype({searchParams}:{searchParams:Promise<{view?:string}>}){
 if(process.env.NODE_ENV!=="development")notFound();
 const {view}=await searchParams;
 return <main className="community"><header className="community-header"><Link href="/visual-test/comunidade" className="community-brand">Salmo23</Link><span>Prévia sintética</span></header><div className="community-content">
 <nav aria-label="Telas do protótipo" style={{display:"flex",gap:16,flexWrap:"wrap"}}><Link href="/visual-test/comunidade">Aprovado</Link><Link href="/visual-test/comunidade?view=pending">Pendente</Link><Link href="/visual-test/comunidade?view=multi">Duas igrejas</Link></nav>
 {view==="pending"?<section role="status"><p className="community-eyebrow">Acesso à comunidade</p><h1>Aguardando aprovação</h1><p>Sua conta está pronta. Um gestor da igreja precisa confirmar o vínculo antes de liberar o conteúdo.</p><p>Se ainda não solicitou acesso, abra o link ou QR Code fornecido pela igreja.</p></section>
 :<><p className="community-eyebrow">Sua comunidade</p><h1>Olá, Ana.</h1><p>Você está em <strong>Comunidade Alfa Sintética</strong>.</p>{view==="multi"&&<form method="get" className="community-switch"><label htmlFor="org">Igreja</label><select id="org" name="org"><option>Comunidade Alfa Sintética</option><option>Comunidade Beta Sintética</option></select><button type="submit">Abrir igreja</button></form>}<section className="community-next"><h2>Você chegou à comunidade</h2><p>Seu acesso foi aprovado. Avisos, agenda e eventos serão liberados nas próximas etapas.</p></section></>}
 </div></main>;
}
