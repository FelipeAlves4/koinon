import { Button } from "@/components/ui/button";

export type TabId = "overview" | "campaigns" | "messages" | "templates" | "connections" | "activity";

export function EmptyConnection({ onGo }: { onGo: (tab: TabId) => void }) {
  return <section className="cc-card" role="status">
    <h2>Nenhuma conexão ainda</h2>
    <p>Crie uma conexão para começar. Você pode pareá-la e enviar mensagens de teste com segurança, sem tocar em números reais.</p>
    <Button onClick={() => onGo("connections")}>Ir para Conexões</Button>
  </section>;
}
