import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import { CentralFixture } from "../central/fixture";
import "../../area/comunicacao/central/central.css";
import "../../area/comunicacao/whatsapp.css";

const organization = { id: "00000000-0000-4000-8000-000000000001", name: "Comunidade Exemplo" };

/** Development-only, in-memory API and synthetic records. */
export default async function CommunicationFixture({searchParams}: {searchParams: Promise<{state?: string}>}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const {state} = await searchParams;
  return <AreaShellClient module="comunicacao" organization={organization} organizations={[organization]} userEmail="gestor@exemplo.invalid" canAdminister={false}>
    <CentralFixture seeded state={state}/>
  </AreaShellClient>;
}
