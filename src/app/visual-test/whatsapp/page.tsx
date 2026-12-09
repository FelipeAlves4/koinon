import { notFound } from "next/navigation";
import { WhatsAppFixture } from "./fixture";
import "../../area/comunicacao/whatsapp.css";

/** Development-only fixture with synthetic data; no operational read happens here. */
export default function WhatsAppVisualFixture() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main style={{ padding: 20, maxWidth: 960, margin: "0 auto" }}><h1>Comunicação</h1><WhatsAppFixture/></main>;
}
