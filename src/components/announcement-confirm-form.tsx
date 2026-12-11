"use client";
import {Dialog,DialogClose,DialogContent,DialogTrigger} from "@/components/ui/dialog";

export function AnnouncementConfirmForm({action,org,id,label,question}:{action:(form:FormData)=>void;org:string;id:string;label:string;question:string}){
 return <Dialog><DialogTrigger asChild><button className="button button-secondary button-md" type="button">{label}</button></DialogTrigger>
  <DialogContent title={label} description={question} className="announcement-dialog" overlayClassName="announcement-dialog-overlay"><form action={action}>
   <input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={id}/>
   <div className="dialog-actions"><DialogClose asChild><button className="button button-secondary button-md" type="button">Cancelar</button></DialogClose><button className="button button-primary button-md" type="submit">Confirmar {label.toLocaleLowerCase("pt-BR")}</button></div>
  </form></DialogContent>
 </Dialog>;
}
