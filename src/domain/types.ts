export type PersonStatus = "membro" | "visitante" | "arquivado";
export type Stage = "primeira-visita" | "contato-pendente" | "contato-realizado" | "integracao" | "discipulado" | "integrado";
export const stages: { id: Stage; label: string }[] = [
  { id: "primeira-visita", label: "Primeira visita" }, { id: "contato-pendente", label: "Contato pendente" },
  { id: "contato-realizado", label: "Contato realizado" }, { id: "integracao", label: "Integração" },
  { id: "discipulado", label: "Discipulado" }, { id: "integrado", label: "Integrado à comunidade" }
];
export interface Organization { id: string; name: string; city: string; status: "demonstração"; }
export interface Congregation { id: string; orgId: string; name: string; city: string; }
export interface Person { id: string; orgId: string; name: string; email?: string; phone?: string; status: PersonStatus; congregationId: string; ministryId?: string; groupId?: string; familyId?: string; communication: boolean; createdAt: string; memberSince?: string; }
export interface Visit { id: string; orgId: string; personId: string; eventId?: string; date: string; notes?: string; }
export interface Journey { id: string; orgId: string; personId: string; stage: Stage; leaderId?: string; nextAction?: string; dueDate?: string; updatedAt: string; }
export interface JourneyHistory { id: string; orgId: string; journeyId: string; from?: Stage; to: Stage; at: string; }
export interface Task { id: string; orgId: string; personId?: string; journeyId?: string; title: string; ownerId?: string; dueDate: string; done: boolean; }
export interface Contact { id: string; orgId: string; personId: string; date: string; kind: "ligação" | "mensagem" | "presencial"; note: string; }
export interface Ministry { id: string; orgId: string; congregationId: string; name: string; leaderId?: string; schedule: string; location: string; capacity: number; active: boolean; }
export interface Group { id: string; orgId: string; congregationId: string; name: string; leaderId?: string; schedule: string; location: string; capacity: number; active: boolean; }
export interface Event { id: string; orgId: string; congregationId: string; title: string; type: "culto" | "reunião" | "conferência" | "treinamento"; date: string; location: string; cancelled: boolean; }
export interface Registration { id: string; orgId: string; eventId: string; personId: string; }
export interface Attendance { id: string; orgId: string; eventId: string; personId: string; date: string; }
export interface Template { id: string; orgId: string; title: string; category: string; body: string; }
export interface DemoData { version: 1; organizations: Organization[]; congregations: Congregation[]; people: Person[]; visits: Visit[]; journeys: Journey[]; history: JourneyHistory[]; tasks: Task[]; contacts: Contact[]; ministries: Ministry[]; groups: Group[]; events: Event[]; registrations: Registration[]; attendance: Attendance[]; templates: Template[]; campaigns?: Campaign[]; }

export interface Campaign { id:string; orgId:string; title:string; body:string; dueDate:string; recipients:{personId:string;status:"pending"|"simulated"}[]; }
