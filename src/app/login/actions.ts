"use server";
import { redirect } from "next/navigation";
import { login,logout } from "@/lib/pilot-auth";
export async function signIn(form:FormData){
 const email=form.get("email"),password=form.get("password");
 if(typeof email!=="string"||typeof password!=="string"||email.length>254||password.length>1024||!email.includes("@")||!password)redirect("/login?error=credentials");
 if(!await login(email.trim(),password))redirect("/login?error=credentials");
 redirect("/area");
}
export async function signOut(){await logout();redirect("/login")}
