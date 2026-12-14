import { redirect } from "next/navigation";

/** Preserve bookmarked links while Communication becomes the canonical route. */
export default async function CommunicationCenterRedirect({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams;
  redirect(org ? `/area/comunicacao?org=${encodeURIComponent(org)}` : "/area/comunicacao");
}
