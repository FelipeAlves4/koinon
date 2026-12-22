// Self-contained: Playwright serializes this function into the page, so it cannot import anything.
// Method (PX 02): hidden / off-screen / aria-hidden nodes are excluded; checkbox and radio are measured
// by their label box (the effective click area); inline links inside running text are counted apart.
export function uxProbe() {
  const vw = window.innerWidth;
  const hidden = (e: Element) => {
    const closedDetails = e.closest("details:not([open])");
    return !!e.closest("[hidden],[aria-hidden='true'],[inert]") || !!(closedDetails && !e.closest("summary"));
  };
  const vis = (e: Element) => {
    const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0
      && r.bottom > 0 && r.right > 0 && !hidden(e);
  };
  const label = (e: Element) => (e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || (e as HTMLElement).innerText
    || e.getAttribute("title") || (e as HTMLInputElement).placeholder || (e as HTMLInputElement).labels?.[0]?.innerText || "").trim();
  const desc = (e: Element) => `${e.tagName.toLowerCase()}${(e as HTMLInputElement).type ? ":" + (e as HTMLInputElement).type : ""}.${String(e.className).split(" ")[0] || "-"} "${label(e).slice(0, 22)}"`;
  const effective = (e: Element) => {
    const input = e as HTMLInputElement; const own = e.getBoundingClientRect();
    if (e.tagName === "INPUT" && (input.type === "checkbox" || input.type === "radio")) {
      const l = input.labels?.[0] ?? e.closest("label");
      if (l) { const r = l.getBoundingClientRect(); return { w: Math.max(own.width, r.width), h: Math.max(own.height, r.height) }; }
    }
    return { w: own.width, h: own.height };
  };
  const isInline = (e: Element) => {
    if (e.tagName !== "A") return false;
    const p = e.parentElement; if (!p) return false;
    return getComputedStyle(e).display === "inline" && [...p.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 8);
  };
  const all = [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[role=tab]")].filter(vis);
  const inline = all.filter(isInline);
  const targets = all.filter((e) => !isInline(e));
  const measured = targets.map((e) => ({ e, ...effective(e) }));
  const failing = measured.filter((m) => m.w < 44 || m.h < 44);
  const texts = [...document.querySelectorAll("body *")].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 1));
  const fs = texts.map((e) => ({ e, px: parseFloat(getComputedStyle(e).fontSize) }));
  const fields = [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]),select,textarea")].filter(vis);
  return {
    vw, scrollH: document.documentElement.scrollHeight, scrollW: document.documentElement.scrollWidth, hOverflow: document.documentElement.scrollWidth > vw + 1,
    overflowCulprits: document.documentElement.scrollWidth > vw + 1 ? [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > vw + 1 && getComputedStyle(e).position !== "fixed").slice(0, 8).map((e) => `${desc(e)} right=${Math.round(e.getBoundingClientRect().right)}`) : [],
    h1: document.querySelectorAll("h1").length, main: document.querySelectorAll("main").length,
    targets: { total: targets.length, ge44: targets.length - failing.length, inlineExcluded: inline.length,
      pct44: targets.length ? Math.round(((targets.length - failing.length) / targets.length) * 1000) / 10 : 100,
      tiny24: measured.filter((m) => m.w < 24 || m.h < 24).length, failing: failing.slice(0, 30).map((m) => `${desc(m.e)} ${Math.round(m.w)}x${Math.round(m.h)}`) },
    unnamed: targets.filter((e) => !label(e)).slice(0, 5).map((e) => e.outerHTML.slice(0, 90)),
    text: { total: fs.length, lt12: fs.filter((x) => x.px < 12).length, lt14: fs.filter((x) => x.px < 14).length,
      // Which classes carry the sub-14 px text (top 12), to decide what is metadata and what is operational.
      // PX 05: classification of every sub-14 px text (essential/operational vs metadata) with a short sample, grouped by category.
      smallCategories: fs.filter((x) => x.px < 14).reduce<Record<string, number>>((acc, x) => {
        const el = x.e, cls = `${el.className} ${el.parentElement?.className ?? ""}`.toLowerCase(), tag = el.tagName.toLowerCase(), txt = (el.textContent ?? "").trim();
        const cat = /sr-only|visually-hidden/.test(cls) ? "oculto-visual" : /badge|status|priority|chip|pill|eyebrow|count|late|tag\b|brand|avatar|kbd/.test(cls) || /^\d+$/.test(txt) ? "selo/metadado" : tag === "time" || /^(h|há|em|desde|prazo|atrasad|cadastrad)/i.test(txt) && txt.length < 40 ? "data/metadado" : tag === "th" ? "cabeçalho de tabela" : tag === "label" ? "rótulo" : tag === "a" || tag === "button" ? "link/ação" : tag === "small" || tag === "p" ? "instrução/apoio" : "texto operacional";
        acc[cat] = (acc[cat] ?? 0) + 1; return acc; }, {}),
      smallSamples: fs.filter((x) => x.px < 14).slice(0, 400).map((x) => `${x.px}|${x.e.tagName.toLowerCase()}.${String(x.e.className).split(" ")[0] || "-"}<${String(x.e.parentElement?.className ?? "").split(" ")[0] || "-"}|${(x.e.textContent ?? "").trim().slice(0, 28)}`),
      smallBy: Object.entries(fs.filter((x) => x.px < 14).reduce<Record<string, number>>((acc, x) => {
        const k = `${x.e.tagName.toLowerCase()}.${String(x.e.className).split(" ")[0] || "-"}@${x.px}`; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {}))
        .sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${n} ${k}`) },
    fields: { total: fields.length, under16: fields.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length,
      minHeight: fields.length ? Math.round(Math.min(...fields.map((e) => e.getBoundingClientRect().height))) : null },
    bodyText: document.body.innerText.slice(0, 100).replace(/\s+/g, " "),
  };
}
