import { Button } from "@/components/ui/button";

export type TabId = "overview" | "campaigns" | "messages" | "templates" | "connections" | "activity";

export function EmptyConnection({ onGo }: { onGo: (tab: TabId) => void }) {
  return <section className="cc-card cc-empty-connection" role="status">
    <h2>Nenhuma conexão ainda</h2>
    <p>Crie uma conexão para começar. Confira o provedor e se o canal é simulado ou real antes de parear e enviar mensagens.</p>
    <Button onClick={() => onGo("connections")}>Ir para Conexões</Button>
  </section>;
}
