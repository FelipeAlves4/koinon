# Egress restrito para o piloto WA-LAB

Este overlay é apenas uma configuração candidata para revisão. Não faz parte dos comandos operacionais padrão e não foi ativado na VPS.

## Limites

- A Evolution perde a rota Docker direta para `evolution_egress`; sai somente pelo proxy HTTP CONNECT.
- O proxy está em uma rede interna compartilhada apenas com a Evolution e na rede externa de egress. PostgreSQL e Redis permanecem somente em `evolution_private`; o proxy não participa dessa rede.
- Não há `ports` publicados. O gateway WA-LAB segue na rede privada existente.
- Squid aceita exclusivamente `CONNECT` para porta 443 e os domínios `.whatsapp.net` e `web.whatsapp.com`; todo o restante é negado. TLS não é terminado pelo proxy.
- Imagem Canonical Squid 7.2/Ubuntu 26.04 fixada por digest. Revisar proveniência, advisories e arquitetura antes de ativar.

O escopo DNS/hosts precisa ser confirmado com uma conexão de homologação controlada antes do piloto. O filtro é deliberadamente fail-closed e pode impedir o pareamento caso a Evolution/Baileys necessite de outro hostname. Não adicionar domínios por tentativa sem revisar tráfego/necessidade.

A orientação de rede do WhatsApp Web está no [Help Center do WhatsApp](https://faq.whatsapp.com/852892549070029/?cms_platform=web&helpref=hc_fnav). Essa configuração não concede autorização de campanha. Antes de qualquer envio piloto, mantenha RLS, consentimento e allowlist existentes, autorize apenas a organização do Rodrigo e um destinatário permitido nos controles existentes e mantenha o disparo em massa desabilitado. Se os controles atuais não permitirem esse escopo estreito, o envio real permanece bloqueado; não compense isso no proxy.

## Revisão e ativação (após aprovação)

1. Confirmar `docker compose version` com suporte a `!override` (Compose 2.24 ou superior), nome exato da rede WA-LAB e imagem/digest aprovados.
2. Copiar `squid.conf` para o diretório operacional da Evolution de homologação; garantir que seja somente leitura e que não contenha credenciais.
3. Configurar `HML_WA_LAB_NETWORK` no arquivo operacional protegido (modo 600); nunca colocar segredos no checkout.
4. Renderizar sem imprimir o Compose e revisar a política antes de criar/recriar serviços:

   ```bash
   docker compose -p salmo23-evolution-hml \
     --env-file /etc/salmo23/evolution/homologation.env \
     --env-file /etc/salmo23/evolution/pilot-egress.env \
     -f deploy/evolution/compose.yaml \
     -f deploy/evolution/compose.homologation-isolated.yaml \
     -f deploy/evolution/compose.homologation-egress.yaml \
     config --quiet
   ```

5. Ativação aprovada, sem build e sem apagar volumes:

   ```bash
   docker compose -p salmo23-evolution-hml \
     --env-file /etc/salmo23/evolution/homologation.env \
     --env-file /etc/salmo23/evolution/pilot-egress.env \
     -f deploy/evolution/compose.yaml \
     -f deploy/evolution/compose.homologation-isolated.yaml \
     -f deploy/evolution/compose.homologation-egress.yaml \
     up -d --no-build --no-deps --wait wa-egress-proxy evolution
   ```

6. Verificar `docker inspect` para confirmar que a Evolution está somente em `evolution_private`, `evolution_proxy` e `wa_lab`, o proxy somente em `evolution_proxy` e `evolution_egress`, e nenhum serviço tem porta publicada. Testar DNS e HTTPS pela instância de homologação antes de permitir pareamento. Não tocar em produção.

## Rollback

Recriar somente a Evolution com o baseline versionado sem egress, mantendo o gateway WA-LAB, então remover o proxy:

```bash
docker compose -p salmo23-evolution-hml \
  --env-file /etc/salmo23/evolution/homologation.env \
  --env-file /etc/salmo23/evolution/pilot-egress.env \
  -f deploy/evolution/compose.yaml \
  -f deploy/evolution/compose.homologation-isolated.yaml \
  up -d --no-build --no-deps --force-recreate evolution
docker compose -p salmo23-evolution-hml \
  --env-file /etc/salmo23/evolution/homologation.env \
  --env-file /etc/salmo23/evolution/pilot-egress.env \
  -f deploy/evolution/compose.yaml \
  -f deploy/evolution/compose.homologation-isolated.yaml \
  -f deploy/evolution/compose.homologation-egress.yaml \
  rm --stop --force wa-egress-proxy
```

Não usar `down --volumes`, `volume rm` ou `prune`. O rollback devolve a Evolution à rede/variáveis originais; a política de firewall existente deve continuar bloqueando egress direto.
