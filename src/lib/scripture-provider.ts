import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {scriptureDateHash,type ScriptureBook,type ScriptureFavorite,type ScriptureLibraryProvider,type ScriptureReference,type ScriptureVerse} from "@/lib/scripture";

type CatalogRow = {
  book_id: number;
  chapter_number: number;
  verse_number: number;
  text: string;
  book: { name: string };
  translation: { code: string; display_name: string; attribution_text: string; attribution_url: string };
};

function toVerse(row: CatalogRow): ScriptureVerse {
  return {
    bookId: row.book_id,
    book: row.book.name,
    chapter: row.chapter_number,
    verse: row.verse_number,
    text: row.text,
    translation: row.translation.code,
    translationName: row.translation.display_name,
    attributionText: row.translation.attribution_text,
    attributionUrl: row.translation.attribution_url,
  };
}

/** Reads only the approved catalog through the current authenticated Supabase session. */
export class SupabaseScriptureProvider implements ScriptureLibraryProvider {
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
      .select("book_id,chapter_number,verse_number,text,book:scripture_books!inner(name),translation:scripture_translations!inner(code,display_name,attribution_text,attribution_url)")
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
      .select("book_id,chapter_number,verse_number,text,book:scripture_books!inner(name),translation:scripture_translations!inner(code,display_name,attribution_text,attribution_url)")
      .eq("translation_code", this.translationCode)
      .eq("book_id", book.id)
      .eq("chapter_number", reference.chapter)
      .gte("verse_number", reference.firstVerse)
      .lte("verse_number", reference.lastVerse)
      .order("verse_number");
    if (error) throw error;
    return ((data ?? []) as unknown as CatalogRow[]).map(toVerse);
  }

  async getBooks(): Promise<ScriptureBook[]> {
    const {data,error}=await this.supabase.from("scripture_books").select("id,name,abbreviation,testament,sort_order").order("sort_order");
    if(error)throw error;
    return (data??[]).map(row=>({id:row.id,name:row.name,abbreviation:row.abbreviation,testament:row.testament,sortOrder:row.sort_order})) as ScriptureBook[];
  }

  async getChapters(bookId:number):Promise<number[]> {
    const {data,error}=await this.supabase.from("scripture_chapters").select("chapter_number").eq("book_id",bookId).order("chapter_number");
    if(error)throw error;
    return (data??[]).map(row=>row.chapter_number as number);
  }

  async getChapter(bookId:number,chapter:number):Promise<ScriptureVerse[]> {
    const {data,error}=await this.supabase.from("scripture_verses")
      .select("book_id,chapter_number,verse_number,text,book:scripture_books!inner(name),translation:scripture_translations!inner(code,display_name,attribution_text,attribution_url)")
      .eq("translation_code",this.translationCode).eq("book_id",bookId).eq("chapter_number",chapter).order("verse_number");
    if(error)throw error;
    return ((data??[]) as unknown as CatalogRow[]).map(toVerse);
  }

  async getFavorites(organizationId:string):Promise<ScriptureFavorite[]> {
    const {data,error}=await this.supabase.from("member_scripture_favorites")
      .select("book_id,chapter_number,verse_number,verse:scripture_verses!inner(text,book:scripture_books!inner(name),translation:scripture_translations!inner(display_name,attribution_text,attribution_url))")
      .eq("organization_id",organizationId).eq("translation_code",this.translationCode).order("created_at",{ascending:false});
    if(error)throw error;
    return (data??[]).map((item)=>{
      const verse=item.verse as unknown as {text:string;book:{name:string};translation:{display_name:string;attribution_text:string;attribution_url:string}};
      return {bookId:item.book_id,chapter:item.chapter_number,verse:item.verse_number,book:verse.book.name,text:verse.text,translationName:verse.translation.display_name,attributionText:verse.translation.attribution_text,attributionUrl:verse.translation.attribution_url};
    });
  }
}

