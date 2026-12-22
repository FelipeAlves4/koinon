"use client";

import { useState } from "react";
import { Copy } from "lucide-react";

export function CopyPixKey({ pixKey }: { pixKey: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(pixKey); setMessage("Chave Pix copiada."); }
    catch { setMessage("Não foi possível copiar automaticamente. Selecione a chave acima para copiar."); }
  }
  return <div className="contribution-copy"><button className="community-button" type="button" onClick={copy}>
    <Copy size={18} aria-hidden="true"/> Copiar chave Pix</button><span role="status" aria-live="polite">{message}</span></div>;
}
