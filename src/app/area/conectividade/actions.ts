"use server";
import{createClient}from'@/lib/supabase/server';
import { getAiAnswer } from '@/lib/backend-api';
import { getPilotSession } from '@/lib/pilot-auth';
export type ConnectMessage={id:string;role:'user'|'assistant'|'system';content:string;created_at:string};export type ConnectPending={id:string;action_name:string;payload:Record<string,string>;expires_at:string;status:'pending'|'expired'};export type ConnectHistory={conversation_id:string|null;conversations:{id:string;created_at:string;last_message_at:string}[];messages:ConnectMessage[];pending_action:ConnectPending|null};
async function authorized(){const s=await createClient(),{data:{user},error}=await s.auth.getUser();if(error||!user)throw new Error('Sessão inválida.');return s}
export async function loadConnectHistory(organizationId:string,conversationId?:string):Promise<ConnectHistory>{const s=await authorized(),{data,error}=await s.rpc('connect_history',{p_organization_id:organizationId,p_conversation_id:conversationId??null});if(error||!data)throw new Error('A memória conversacional não está disponível. Aplique a migration de memória antes de continuar.');return data as ConnectHistory}
function readIntent(text:string){const value=text.toLocaleLowerCase('pt-BR');return (value.includes('visitantes')&&value.includes('mês'))||(value.includes('acompanhamentos')&&value.includes('pendentes'))||(value.includes('tarefas')&&value.includes('atrasadas'))||value.includes('indicadores')}
async function signature(secret:string,payload:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));return [...new Uint8Array(bytes)].map(byte=>byte.toString(16).padStart(2,'0')).join('')}
export async function processConnectMessage(organizationId:string,conversationId:string|undefined,text:string,requestId:string){
 const s=await authorized();
 const enabled=process.env.KOINON_AI_CONNECT_ENABLED==='true';
 if(enabled&&readIntent(text)){
  const pilot=await getPilotSession();
  if(pilot.state!=='active'||!pilot.memberships.some(m=>m.organization_id===organizationId&&m.role==='gestor'))throw new Error('Operação não autorizada.');
  const [{data:{user},error:userError},{data:session,error:sessionError},history]=await Promise.all([s.auth.getUser(),s.auth.getSession(),loadConnectHistory(organizationId,conversationId)]);
  const token=session.session?.access_token;
  if(userError||sessionError||!user||user.is_anonymous||!token)throw new Error('Sessão inválida.');
  if(history.pending_action?.status==='pending')return deterministic(s,organizationId,conversationId,text,requestId);
  const secret=process.env.KOINON_AI_MEMORY_SECRET;
  if(!secret||secret.length<32)throw new Error('Serviço de inteligência indisponível.');
  const context=history.messages.slice(-10).map(m=>({role:m.role,content:m.content.slice(0,400)})).filter(m=>m.role!=='system');
  const result=await getAiAnswer(organizationId,token,text,context,requestId);
  if(!result.ok)throw new Error(result.status===504?'Tempo de resposta esgotado. Tente novamente.':result.status===401?'Sessão inválida.':result.status===403?'Operação não autorizada.':'Serviço de inteligência indisponível. Tente novamente.');
  const answer=result.data.answer.trim();
  const payload=[organizationId,user.id,requestId,conversationId??'',text.trim(),answer]
   .map(value=>`${new TextEncoder().encode(value).byteLength}:${value}`).join('');
  const signed=await signature(secret,payload);
  const {data,error}=await s.rpc('connect_ai_exchange',{p_organization_id:organizationId,p_conversation_id:conversationId??null,p_request_id:requestId,p_message:text.trim(),p_answer:answer,p_signature:signed});
  if(error||!data)throw new Error('A resposta foi obtida, mas a memória não está disponível. Tente novamente.');
  return data as {conversation_id:string;text:string;status:string};
 }
 return deterministic(s,organizationId,conversationId,text,requestId);
}
async function deterministic(s:Awaited<ReturnType<typeof createClient>>,organizationId:string,conversationId:string|undefined,text:string,requestId:string){const {data,error}=await s.rpc('connect_receive',{p_organization_id:organizationId,p_conversation_id:conversationId??null,p_message:text,p_request_id:requestId});if(error||!data)throw new Error('A memória conversacional não está disponível. Aplique a migration de memória antes de continuar.');return data as {conversation_id:string;text:string;pending_action_id?:string;status:string}}
