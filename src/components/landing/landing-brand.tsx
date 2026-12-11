import Image from "next/image";
import "./landing-brand.css";

/**
 * Logomarca aprovada (Bom Pastor) para a landing e documentos públicos: símbolo original (dourado e marfim)
 * sobre um selo em verde profundo, que é o fundo em que a marca foi aprovada. Assim ele combina com o marfim da página
 * e não perde o cordeiro, que sumiria direto sobre o marfim. Geometria e cores do símbolo ficam intactas.
 */
export function LandingBrand({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className={`l-brand${onDark ? " l-brand-dark" : ""}`}>
      <Image src="/landing/logo-simbolo.webp" alt="" width={44} height={44} />
      <span>Salmo23</span>
    </span>
  );
}
