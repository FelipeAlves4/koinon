import { handleCenter } from "@/lib/whatsapp-center-bff";
import { connection } from "next/server";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ organizationId: string; path?: string[] }> };

export async function GET(request: Request, context: Context) {
  await connection();
  return handleCenter(request, context);
}

export async function POST(request: Request, context: Context) {
  await connection();
  return handleCenter(request, context);
}
