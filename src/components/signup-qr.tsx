"use client";
import qrcode from "qrcode-generator";
import { useMemo } from "react";

const QUIET = 4;

/** Generated in the browser: the URL is never sent to a QR service. */
export function qrSvg(url: string) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount(), side = size + QUIET * 2;
  let path = "";
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) if (qr.isDark(row, col)) path += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="${side * 24}" height="${side * 24}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

function save(href: string, name: string) {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = name;
  anchor.click();
}

export function SignupQr({ url, title }: { url: string; title: string }) {
  const source = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(url))}`, [url]);
  const png = () => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      save(canvas.toDataURL("image/png"), "qr-cadastro.png");
    };
    image.src = source;
  };
  return <div className="signup-qr">
    {/* eslint-disable-next-line @next/next/no-img-element -- local data URL */}
    <img src={source} alt={`QR Code do link ${title}`} width={220} height={220}/>
    <div><button type="button" className="button button-secondary button-sm" onClick={png}>Baixar PNG</button>
      <button type="button" className="button button-secondary button-sm" onClick={() => save(source, "qr-cadastro.svg")}>Baixar SVG</button></div>
  </div>;
}
