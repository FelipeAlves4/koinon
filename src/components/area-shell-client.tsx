"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ShieldCheck, Building2, ChevronDown, ChevronRight, Home, HeartHandshake, KeyRound, Menu, MessageCircle, MoreHorizontal, Newspaper, Sparkles, PanelLeftClose, PanelLeftOpen, Route, UsersRound, Workflow, Wallet, X, type LucideIcon } from "lucide-react";
import { Brand } from "@/components/brand";
import { LogoutButtons } from "@/components/logout-buttons";
import { filterNavigation, moduleVisible } from "@/lib/area-navigation";
import { CONSENT_EVENT } from "@/lib/consent/consent";
import { consentAllows } from "@/lib/consent/client";
import { CookiePreferencesButton } from "@/components/legal/cookie-preferences-button";
import {restartManagerTour} from "@/app/area/tour-actions";

type NavItem = { slug: string; label: string; icon: LucideIcon };
const connectItem = { slug: "conectividade", label: "Connect", icon: Sparkles };
function navigationGroups(manageChurch: boolean, connect: boolean): { label: string; items: NavItem[] }[] {
  return [
    { label: "Início", items: [{ slug: "visao-geral", label: "Visão geral", icon: Home }] },
    { label: "Pessoas e cuidado", items: [{ slug: "pessoas", label: "Pessoas", icon: UsersRound }, { slug: "cuidado", label: "Cuidado Pastoral", icon: HeartHandshake }, { slug: "jornadas", label: "Jornadas", icon: Route }] },
    { label: "Comunicar", items: [...(manageChurch ? [{ slug: "avisos", label: "Avisos", icon: Newspaper }] : []), { slug: "comunicacao", label: "Comunicação", icon: MessageCircle }, { slug: "automacoes", label: "Automações", icon: Workflow }, ...(connect ? [connectItem] : [])] },
    { label: "Organização", items: [{ slug: "financeiro", label: "Financeiro", icon: Wallet }] },
    ...(manageChurch ? [{ label: "Igreja", items: [{ slug: "congregacoes", label: "Congregações", icon: Building2 }, { slug: "membros", label: "Convites e acessos", icon: KeyRound }] }] : []),
  ];
}
const titles: Record<string, string> = { "visao-geral": "Visão geral", conta: "Formas de acesso", pessoas: "Pessoas", membros: "Convites e acessos", congregacoes: "Congregações", avisos: "Avisos da comunidade", cuidado: "Cuidado Pastoral", jornadas: "Jornadas", automacoes: "Automações", comunicacao: "Comunicação", conectividade: "Conectividade", financeiro: "Financeiro", agenda: "Agenda", relatorios: "Relatórios", configuracoes: "Configurações" };
const preferenceKey = "koinon:workspace:sidebar-collapsed:v1";
const preferenceEvent = "koinon-sidebar-preference";
function subscribePreference(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(preferenceEvent, callback);
  window.addEventListener(CONSENT_EVENT, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(preferenceEvent, callback); window.removeEventListener(CONSENT_EVENT, callback); };
}
// Preferência opcional: só é lida e gravada com a autorização de cookies de preferências.
function readPreference() { try { return consentAllows("preferences") && window.localStorage.getItem(preferenceKey) === "true"; } catch { return false; } }

type ShellProps = { module: string; organization: { id: string; name: string }; organizations: { id: string; name: string }[]; userEmail: string; canAdminister: boolean; locationKey?: string; canManageMembers?: boolean; canLinkAccount?: boolean; connectEnabled?: boolean; canManage?: boolean; children: React.ReactNode };

