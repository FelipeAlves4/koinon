import Link from "next/link";

// Página não encontrada com landmark principal (a padrão do Next não tem <main>).
export default function NotFound() {
  return <main className="access-state" style={{ padding: "48px 20px", maxWidth: 560, margin: "0 auto" }}>
    <h1>Página não encontrada</h1>
    <p>O endereço não existe ou o recurso não está habilitado neste ambiente.</p>
    <p><Link className="text-link" href="/area">Voltar ao espaço de trabalho</Link></p>
  </main>;
}
