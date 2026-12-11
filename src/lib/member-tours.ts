export type TourStep={target:string;title:string;body:string};
export type TourDefinition={id:string;version:number;steps:readonly TourStep[]};

export const MEMBER_WELCOME_TOUR:TourDefinition={
 id:"member-welcome",version:1,steps:[
  {target:"home-title",title:"Bem-vindo ao Salmo23",body:"Este é o seu espaço para acompanhar avisos da igreja e cuidar do seu acesso à comunidade."},
  {target:"church",title:"Sua igreja ativa",body:"Confira a igreja exibida. Se você participa de mais de uma, use Trocar igreja para alternar."},
  {target:"help",title:"Ajuda quando precisar",body:"Veja como usar este espaço e como pedir apoio à equipe da igreja."},
  {target:"profile",title:"Seu perfil",body:"Acesse seus dados de conta, troque de comunidade e reinicie este tutorial quando quiser."},
 ],
};

export type MemberTourStatus="active"|"completed"|"skipped";
export type MemberTourProgress={status:MemberTourStatus;step:number}|null;
