import "server-only";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { enforceLegalAcceptance, loadPendingLegal } from "@/lib/legal/acceptance";
import { createClient } from "@/lib/supabase/server";

export type MemberChurch={organization_id:string;organization_name:string;person_name:string};
export type MemberCommunityContext={
  email:string|null;
  churches:MemberChurch[];
  current:MemberChurch|null;
  accessState:string|null;
  error:boolean;
  invalidSelection:boolean;
  hasPastoralAccess:boolean;
};

export async function getMemberCommunityContext(requested?:string):Promise<MemberCommunityContext>{
 const supabase=await createClient();
 // Sessão, aceite legal e vínculos usam o token da requisição (RLS/auth.uid()), não o usuário já resolvido:
 // correm juntos. A decisão segue a ordem de antes: sem sessão -> login; aceite pendente -> /aceite; só então os dados.
 const [user,legal,churchesResult]=await Promise.all([getSessionUser(),loadPendingLegal(),supabase.rpc("my_member_churches")]);
 if(!user)redirect("/login?next=/comunidade");
 enforceLegalAcceptance(legal);
 const {data,error}=churchesResult;
 const churches=(!error&&Array.isArray(data)?data:[]) as MemberChurch[];
 const invalidSelection=Boolean(requested&&!churches.some(c=>c.organization_id===requested));
 const current=invalidSelection?null:requested?churches.find(c=>c.organization_id===requested)??null:churches[0]??null;
 const [{data:states,error:stateError},{data:pastoral}]=await Promise.all([
  current?Promise.resolve({data:null,error:null}):supabase.rpc("my_member_access_state"),
  supabase.from("organization_memberships").select("organization_id").eq("user_id",user.id).eq("active",true).limit(1),
 ]);
 return {email:user.email,churches,current,accessState:states?.[0]?.access_state??null,
  error:Boolean(error||stateError),invalidSelection,hasPastoralAccess:Boolean(pastoral?.length)};
}
