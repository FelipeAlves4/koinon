import type { Metadata } from "next";
import { SignupForm } from "@/components/signup-form";
import { getPublicSignupLink } from "@/lib/signup-gateway";
import "../signup.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cadastro", description: "Formulário de cadastro.", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function PublicSignupPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const link = await getPublicSignupLink(slug);
  return <main className="signup-page">{link
    ? <SignupForm slug={slug} link={link}/>
    : <div className="signup-unavailable"><h1>Formulário indisponível</h1><p>Este link não está ativo agora. Fale com a equipe da igreja.</p></div>}</main>;
}
