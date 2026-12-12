"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Dialog, DialogContent, DialogClose } from "@/components/ui/dialog";
import { OPEN_PREFERENCES_EVENT, OPTIONAL_CATEGORIES, decide } from "@/lib/consent/consent";
import { COOKIE_POLICY_VERSION, consentFromSnapshot, readConsentSnapshot, saveConsent, subscribeConsent } from "@/lib/consent/client";
import { useEffect } from "react";

const noop = () => () => undefined;

/** Banner global + central de preferências. Aceitar e recusar têm o mesmo botão, tamanho e destaque. */
export function CookieConsent() {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const snapshot = useSyncExternalStore(subscribeConsent, readConsentSnapshot, () => "");
  const consent = consentFromSnapshot(snapshot);
  const [open, setOpen] = useState(false);
  const [preferences, setPreferences] = useState(false);

  useEffect(() => {
    const show = () => { setPreferences(consentFromSnapshot(readConsentSnapshot())?.preferences ?? false); setOpen(true); };
    window.addEventListener(OPEN_PREFERENCES_EVENT, show);
    return () => window.removeEventListener(OPEN_PREFERENCES_EVENT, show);
  }, []);

  // Banner fixo: reserva o espaço dele no fim da página para que formulários públicos (ex.: "Enviar") possam rolar acima dele.
  const bannerRef = useRef<HTMLElement>(null);
  const bannerVisible = Boolean(mounted && !consent && !open);
  useEffect(() => {
    const root = document.documentElement;
    const node = bannerRef.current;
    if (!bannerVisible || !node) { root.style.removeProperty("--cookie-banner-space"); return; }
    const measure = () => root.style.setProperty("--cookie-banner-space", `${Math.ceil(node.getBoundingClientRect().height) + 32}px`);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    return () => { observer?.disconnect(); root.style.removeProperty("--cookie-banner-space"); };
  }, [bannerVisible]);

  const choose = (value: boolean) => { saveConsent(decide(value, COOKIE_POLICY_VERSION)); setOpen(false); };
  // No servidor e na hidratação nada aparece: sem estado de escolha, o banner nunca pisca para quem já escolheu.
  if (!mounted) return null;

  return <>
    {!consent && !open && <section ref={bannerRef} className="cookie-banner" role="region" aria-label="Aviso de cookies">
      <div className="cookie-banner-copy">
        <p><strong>Sua privacidade importa.</strong> Utilizamos cookies necessários para o funcionamento seguro da plataforma. Com sua autorização, também podemos utilizar cookies opcionais para melhorar sua experiência.{" "}<Link className="text-link" href="/cookies">Política de Cookies</Link></p>
      </div>
      <div className="cookie-banner-actions">
        <button type="button" className="button button-secondary button-md" onClick={() => choose(true)}>Aceitar todos</button>
        <button type="button" className="button button-secondary button-md" onClick={() => choose(false)}>Recusar opcionais</button>
        <button type="button" className="text-link cookie-customize" onClick={() => { setPreferences(false); setOpen(true); }}>Personalizar preferências</button>
      </div>
    </section>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title="Preferências de cookies" description="Escolha o que podemos gravar no seu navegador. Você pode mudar a qualquer momento.">
        <div className="cookie-categories">
          <div className="cookie-category">
            <div><strong>Estritamente necessários</strong><p>Mantêm sua sessão segura e guardam suas escolhas de cookies. Não podem ser desativados.</p></div>
            <span className="cookie-always">Sempre ativos</span>
          </div>
          {OPTIONAL_CATEGORIES.map(category => <label className="cookie-category" key={category.id} htmlFor={`consent-${category.id}`}>
            <div><strong>{category.title}</strong><p>{category.body}</p></div>
            <input id={`consent-${category.id}`} type="checkbox" checked={preferences} onChange={event => setPreferences(event.target.checked)}/>
          </label>)}
          <p className="cookie-note">Não usamos cookies de análise de desempenho nem de marketing. <Link className="text-link" href="/cookies">Ver a Política de Cookies</Link></p>
        </div>
        <div className="cookie-dialog-actions">
          <button type="button" className="button button-primary button-md" onClick={() => choose(preferences)}>Salvar preferências</button>
          <DialogClose className="button button-secondary button-md">Cancelar</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
