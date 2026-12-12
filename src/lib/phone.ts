/**
 * The single phone rule for People, Connect and public forms. It mirrors the database rule used by the
 * eligibility check (`koinon_private.is_valid_contact_phone`): E.164, and for +55 a DDD plus 8 or 9 digits.
 * Phone is always optional; this only decides whether a value that WAS typed is usable.
 */
export type PhoneResult = { ok: true; phone: string } | { ok: false; message: string };

const BR_FULL = /^55[1-9][0-9][0-9]{8,9}$/;
const E164 = /^[1-9][0-9]{7,14}$/;
export const PHONE_HELP = "Com DDD, por exemplo (11) 99999-9999 ou +55 11 99999-9999.";
const INVALID = "Telefone inválido. Informe com DDD, por exemplo (11) 99999-9999.";

export function normalizePhone(input: string): PhoneResult {
  const typed = input.trim();
  if (!typed) return { ok: false, message: "Informe o telefone." };
  if (!/^\+?[\d\s().-]+$/.test(typed) || typed.indexOf("+") > 0) return { ok: false, message: INVALID };
  const digits = typed.replace(/\D/g, "");
  let full: string;
  if (typed.startsWith("+")) full = digits;
  else {
    const national = digits.replace(/^0(?=[1-9])/, "");          // trunk prefix before the DDD: 011 9…
    if (BR_FULL.test(national)) full = national;                   // 55 + DDD + number typed without "+"
    else if (national.length === 10 || national.length === 11) full = `55${national}`;
    else return { ok: false, message: INVALID };
  }
  if (!E164.test(full)) return { ok: false, message: INVALID };
  if (full.startsWith("55") && !BR_FULL.test(full)) return { ok: false, message: "Telefone brasileiro inválido. Use DDD e 8 ou 9 dígitos." };
  return { ok: true, phone: `+${full}` };
}

/** Optional field: empty is fine (null), a typed value must be valid. */
export function optionalPhone(input: string | null | undefined): { ok: true; phone: string | null } | { ok: false; message: string } {
  const typed = (input ?? "").trim();
  if (!typed) return { ok: true, phone: null };
  const result = normalizePhone(typed);
  return result.ok ? { ok: true, phone: result.phone } : result;
}

/** Same rule on an already-normalized value, used where the format is expected to be final. */
export function isContactPhone(value: string | null | undefined): boolean {
  return typeof value === "string" && /^\+[1-9][0-9]{7,14}$/.test(value) && (!value.startsWith("+55") || BR_FULL.test(value.slice(1)));
}
