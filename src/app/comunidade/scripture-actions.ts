"use server";
import {redirect} from "next/navigation";
import {z} from "zod";
import {dailyScriptureEnabled} from "@/lib/scripture";
import {getMemberCommunityContext} from "@/lib/member-community";
import {createClient} from "@/lib/supabase/server";

const uuid=z.uuid();
const positive=z.coerce.number().int().positive().max(32767);

export async function setScriptureFavorite(form:FormData){
 const org=form.get("org"),book=form.get("book"),chapter=form.get("chapter"),verse=form.get("verse"),favorite=form.get("favorite"),returnBook=form.get("returnBook"),returnChapter=form.get("returnChapter"),translationInput=form.get("translation");
 if(typeof org!=="string"||!uuid.safeParse(org).success||!positive.safeParse(book).success||!positive.safeParse(chapter).success||!positive.safeParse(verse).success||!positive.safeParse(returnBook).success||!positive.safeParse(returnChapter).success||typeof translationInput!=="string"||!/^[a-z0-9_-]{2,24}$/.test(translationInput)||!(favorite==="true"||favorite==="false"))redirect("/comunidade/biblia?status=error");
 const context=await getMemberCommunityContext(org);
 if(!context.current)redirect("/comunidade");
 if(!dailyScriptureEnabled())redirect(`/comunidade/biblia?org=${encodeURIComponent(org)}&status=unavailable`);
 const translation=translationInput;
 const client=await createClient();
 const approved=await client.from("scripture_translations").select("code").eq("code",translation).eq("commercial_use_allowed",true).eq("storage_allowed",true).eq("display_allowed",true).eq("clipboard_copy_allowed",true).eq("external_sharing_allowed",true).maybeSingle();
 if(approved.error||!approved.data)redirect(`/comunidade/biblia?org=${encodeURIComponent(org)}&status=unavailable`);
 const {error}=await client.rpc("set_member_scripture_favorite",{
  p_organization_id:org,p_translation_code:translation,p_book_id:Number(book),p_chapter_number:Number(chapter),p_verse_number:Number(verse),p_favorite:favorite==="true",
 });
 redirect(`/comunidade/biblia?org=${encodeURIComponent(org)}&livro=${Number(returnBook)}&capitulo=${Number(returnChapter)}&traducao=${encodeURIComponent(translation)}&status=${error?"error":"saved"}#versiculo-${Number(verse)}`);
}
