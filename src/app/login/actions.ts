"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
export async function signIn(form:FormData){
 const email=form.get("email"),password=form.get("password");
 if(typeof email!=="string"||typeof password!=="string"||email.length>254||password.length>1024||!email.includes("@")||!password)redirect("/login?error=credentials");
 const supabase=await createClient();
 const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
 if(error)redirect("/login?error=credentials");
 redirect("/area");
}
export async function signOut(){const supabase=await createClient();await supabase.auth.signOut();redirect("/login")}
