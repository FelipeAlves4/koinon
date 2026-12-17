import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export type TabId = "overview" | "campaigns" | "messages" | "templates" | "connections" | "activity";

export function EmptyConnection({ onGo }: { onGo: (tab: TabId) => void }) {
  return <section className="cc-card" role="status">
    <EmptyState level={2} title="Nenhuma conexão ainda" body="Conecte o WhatsApp da igreja para começar a enviar mensagens."><Button onClick={() => onGo("connections")}>Ir para Conexões</Button></EmptyState>
  </section>;
}
