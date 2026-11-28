import { notFound } from "next/navigation";
import { DemoApp } from "@/components/demo-app";
export default async function DemoPage({params}:{params:Promise<{area:string;section?:string[]}>}){const {area,section}=await params;if(!["admin","gestor","lider","comunidade"].includes(area))notFound();return <DemoApp area={area as "admin"|"gestor"|"lider"|"comunidade"} section={section?.[0]||"visao-geral"}/>}
