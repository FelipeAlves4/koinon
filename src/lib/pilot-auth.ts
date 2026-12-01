import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE="koinon-pilot-access";
function config(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||!key.startsWith("sb_publishable_"))return null;
 try{const u=new URL(url);if(u.protocol!=="https:"||u.hostname!=="hnqxjoqqvngfsacebvgp.supabase.co"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return null;return {url:u.origin,key}}catch{return null}
}
export function authConfigured(){return !!config()}
async function request(path:string,token?:string,body?:object){
 const c=config();if(!c)return null;
 try{return await fetch(c.url+path,{method:body?"POST":"GET",headers:{apikey:c.key,...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)})}catch{return null}
}
export async function login(email:string,password:string){
 const response=await request("/auth/v1/token?grant_type=password",undefined,{email,password});
 if(!response?.ok)return false;
 const data=await response.json().catch(()=>null);
 if(typeof data?.access_token!=="string"||typeof data.expires_in!=="number"||data.expires_in<1)return false;
 const jar=await cookies();
 jar.set(COOKIE,data.access_token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:Math.min(Math.floor(data.expires_in),3600)});
 return true;
}
export async function logout(){
 const jar=await cookies();
 jar.delete(COOKIE);
}
type Membership={organization_id:string;role:"gestor"|"lider"|"colaborador";active:boolean};
export async function requirePilotSession(){
 const token=(await cookies()).get(COOKIE)?.value;
 if(!token||!config())redirect("/login");
 const response=await request("/auth/v1/user",token);
 if(!response?.ok)redirect("/login?error=session");
 const user=await response.json().catch(()=>null);
 if(typeof user?.id!=="string"||user.is_anonymous===true)redirect("/login?error=session");
 const membershipsResponse=await request("/rest/v1/organization_memberships?select=organization_id,role,active&active=eq.true&user_id=eq."+encodeURIComponent(user.id),token);
 if(!membershipsResponse?.ok)return {state:"unavailable" as const,memberships:[] as Membership[]};
 const rows=await membershipsResponse.json().catch(()=>null);
 if(!Array.isArray(rows))return {state:"unavailable" as const,memberships:[] as Membership[]};
 const memberships=rows.filter((r):r is Membership=>r?.active===true&&typeof r.organization_id==="string"&&["gestor","lider","colaborador"].includes(r.role));
 return {state:memberships.length?"active" as const:"pending" as const,memberships};
}
