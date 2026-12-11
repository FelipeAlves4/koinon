import {Brand} from "@/components/brand";

export type MemberSkeletonVariant="home"|"announcements"|"detail"|"notifications"|"profile";
function Block({className=""}:{className?:string}){return <span className={`member-skeleton-block ${className}`} aria-hidden="true"/>;}

export function MemberSkeleton({variant}:{variant:MemberSkeletonVariant}){
 return <div className="community-app member-skeleton" role="status" aria-label="Carregando a comunidade" aria-busy="true">
  <header className="community-app-header"><div className="community-header-inner"><span className="community-wordmark"><Brand/></span><div className="community-header-actions"><Block className="member-skeleton-church"/></div><Block className="member-skeleton-bell"/></div></header>
  <main className="community-main"><div className={`member-skeleton-layout member-skeleton-${variant}`}>
   {variant==="home"?<><Block className="member-skeleton-hero"/><div className="member-skeleton-shortcuts"><Block/><Block/><Block/></div><Block className="member-skeleton-card"/><Block className="member-skeleton-card member-skeleton-side"/></>
   :variant==="detail"?<><Block className="member-skeleton-back"/><Block className="member-skeleton-title"/><Block className="member-skeleton-line"/><Block className="member-skeleton-line"/><Block className="member-skeleton-line member-skeleton-line-short"/></>
   :variant==="profile"?<><Block className="member-skeleton-title"/><Block className="member-skeleton-profile-head"/><Block className="member-skeleton-card"/><Block className="member-skeleton-card"/></>
   :<><Block className="member-skeleton-title"/><Block className="member-skeleton-line member-skeleton-line-short"/><Block className="member-skeleton-card"/><Block className="member-skeleton-card"/><Block className="member-skeleton-card"/></>}
  </div></main><div className="member-skeleton-bottom" aria-hidden="true"><Block/><Block/><Block/></div>
  <span className="sr-only">Carregando conteúdo. Aguarde.</span>
 </div>;
}
