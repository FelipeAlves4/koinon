"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, Check, Copy, Share2 } from "lucide-react";
import type { ScriptureVerse } from "@/lib/scripture";

export function DailyScriptureCard({ verse, unavailable = false, orgId }: { verse: ScriptureVerse | null; unavailable?: boolean; orgId?:string }) {
  const [status, setStatus] = useState("");
  const editionNote = verse?.translation === "blivre" ? "Edição digital: marcadores USFM e notas editoriais foram omitidos; palavras e pontuação preservadas." : "";
  const passage = verse ? `${verse.text}\n\n${verse.book} ${verse.chapter}:${verse.verse} · ${verse.translationName}\n${verse.attributionText ?? ""}${verse.attributionUrl ? ` ${verse.attributionUrl}` : ""}${editionNote ? `\n${editionNote}` : ""}` : "";

  async function copyPassage() {
    if (!passage) return;
    try {
      await navigator.clipboard.writeText(passage);
      setStatus("Versículo copiado.");
    } catch {
      setStatus("Não foi possível copiar automaticamente. Selecione e copie o texto manualmente.");
    }
  }

  async function sharePassage() {
    if (!passage) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Versículo do dia · Salmo23", text: passage });
        setStatus("Compartilhamento aberto.");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    await copyPassage();
  }

  return <section className={`daily-scripture-card${verse ? " has-verse" : " is-unavailable"}`} aria-labelledby="daily-scripture-heading">
    <div className="daily-scripture-topline"><span><BookOpen size={17} aria-hidden="true"/> Palavra para hoje</span></div>
    <h2 id="daily-scripture-heading">Versículo do dia</h2>
    {verse ? <>
      <blockquote><p>{verse.text}</p><footer>{verse.book} {verse.chapter}:{verse.verse}</footer></blockquote>
      <div className="daily-scripture-bottom"><div className="daily-scripture-source"><span className="daily-scripture-translation">{verse.translationName}</span>{verse.attributionText&&<details className="daily-scripture-credit-details"><summary>Informações sobre a tradução</summary><div className="daily-scripture-credit-content"><p>{verse.attributionText}</p>{editionNote&&<p>{editionNote}</p>}{verse.attributionUrl&&<a href={verse.attributionUrl} target="_blank" rel="noreferrer">Licença e origem da tradução</a>}</div></details>}{orgId&&<Link className="daily-scripture-read-link" href={`/comunidade/biblia?org=${encodeURIComponent(orgId)}&livro=${verse.bookId}&capitulo=${verse.chapter}`}>Ler capítulo completo <span aria-hidden="true">→</span></Link>}</div><div className="daily-scripture-actions">
        <button type="button" onClick={sharePassage} aria-label="Compartilhar versículo"><Share2 size={17} aria-hidden="true"/><span>Compartilhar</span></button>
        <button type="button" onClick={copyPassage} aria-label="Copiar versículo"><Copy size={17} aria-hidden="true"/><span>Copiar</span></button>
      </div></div>
    </> : <div className="daily-scripture-empty" role="status"><strong>{unavailable ? "Leitura diária indisponível" : "Leitura diária em preparação"}</strong><p>{unavailable ? "Não foi possível consultar a tradução autorizada agora. Tente novamente mais tarde." : "Uma tradução autorizada será disponibilizada aqui quando a fonte estiver aprovada."}</p></div>}
    <span className="daily-scripture-status" role="status" aria-live="polite">{status && <><Check size={15} aria-hidden="true"/>{status}</>}</span>
  </section>;
}
