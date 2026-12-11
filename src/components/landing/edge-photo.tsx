import Image from "next/image";

/** Fotografia ilustrativa cujo contorno segue o traço dourado da marca (lateral no desktop, inferior no mobile). */
export function EdgePhoto({ src, alt, priority = false, sizes, position = "50% 40%", className = "" }: {
  src: string; alt: string; priority?: boolean; sizes: string; position?: string; className?: string;
}) {
  return (
    <figure className={`l-edge ${className}`}>
      <div className="l-edge-img">
        <Image src={src} alt={alt} fill priority={priority} sizes={sizes} style={{ objectFit: "cover", objectPosition: position }} />
      </div>
      <svg className="l-edge-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="l-edge-side" vectorEffect="non-scaling-stroke" d="M10 100 C0 80 30 62 14 42 C2 26 22 14 16 0" />
        <path className="l-edge-bottom" vectorEffect="non-scaling-stroke" d="M100 94 C80 100 62 86 40 95 C20 100 8 96 0 97" />
      </svg>
    </figure>
  );
}

/** Definições de recorte (coordenadas relativas ao elemento). Mesmas curvas dos traços acima. */
export function EdgeClips() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="l-clip-side" clipPathUnits="objectBoundingBox">
          <path d="M0.16 0 L1 0 L1 1 L0.10 1 C0 0.80 0.30 0.62 0.14 0.42 C0.02 0.26 0.22 0.14 0.16 0 Z" />
        </clipPath>
        <clipPath id="l-clip-bottom" clipPathUnits="objectBoundingBox">
          <path d="M0 0 L1 0 L1 0.94 C0.80 1 0.62 0.86 0.40 0.95 C0.20 1 0.08 0.96 0 0.97 Z" />
        </clipPath>
      </defs>
    </svg>
  );
}
