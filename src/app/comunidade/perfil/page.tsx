import Link from "next/link";
import { getMemberCommunityContext } from "@/lib/member-community";
import { CommunityShell } from "@/components/community-shell";
import { LogoutButtons } from "@/components/logout-buttons";
import { restartMemberTour } from "../tour-actions";
import {getMemberUnreadCount} from "@/lib/community-announcements";
export const dynamic="force-dynamic";

export default async function MemberProfile({searchParams}:{searchParams:Promise<{org?:string;tour?:string}>}){
 const {org,tour}=await searchParams;
 const context=await getMemberCommunityContext(org);
 if(context.error)return <main className="community-app"><section className="community-state" role="alert"><h1>Perfil indisponível</h1><p>Não foi possível conferir seu acesso agora. Tente novamente mais tarde.</p></section></main>;
 if(!context.current)return <main className="community-app"><section className="community-state"><h1>Acesso à comunidade indisponível</h1><p>Seu vínculo pode estar pendente, revogado ou a igreja selecionada não está autorizada.</p><Link className="community-button community-button-secondary" href="/comunidade">Ver meus acessos</Link></section></main>;
 const current=context.current;
 const unread=await getMemberUnreadCount(current.organization_id);
 return <CommunityShell church={current} churches={context.churches} section="profile" unreadCount={unread}><div className="community-editorial"><p className="community-kicker">Sua conta</p><h1 className="community-title">Meu perfil</h1><p className="community-lead">Seus dados básicos e as comunidades autorizadas para esta conta.</p>
  <section className="community-section" aria-labelledby="profile-data"><h2 id="profile-data">Dados da conta</h2><dl className="community-profile-list"><div><dt>Nome na igreja</dt><dd>{current.person_name}</dd></div><div><dt>E-mail da conta</dt><dd>{context.email??"Não informado"}</dd></div><div><dt>Igreja ativa</dt><dd>{current.organization_name}</dd></div><div><dt>Comunidades disponíveis</dt><dd>{context.churches.length}</dd></div></dl><p style={{marginTop:20}}>Para corrigir seu cadastro de Pessoa, fale com a equipe da igreja. Alterações não são feitas diretamente por este perfil.</p></section>
  <section className="community-section" aria-labelledby="profile-churches"><h2 id="profile-churches">Minhas comunidades</h2><p>A troca de igreja carrega uma nova página com o acesso daquela comunidade.</p><ul className="community-future-list">{context.churches.map(church=><li key={church.organization_id}><strong>{church.organization_name}</strong><span>{church.organization_id===current.organization_id?"Igreja ativa":<Link className="community-inline-link" href={`/comunidade/perfil?org=${church.organization_id}`}>Abrir igreja</Link>}</span></li>)}</ul></section>
  <section className="community-section" aria-labelledby="profile-settings"><h2 id="profile-settings">Conta e ajuda</h2><p>Use a recuperação de senha para alterar sua credencial. Reabra o guia sempre que precisar se orientar.</p>{tour==="error"&&<p role="alert">Não foi possível reiniciar o tutorial. Tente novamente.</p>}<div className="community-profile-actions"><Link className="community-button community-button-secondary" href="/recuperar-senha">Recuperar senha</Link><form action={restartMemberTour}><input type="hidden" name="org" value={current.organization_id}/><button className="community-button community-button-secondary" type="submit">Reiniciar tutorial</button></form></div></section>
  <section className="community-section" aria-labelledby="profile-session"><h2 id="profile-session">Sessão</h2><p>Encerre o acesso neste dispositivo ou em todos os dispositivos conectados à conta.</p><div className="community-profile-actions"><LogoutButtons className="community-button community-button-secondary"/></div></section>
 </div></CommunityShell>;
}
