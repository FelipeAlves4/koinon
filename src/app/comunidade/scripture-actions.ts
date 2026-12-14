"use server";
import {redirect} from "next/navigation";
import {z} from "zod";
import {dailyScriptureEnabled} from "@/lib/scripture";
import {getMemberCommunityContext} from "@/lib/member-community";
import {createClient} from "@/lib/supabase/server";

const uuid=z.uuid();
const positive=z.coerce.number().int().positive().max(32767);

export async function setScriptureFavorite(form:FormData){
 const org=form.get("org"),book=form.get("book"),chapter=form.get("chapter"),verse=form.get("verse"),favorite=form.get("favorite"),returnBook=form.get("returnBook"),returnChapter=form.get("returnChapter");
 if(typeof org!=="string"||!uuid.safeParse(org).success||!positive.safeParse(book).success||!positive.safeParse(chapter).success||!positive.safeParse(verse).success||!positive.safeParse(returnBook).success||!positive.safeParse(returnChapter).success||!(favorite==="true"||favorite==="false"))redirect("/comunidade/biblia?status=error");
 const context=await getMemberCommunityContext(org);
 if(!context.current)redirect("/comunidade");
 if(!dailyScriptureEnabled())redirect(`/comunidade/biblia?org=${encodeURIComponent(org)}&status=unavailable`);
 const translation=process.env.SCRIPTURE_TRANSLATION_CODE!;
 const licenseRecord=process.env.SCRIPTURE_LICENSE_RECORD_ID!;
 const client=await createClient();
 const approved=await client.from("scripture_translations").select("code").eq("code",translation).eq("license_record_id",licenseRecord).maybeSingle();
 if(approved.error||!approved.data)redirect(`/comunidade/biblia?org=${encodeURIComponent(org)}&status=unavailable`);
 const {error}=await client.rpc("set_member_scripture_favorite",{
  p_organization_id:org,p_translation_code:translation,p_book_id:Number(book),p_chapter_number:Number(chapter),p_verse_number:Number(verse),p_favorite:favorite==="true",
 });
 redirect(`/comunidade/biblia?org=${encodeURIComponent(org)}&livro=${Number(returnBook)}&capitulo=${Number(returnChapter)}&status=${error?"error":"saved"}#versiculo-${Number(verse)}`);
}
