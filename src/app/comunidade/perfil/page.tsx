import Link from "next/link";
import {getMemberCommunityContext} from "@/lib/member-community";
import {getMemberUnreadCount} from "@/lib/community-announcements";
import {CommunityShell} from "@/components/community-shell";
import {MemberProfileView} from "@/components/member-profile-view";
export const dynamic="force-dynamic";

export default async function MemberProfile({searchParams}:{searchParams:Promise<{org?:string;tour?:string}>}){
 const {org,tour}=await searchParams,context=await getMemberCommunityContext(org);
 if(context.error)return <main className="community-app"><section className="community-state" role="alert"><h1>Perfil indisponível</h1><p>Não foi possível conferir seu acesso agora. Tente novamente mais tarde.</p></section></main>;
 if(!context.current)return <main className="community-app"><section className="community-state"><h1>Acesso à comunidade indisponível</h1><p>Seu vínculo pode estar pendente, revogado ou a igreja selecionada não está autorizada.</p><Link className="community-button community-button-secondary" href="/comunidade">Ver meus acessos</Link></section></main>;
 const current=context.current,unread=await getMemberUnreadCount(current.organization_id);
 return <CommunityShell church={current} churches={context.churches} section="profile" unreadCount={unread}><MemberProfileView church={current} churches={context.churches} email={context.email} tourError={tour==="error"}/></CommunityShell>;
}
