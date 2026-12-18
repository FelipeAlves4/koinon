/**
 * Ilustrações abstratas e originais do Salmo23: os dois traços da marca, folhas e caminhos.
 * São decorativas (aria-hidden); o sentido fica sempre no texto ao lado.
 */
export type IllustrationName = "tracos" | "folhas" | "caminho";

const shapes: Record<IllustrationName, React.ReactNode> = {
  tracos: <>
    <path className="ilu-line" d="M22 66c14-30 34-38 52-30s28 4 34-14"/>
    <path className="ilu-gold" d="M16 82c20-22 42-26 60-18s32 2 40-12"/>
  </>,
  folhas: <>
    <path className="ilu-line" d="M70 86V34"/>
    <path className="ilu-fill" d="M70 52c-4-18-18-26-36-26 2 18 16 28 36 26Z"/>
    <path className="ilu-fill" d="M70 40c2-18 16-28 34-28-1 18-14 29-34 28Z"/>
    <path className="ilu-gold" d="M36 86h68"/>
  </>,
  caminho: <>
    <path className="ilu-gold ilu-dash" d="M14 80c24 0 24-26 48-26s22 20 42 12 12-36 24-44"/>
    <circle className="ilu-fill" cx="14" cy="80" r="6"/>
    <circle className="ilu-fill" cx="62" cy="54" r="6"/>
    <circle className="ilu-line" cx="128" cy="22" r="8"/>
  </>,
};

export function Illustration({ name }: { name: IllustrationName }) {
  return <svg className="ilu" viewBox="0 0 140 96" width="140" height="96" fill="none" aria-hidden="true" focusable="false">
    <ellipse className="ilu-ground" cx="70" cy="52" rx="62" ry="40"/>
    {shapes[name]}
  </svg>;
}
