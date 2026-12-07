import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";
export const metadata:Metadata={title:"Koinon — Tecnologia que conecta vidas",description:"Uma plataforma para conectar pessoas, organizar sua comunidade e transformar gestão em cuidado.",icons:{icon:"/brand-symbol.svg"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR" data-scroll-behavior="smooth"><body>{children}</body></html>}
