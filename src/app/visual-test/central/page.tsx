import { notFound } from "next/navigation";
import { CentralFixture } from "./fixture";
import "../../area/comunicacao/central/central.css";
import "../../area/comunicacao/whatsapp.css";

/** Development-only fixture: in-memory fake API, synthetic data, no backend and no network. */
export default function CentralVisualFixture() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main style={{ padding: 20, maxWidth: 960, margin: "0 auto" }}><h1>Comunicação · Central</h1><CentralFixture/></main>;
}
