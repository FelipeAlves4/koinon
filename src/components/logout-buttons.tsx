import { LogOut, MonitorX } from "lucide-react";
import { signOut, signOutEverywhere } from "@/app/login/actions";

export function LogoutButtons({ className }: { className: string }) {
  return <>
    <form action={signOut}><button className={className} type="submit"><LogOut size={17} aria-hidden="true"/> Sair deste dispositivo</button></form>
    <form action={signOutEverywhere}><button className={className} type="submit"><MonitorX size={17} aria-hidden="true"/> Sair de todos os dispositivos</button></form>
  </>;
}
