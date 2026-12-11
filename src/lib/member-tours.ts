export type TourStep={target:string;title:string;body:string};
export type TourDefinition={id:string;version:number;steps:readonly TourStep[]};

export const MEMBER_WELCOME_TOUR:TourDefinition={
 id:"member-welcome",version:1,steps:[
  {target:"home-title",title:"Um lugar para você",body:"Aqui você encontra sua comunidade e as informações disponíveis para sua conta."},
  {target:"church",title:"Sua igreja ativa",body:"Confira a igreja exibida. Se você participa de mais de uma, use Trocar igreja para alternar."},
  {target:"help",title:"Ajuda quando precisar",body:"Veja como usar este espaço e como pedir apoio à equipe da igreja."},
  {target:"profile",title:"Seu perfil",body:"Acesse seus dados de conta, troque de comunidade e reinicie este tutorial quando quiser."},
 ],
};

export type MemberTourStatus="active"|"completed"|"skipped";
export type MemberTourProgress={status:MemberTourStatus;step:number}|null;
