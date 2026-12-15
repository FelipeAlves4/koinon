import "server-only";
import { cookies } from "next/headers";
import { FIREBASE_COOKIE } from "@/lib/auth/firebase-session";
import { getSessionUser } from "@/lib/auth/session";
import { resolvePostLoginPath } from "@/lib/post-login";
import { createClient } from "@/lib/supabase/server";

/**
 * Para onde uma pessoa já autenticada deve ir a partir da central de acesso.
 * Mesma ordem do login (administrador da plataforma, gestão, comunidade) e decidida só no servidor, com RLS:
 * a escolha feita na central nunca define o perfil. Sem sessão, ou em qualquer falha, devolve null e a central aparece.
 */
export async function signedInHome(): Promise<string | null> {
  try {
    const jar = await cookies();
    // Visitante anônimo não paga consulta alguma.
    if (!jar.getAll().some(cookie => cookie.name.startsWith("sb-") || cookie.name === FIREBASE_COOKIE)) return null;
    const user = await getSessionUser();
    if (!user) return null;
    const supabase = await createClient();
    const { data: admin } = await supabase.from("platform_administrators").select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle();
    const base = resolvePostLoginPath({ isPlatformAdministrator: Boolean(admin) });
    if (base !== "/area") return base;
    const { data: pastoral } = await supabase.from("organization_memberships").select("organization_id").eq("active", true).limit(1);
    if (pastoral?.length) return "/area";
    const { data: churches } = await supabase.rpc("my_member_churches");
    return churches?.length ? "/comunidade" : "/area";
  } catch {
    return null;
  }
}
