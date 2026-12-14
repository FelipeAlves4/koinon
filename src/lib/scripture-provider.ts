import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {scriptureDateHash,type ScriptureProvider,type ScriptureReference,type ScriptureVerse} from "@/lib/scripture";

type CatalogRow = {
  book_id: number;
  chapter_number: number;
  verse_number: number;
  text: string;
  book: { name: string };
  translation: { code: string; display_name: string };
};

function toVerse(row: CatalogRow): ScriptureVerse {
  return {
    book: row.book.name,
    chapter: row.chapter_number,
    verse: row.verse_number,
    text: row.text,
    translation: row.translation.code,
    translationName: row.translation.display_name,
  };
}

/** Reads only the approved catalog through the current authenticated Supabase session. */
export class SupabaseScriptureProvider implements ScriptureProvider {
  constructor(private readonly supabase: SupabaseClient, readonly translationCode: string) {}

  async getDailyVerse(date: string): Promise<ScriptureVerse | null> {
    const { count, error: countError } = await this.supabase
      .from("scripture_verses")
      .select("book_id", { count: "exact", head: true })
      .eq("translation_code", this.translationCode);
    if (countError) throw countError;
    if (!count) return null;

    const offset = scriptureDateHash(date) % count;
    const { data, error } = await this.supabase
      .from("scripture_verses")
      .select("book_id,chapter_number,verse_number,text,book:scripture_books!inner(name),translation:scripture_translations!inner(code,display_name)")
      .eq("translation_code", this.translationCode)
      .order("book_id")
      .order("chapter_number")
      .order("verse_number")
      .range(offset, offset);
    if (error) throw error;
    const row = (data?.[0] ?? null) as unknown as CatalogRow | null;
    return row ? toVerse(row) : null;
  }

  async getReference(reference: ScriptureReference): Promise<ScriptureVerse[]> {
    const { data: books, error: bookError } = await this.supabase
      .from("scripture_books")
      .select("id,name,abbreviation");
    if (bookError) throw bookError;
    const normalized = reference.book.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const book = (books ?? []).find((item) =>
      [item.name, item.abbreviation].some((name) =>
        name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR") === normalized));
    if (!book) return [];

    const { data, error } = await this.supabase
      .from("scripture_verses")
      .select("book_id,chapter_number,verse_number,text,book:scripture_books!inner(name),translation:scripture_translations!inner(code,display_name)")
      .eq("translation_code", this.translationCode)
      .eq("book_id", book.id)
      .eq("chapter_number", reference.chapter)
      .gte("verse_number", reference.firstVerse)
      .lte("verse_number", reference.lastVerse)
      .order("verse_number");
    if (error) throw error;
    return ((data ?? []) as unknown as CatalogRow[]).map(toVerse);
  }
}

