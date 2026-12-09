import "server-only";
import type { REVIEW_REASONS, SignupConfig } from "@/domain/signup-link";
import { createClient } from "@/lib/supabase/server";

export type SignupLink = { id: string; slug: string; draft: SignupConfig; revision: number; active: boolean; pendingChanges: boolean; submissions: number };
export type SignupReview = { id: string; linkTitle: string; reason: keyof typeof REVIEW_REASONS; personId: string | null; contact: { name?: string; whatsapp?: string; phone?: string; email?: string } | null; createdAt: string };
export type SignupAdmin = {
  links: SignupLink[]; reviews: SignupReview[]; publicOrigin: string | null;
  assignees: { id: string; label: string }[];
  journeys: { id: string; name: string }[];
};

/** Public URLs come only from configuration, never from the Host header. */
export function publicOrigin() {
  try {
    const url = new URL(process.env.KOINON_APP_ORIGIN ?? "");
    const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname);
    return url.protocol === "https:" || (local && url.protocol === "http:") ? url.origin : null;
  } catch { return null; }
}

// jsonb does not preserve key order, so published and draft are compared canonically.
const canonical = (value: unknown) => JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

/** `null` keeps People usable when the migration is not applied or reading fails. */
export async function getSignupAdmin(organizationId: string): Promise<SignupAdmin | null> {
  const supabase = await createClient();
  const [links, reviews, assignees, journeys] = await Promise.all([
    supabase.from("signup_links").select("id,slug,draft,published,revision,active,submission_count").eq("organization_id", organizationId).is("archived_at", null).order("created_at", { ascending: false }).limit(100),
    supabase.from("signup_submissions").select("id,link_id,review_reason,person_id,contact,created_at").eq("organization_id", organizationId).eq("status", "review").order("created_at", { ascending: false }).limit(50),
    supabase.rpc("list_signup_assignees", { p_organization_id: organizationId }),
    supabase.from("care_journey_definitions").select("id,name").eq("organization_id", organizationId).is("archived_at", null).not("current_version_id", "is", null).order("name"),
  ]);
  if (links.error || reviews.error || assignees.error || journeys.error) return null;
  const rows = links.data ?? [];
  return {
    publicOrigin: publicOrigin(),
    links: rows.map(row => ({ id: row.id, slug: row.slug, draft: row.draft as SignupConfig, revision: row.revision, active: row.active, pendingChanges: Boolean(row.published) && canonical(row.published) !== canonical(row.draft), submissions: row.submission_count })),
    reviews: (reviews.data ?? []).map(row => ({ id: row.id, linkTitle: (rows.find(link => link.id === row.link_id)?.draft as SignupConfig | undefined)?.title ?? "Link arquivado", reason: row.review_reason, personId: row.person_id, contact: row.contact, createdAt: row.created_at })),
    assignees: ((assignees.data ?? []) as { user_id: string; label: string }[]).map(row => ({ id: row.user_id, label: row.label })),
    journeys: journeys.data ?? [],
  };
}
