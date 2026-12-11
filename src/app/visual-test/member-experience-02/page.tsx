import { notFound } from "next/navigation";
import { CommunityShell } from "@/components/community-shell";
import { CommunityHomeView } from "@/components/community-home-view";
import { MemberProductTour } from "@/components/member-product-tour";
import type { MemberChurch } from "@/lib/member-community";
import "../../comunidade/community-app.css";
import "../../comunidade/community-experience.css";

const alpha:MemberChurch={organization_id:"11111111-1111-4111-8111-111111111111",organization_name:"Comunidade Alfa Sintética",person_name:"Ana Sintética"};
const beta:MemberChurch={organization_id:"22222222-2222-4222-8222-222222222222",organization_name:"Comunidade Beta Sintética",person_name:"Ana Sintética"};

export default async function MemberExperiencePreview({searchParams}:{searchParams:Promise<{view?:string}>}){
 if(process.env.NODE_ENV!=="development")notFound();
 const {view}=await searchParams;
 if(view==="pending"||view==="error"||view==="loading")return <main className="community-app"><section className="community-state" role={view==="error"?"alert":"status"}><p className="community-kicker">Prévia sintética</p><h1>{view==="pending"?"Aguardando aprovação":view==="error"?"Acesso indisponível":"Carregando comunidade"}</h1><p>{view==="pending"?"Um gestor da igreja precisa confirmar o vínculo.":view==="error"?"Não foi possível conferir o acesso agora.":"Conferindo seu acesso e sua igreja."}</p></section></main>;
 const churches=view==="multi"?[alpha,beta]:[alpha];
 return <CommunityShell church={alpha} churches={churches} section="home"><CommunityHomeView church={alpha} hasPastoralAccess={false}/>{view==="tour"&&<MemberProductTour progress={null}/>}</CommunityShell>;
}
