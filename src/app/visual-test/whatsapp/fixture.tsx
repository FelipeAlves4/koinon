"use client";

import { useState } from "react";
import { WhatsAppCenter, type WhatsAppActions } from "@/components/whatsapp-center";
import type { WhatsAppCampaign } from "@/domain/whatsapp";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const campaign: WhatsAppCampaign = {
  id: id(1), name: "Convite de domingo", kind: "template", template_name: "convite_culto", purpose: "eventos",
  author: "gestor@example.invalid", created_at: "2026-12-08T15:00:00Z", cancelled_at: null, eligible: 24, excluded: {},
  statuses: { pendente: 4, aceita: 3, entregue: 11, lida: 5, falhou: 1 }, mocked: true,
};

export function WhatsAppFixture() {
  const [campaigns, setCampaigns] = useState([campaign]);
  const actions: WhatsAppActions = {
    previewCampaign: async () => ({ ok: true, data: { eligible: 2, purpose: "eventos", excluded: { sem_consentimento: 3, descadastrado: 1 }, sample: "Olá, Pessoa! Esperamos você na Comunidade Sintética no domingo." } }),
    previewEvolutionCampaign: async () => ({ ok: true, data: { eligible: 2, purpose: "eventos", excluded: {}, sample: "Olá, Pessoa!" } }),
    createCampaign: async (_org, _key, name) => {
      setCampaigns(list => [{ ...campaign, id: id(2), name, eligible: 2, statuses: { pendente: 2 } }, ...list]);
      return { ok: true, data: id(2) };
    },
    createEvolutionCampaign: async (_org, _channel, _key, name) => {
      setCampaigns(list => [{ ...campaign, id: id(2), name, eligible: 2, statuses: { pendente: 2 } }, ...list]);
      return { ok: true, data: id(2) };
    },
    setEvolutionCampaignPaused: async () => ({ ok: true, data: true }),
    cancelCampaign: async (_org, campaignId) => {
      setCampaigns(list => list.map(item => item.id === campaignId ? { ...item, statuses: { cancelada: item.statuses.pendente } } : item));
      return { ok: true, data: 2 };
    },
    setConnection: async () => ({ ok: true, data: null }),
  };
  return <WhatsAppCenter organizationId={id(7)} actions={actions} campaigns={campaigns} channels={[]}
    connection={{ waba_id: "200000000000001", phone_number_id: "100000000000001", display_phone: "Número de demonstração", verified_name: "Demonstração Salmo23", quality_rating: "GREEN", state: "conectado", mocked: true, paused: false, per_minute_limit: 20, daily_limit: 250, last_check_at: "2026-12-08T14:00:00Z", last_error: null, last_webhook_at: null }}
    templates={[{ id: id(3), name: "convite_culto", language: "pt_BR", category: "marketing", purpose: "eventos", body: "Olá, {{1}}! Esperamos você na {{2}} no {{3}}.", variables: ["primeiro_nome", "igreja", "texto"] }]}
    people={[{ id: id(4), name: "Pessoa Sintética Um", status: "visitante" }, { id: id(5), name: "Pessoa Sintética Dois", status: "membro" }]}
    congregations={[{ id: id(6), name: "Centro" }]}/>;
}
