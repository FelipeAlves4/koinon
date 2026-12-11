import Image from "next/image";

/** Logomarca aprovada (Bom Pastor) para a landing: símbolo em arquivo + nome em texto, legível sobre claro e escuro. */
export function LandingBrand({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className={`l-brand${onDark ? " l-brand-dark" : ""}`}>
      <Image src="/landing/logo-simbolo.webp" alt="" width={46} height={46} />
      <span>Salmo23</span>
    </span>
  );
}
