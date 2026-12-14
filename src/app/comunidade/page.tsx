import Link from "next/link";
import { getMemberCommunityContext } from "@/lib/member-community";
import { MEMBER_WELCOME_TOUR,type MemberTourProgress } from "@/lib/member-tours";
import { createClient } from "@/lib/supabase/server";
import { CommunityShell } from "@/components/community-shell";
import { CommunityHomeView } from "@/components/community-home-view";
import { MemberProductTour } from "@/components/member-product-tour";
import { LogoutButtons } from "@/components/logout-buttons";
import {getMemberAnnouncements,getMemberUnreadCount} from "@/lib/community-announcements";
import {dailyScriptureEnabled,getCachedDailyVerse,saoPauloDate} from "@/lib/scripture";
import {SupabaseScriptureProvider} from "@/lib/scripture-provider";
export const dynamic="force-dynamic";

function AccessState({state,invalid}:{state:string|null;invalid:boolean}){
 const title=invalid?"Igreja indisponível":state==="rejected"?"Solicitação não aprovada":state==="revoked"?"Acesso revogado":state==="unavailable"?"Igreja indisponível":state==="pending"?"Aguardando aprovação":"Acesso à comunidade";
 const detail=invalid?"Esta igreja não está entre os seus vínculos ativos. Escolha uma comunidade autorizada.":state==="rejected"?"Fale com a equipe da igreja para entender os próximos passos.":state==="revoked"?"Seu vínculo foi encerrado. Fale com a equipe da igreja se precisar de ajuda.":state==="unavailable"?"Esta igreja não está disponível no momento.":state==="pending"?"Sua conta está pronta. Um gestor da igreja precisa confirmar o vínculo antes de liberar o conteúdo.":"Use o link ou QR Code fornecido pela igreja para solicitar acesso.";
 return <main className="community-app"><section className="community-state" role="status"><p className="community-kicker">Salmo23 · comunidade</p><h1>{title}</h1><p>{detail}</p><div className="community-profile-actions"><Link className="community-button community-button-secondary" href="/comunidade">Ver meus acessos</Link><LogoutButtons className="community-button community-button-secondary"/></div></section></main>;
}

export default async function Community({searchParams}:{searchParams:Promise<{org?:string}>}){
 const {org}=await searchParams;
 const context=await getMemberCommunityContext(org);
 if(context.error)return <main className="community-app"><section className="community-state" role="alert"><h1>Acesso indisponível</h1><p>Não foi possível conferir seu vínculo agora. Atualize a página ou tente novamente mais tarde.</p></section></main>;
 if(!context.current)return <AccessState state={context.accessState} invalid={context.invalidSelection}/>;
 const supabase=await createClient();
 const current=context.current;
 const scriptureEnabled=dailyScriptureEnabled();
 const scripturePromise=scriptureEnabled
  ?(async()=>{try{const {data,error}=await supabase.from("scripture_translations").select("code").eq("code",process.env.SCRIPTURE_TRANSLATION_CODE!).eq("license_record_id",process.env.SCRIPTURE_LICENSE_RECORD_ID!).maybeSingle();if(error){console.error("Daily scripture translation lookup failed",error.code);return {verse:null,unavailable:true};}if(!data){console.warn("Daily scripture translation is not visible under the current license record");return {verse:null,unavailable:true};}const verse=await getCachedDailyVerse(new SupabaseScriptureProvider(supabase,process.env.SCRIPTURE_TRANSLATION_CODE!),saoPauloDate());return {verse,unavailable:!verse};}catch(error){const failure=typeof error==="object"&&error!==null?error as {code?:unknown;message?:unknown}:{};console.error("Daily scripture provider failed",{code:failure.code,message:failure.message});return {verse:null,unavailable:true};}})()
  :Promise.resolve({verse:null,unavailable:false});
 const [tour,recent,unread,scripture]=await Promise.all([supabase.from("member_tour_progress").select("status,step").eq("tour_id",MEMBER_WELCOME_TOUR.id).eq("version",MEMBER_WELCOME_TOUR.version).maybeSingle(),getMemberAnnouncements(current.organization_id,3),getMemberUnreadCount(current.organization_id),scripturePromise]);
 const {data:progress,error:tourError}=tour;
 return <CommunityShell church={current} churches={context.churches} section="home" unreadCount={unread}><CommunityHomeView church={current} hasPastoralAccess={context.hasPastoralAccess} recent={recent.data} recentError={recent.error} dailyVerse={scripture.verse} dailyVerseUnavailable={scripture.unavailable} scriptureEnabled={scriptureEnabled}/>
  {tourError&&<p role="status">O tutorial está temporariamente indisponível. A comunidade continua acessível.</p>}
  {!tourError&&<MemberProductTour progress={progress as MemberTourProgress}/>}</CommunityShell>;
}
