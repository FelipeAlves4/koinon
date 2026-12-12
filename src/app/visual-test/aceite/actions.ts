"use server";
import { notFound, redirect } from "next/navigation";
import { missingConfirmations } from "@/lib/legal/pending";
import { previewDocuments } from "./fixture";

/** Prévia: valida as marcações como a ação real, mas NÃO registra nada, não toca o banco nem a sessão. */
export async function previewAccept(form: FormData) {
  if (process.env.NODE_ENV !== "development") notFound();
  redirect(missingConfirmations(previewDocuments(), form).length ? "/visual-test/aceite?error=required" : "/visual-test/aceite?done=1");
}

export async function previewSignOut() {
  if (process.env.NODE_ENV !== "development") notFound();
  redirect("/visual-test/aceite?signedout=1");
}
