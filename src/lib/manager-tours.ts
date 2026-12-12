import type {TourDefinition,TourStep} from "@/lib/member-tours";

const steps:readonly TourStep[]=[
 {target:"manager-people",title:"Pessoas",body:"Cadastre e encontre pessoas da sua igreja."},
 {target:"manager-care",title:"Cuidado Pastoral",body:"Acompanhe tarefas e próximos cuidados."},
 {target:"manager-journeys",title:"Jornadas",body:"Veja o percurso de acompanhamento de cada pessoa."},
 {target:"manager-automations",title:"Automações",body:"Confira as automações disponíveis para sua equipe."},
 {target:"manager-communication",title:"Comunicação",body:"Abra os canais de comunicação da igreja."},
];
const connectStep:TourStep={target:"manager-connect",title:"Connect",body:"Acesse o assistente quando este recurso estiver habilitado."};
export const MANAGER_TOUR_VERSION=1;
export function managerTourId(organizationId:string){return `manager-${organizationId}`;}
export function managerTourDefinition(connectEnabled:boolean):TourDefinition{
 return {id:"manager-welcome",version:MANAGER_TOUR_VERSION,steps:connectEnabled?[...steps,connectStep]:steps};
}
