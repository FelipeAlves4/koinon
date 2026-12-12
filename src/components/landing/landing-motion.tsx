"use client";
import { useEffect } from "react";

/**
 * Revela blocos marcados com [data-reveal] uma única vez ao entrar na tela.
 * Sem JS, ou com prefers-reduced-motion, tudo já aparece (o CSS só esconde sob `.l-js`).
 */
export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".l23");
    if (!root) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !("IntersectionObserver" in window)) return;
    root.classList.add("l-js");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("l-in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.08 });
    root.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
    return () => { io.disconnect(); root.classList.remove("l-js"); };
  }, []);
  return null;
}