export function AreaShellClient({ locationKey = "", module, organization, organizations, userEmail, canAdminister, canManageMembers = false, canLinkAccount = false, connectEnabled = false, canManage = true, children }: ShellProps) {
  const storedCollapsed = useSyncExternalStore(subscribePreference, readPreference, () => false);
  const [memoryCollapsed, setMemoryCollapsed] = useState<boolean | null>(null);
  const collapsed = memoryCollapsed ?? storedCollapsed;
  const [mobileOpen, setMobileOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  // A moldura continua montada entre as telas: ao navegar, o menu do celular e os menus abertos precisam fechar.
  const [seenLocation, setSeenLocation] = useState(locationKey);
  if (seenLocation !== locationKey) { setSeenLocation(locationKey); setMobileOpen(false); }
  const openMenu = (element: HTMLElement) => { opener.current = element; setMobileOpen(true); };
  const toggle = () => { const next = !collapsed; try { if (!consentAllows("preferences")) throw new Error("preferences not authorized"); window.localStorage.setItem(preferenceKey, String(next)); window.dispatchEvent(new Event(preferenceEvent)); setMemoryCollapsed(null); } catch { setMemoryCollapsed(next); } };
  const href = (slug: string) => slug === "visao-geral" ? `/area?org=${encodeURIComponent(organization.id)}` : `/area/${slug}?org=${encodeURIComponent(organization.id)}`;
  const currentTitle = titles[module] ?? "Módulo";
  const mobileItems = [{ slug: "visao-geral", label: "Visão geral", short: "Início", icon: Home }, { slug: "pessoas", label: "Pessoas", short: "Pessoas", icon: UsersRound }, { slug: "cuidado", label: "Cuidado Pastoral", short: "Cuidado", icon: HeartHandshake }];
  const visibleMobileItems = mobileItems.filter(item => moduleVisible(item.slug, canManage));
  const moreActive = !visibleMobileItems.some(item => item.slug === module);
  const visibleGroups = filterNavigation(navigationGroups(canManageMembers, connectEnabled), canManage);
  const navigation = (onNavigate?: () => void) => <nav className="area-nav" aria-label="Navegação operacional">{visibleGroups.map(group => <div className="area-nav-group" key={group.label}><span className="area-nav-label">{group.label}</span>{group.items.map(({ slug, label, icon: Icon }) => <Link key={slug} href={href(slug)} onClick={onNavigate} className={`area-nav-link${module === slug ? " active" : ""}`} aria-label={label} aria-current={module === slug ? "page" : undefined} title={collapsed ? label : undefined}><Icon size={18} aria-hidden="true"/><span className="area-nav-text">{label}</span></Link>)}</div>)}</nav>;
  const account = <><div className="area-account-email" title={userEmail}>{userEmail}</div>{canAdminister && <Link className="area-account-link" href="/platform"><Building2 size={17} aria-hidden="true"/> Administração Salmo23</Link>}{canLinkAccount && <Link className="area-account-link" href="/area/conta"><KeyRound size={17} aria-hidden="true"/> Formas de acesso</Link>}{canManageMembers&&<Link className="area-account-link" href={`/area/congregacoes?org=${organization.id}`}><Building2 size={17} aria-hidden="true"/> Congregações da igreja</Link>}{canManageMembers&&<form action={restartManagerTour.bind(null,organization.id)}><button type="submit" className="area-account-link">Reiniciar tutorial</button></form>}<Link className="area-account-link" href="/meus-dados"><ShieldCheck size={17} aria-hidden="true"/> Meus dados e privacidade</Link><CookiePreferencesButton className="area-account-link"/><LogoutButtons className="area-account-link"/></>;
  const organizationSelect = <details key={locationKey} className="area-org-switcher"><summary><span className="area-org-mark" aria-hidden="true">{organization.name.slice(0, 1).toUpperCase()}</span><span className="area-org-copy"><small>Organização ativa</small><strong title={organization.name}>{organization.name}</strong></span><ChevronDown size={15} aria-hidden="true"/></summary><div className="area-org-menu">{organizations.map(org => <Link key={org.id} href={`/area?org=${encodeURIComponent(org.id)}`} onClick={() => setMobileOpen(false)} aria-current={org.id === organization.id ? "true" : undefined}>{org.name}</Link>)}</div></details>;

  return <div className="area-shell" data-collapsed={collapsed}>
    <a className="area-skip-link" href="#conteudo-principal">Ir para o conteúdo</a>
    <aside className="area-sidebar" aria-label="Barra lateral"><div className="area-sidebar-top"><Link href={href("visao-geral")} aria-label="Salmo23, visão geral"><Brand light compact={collapsed}/></Link><button className="area-collapse" type="button" onClick={toggle} aria-label={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"} title={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"}>{collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button></div><div className="area-sidebar-org">{organizationSelect}</div>{navigation()}<div className="area-side-bottom"><details key={locationKey} className="area-user-menu"><summary><span className="area-user-avatar" aria-hidden="true">{userEmail.slice(0, 1).toUpperCase()}</span><span className="area-user-copy">Minha conta<small>{userEmail}</small></span><ChevronDown size={16} aria-hidden="true"/></summary><div className="area-user-popover">{account}</div></details></div></aside>
    <main className="area-main" id="conteudo-principal" tabIndex={-1}><header className="area-header"><div className="area-header-start"><Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}><Dialog.Trigger className="area-mobile-trigger" aria-label="Abrir navegação" onClick={event => { opener.current = event.currentTarget; }}><Menu size={21}/></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="area-drawer-overlay"/><Dialog.Content className="area-drawer" aria-describedby={undefined} onCloseAutoFocus={event => { const target = opener.current; if (target?.isConnected) { event.preventDefault(); target.focus(); } }}><div className="area-drawer-top"><Dialog.Title>Navegação</Dialog.Title><Dialog.Close aria-label="Fechar navegação"><X size={20}/></Dialog.Close></div>{organizationSelect}{navigation(() => setMobileOpen(false))}<div className="area-drawer-account">{account}</div></Dialog.Content></Dialog.Portal></Dialog.Root><div className="area-header-heading"><nav className="area-breadcrumbs" aria-label="Caminho"><Link href={href("visao-geral")}>Espaço de trabalho</Link><ChevronRight size={13} aria-hidden="true"/><span aria-current="page">{currentTitle}</span></nav><h1>{currentTitle}</h1></div></div><div className="area-header-context"><span>Organização</span><strong title={organization.name}>{organization.name}</strong></div></header><div className="area-content">{children}</div><nav className="area-mobile-nav" aria-label="Navegação rápida">{visibleMobileItems.map(({ slug, label, short, icon: Icon }) => <Link key={slug} href={href(slug)} className={module === slug ? "active" : ""} aria-label={label.includes(short) ? label : `${short} (${label})`} aria-current={module === slug ? "page" : undefined}><Icon size={20} aria-hidden="true"/><span>{short}</span></Link>)}<button type="button" className={moreActive ? "active" : ""} aria-haspopup="dialog" aria-expanded={mobileOpen} onClick={event => openMenu(event.currentTarget)}><MoreHorizontal size={20} aria-hidden="true"/><span>Mais</span></button></nav></main>
  </div>;
}
