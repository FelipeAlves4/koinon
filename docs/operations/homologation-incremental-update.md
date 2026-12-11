# Atualização incremental da homologação (koinon-hml) · WA 02

Vale só para o ambiente **koinon-hml**. Não toca na produção, no Tailscale, em credenciais, volumes ou no banco além das migrations pendentes. Não repete seed nem recria o banco. Firebase e WhatsApp real continuam desabilitados: a homologação segue em **Mock** (nenhuma variável muda; os perfis opcionais `wa-lab` e `wa-meta` **não** são ligados por esta atualização).

**Alvo aprovado: `36011203656dcf22d8ad1bbfa1877516a56d36d1`** (branch `launch/px-06-stabilization`). Aprovado pelos oito jobs dos dois workflows: homologação [run 48783944675](https://github.com/FelipeAlves4/koinon/actions/runs/48783944675) (validate e update, direct e sudo) e Koinon CI no mesmo commit.

**Base instalada hoje: confirme na VPS (seção 2).** Dois casos aceitos:

| Instalado | Migrations pendentes ao subir o alvo |
| --- | --- |
| `b243c41292ca609c5ad800ed1b54e4c2e55aa4ee` (PX 06 ainda não instalada) | **4**: `20261217120000_px06_platform_membership_by_email`, `20261217130000_px06_people_phone_connect`, `20261217140000_px06_automation_remove`, `20261219120000_whatsapp_cloud_channel` |
| `682d04ed3e9728bdbeaa608bc19ce7b36999480b` (PX 06 já instalada) | **1**: `20261219120000_whatsapp_cloud_channel` |

Qualquer outro HEAD: **pare** (o importador recusa).

## 0. O que a atualização faz (e o que não faz)

| Item | Comportamento |
| --- | --- |
| Migrations | `up.sh` registra cada migration em `hml_ops.state` (`migration:<arquivo>`) e aplica **somente as que ainda não constam**, cada uma em transação única. Todas são aditivas (a da WA 02 só cria funções do gateway; nenhuma tabela nova, nenhum dado alterado) |
| Seed | `seed:base` e `seed:church` já constam: **não** são repetidos |
| Segredos | `init.sh` só roda se `HML_DB_PASSWORD` estiver vazio: **não** roda. `hml.env` e `contas-de-teste.txt` ficam intactos |
| Volumes / banco | Volumes não são recriados nem apagados. `down.sh` **sem** `--purge` só para a pilha antes do build |
| Imagens | Só `koinon-hml/backend` (api) e `koinon-hml/frontend` (web) da nova versão são construídas; `db`, `auth`, `rest` e `edge` não mudam. As imagens da versão anterior continuam no Docker (reversão sem build) |
| Provedor WhatsApp | Continua `mock`. Sem `wa-meta.env` o overlay da Meta nunca é carregado; `up.sh`, `down.sh` e o preflight recusam `HML_WA_META`/`HML_WA_LAB` herdados |
| Produção | `up.sh` confere a saúde antes e depois; esta rotina registra também antes/depois por conta própria |

Provado em ambiente descartável (job `update` de `.github/workflows/homologation-validation.yml`, caminhos Docker direto **e** via sudo com umask 077): instala a base, cria dados (incluindo Mock e histórico pela interface), faz backup, atualiza com o `up.sh` real, compara a impressão digital de todas as tabelas e reverte pelo backup. Evidências no artefato `homologation-update-evidence-*` do run acima.

## 1. No seu computador (PowerShell)

Troque `<VPS>` por `usuario@endereço` (dado privado, só no seu terminal) e `$BASE` pelo HEAD que a VPS informou na seção 2 (um dos dois SHAs da tabela). Qualquer verificação que falhar interrompe com `throw`.

```powershell
$ErrorActionPreference = "Stop"
$VPS  = "<VPS>"
$BASE = "<SHA completo informado pela VPS>"     # b243c41292ca609c5ad800ed1b54e4c2e55aa4ee ou 682d04ed3e9728bdbeaa608bc19ce7b36999480b
$ALVO = "36011203656dcf22d8ad1bbfa1877516a56d36d1"
$REF  = "wa02-hml-3601120"
$B    = "$env:TEMP\koinon-wa02.bundle"
if ($BASE -notmatch '^(b243c41292ca609c5ad800ed1b54e4c2e55aa4ee|682d04ed3e9728bdbeaa608bc19ce7b36999480b)$') { throw "base não aceita" }
cd "C:\Users\Usuário\OneDrive\Área de Trabalho\Koinon"
git fetch origin launch/px-06-stabilization
git cat-file -e "$ALVO^{commit}"; if ($LASTEXITCODE) { throw "o alvo não existe localmente" }
git merge-base --is-ancestor $ALVO origin/launch/px-06-stabilization; if ($LASTEXITCODE) { throw "o alvo não está na branch publicada" }
git merge-base --is-ancestor $BASE $ALVO; if ($LASTEXITCODE) { throw "a base não é ancestral do alvo" }
if (git branch --all --contains $ALVO | Select-String "aud-02") { throw "o alvo contém a linhagem privada aud-02" }
git tag $REF $ALVO                       # referência nomeada (falha se já existir)
if ((git rev-parse "$REF^{commit}") -ne $ALVO) { throw "a referência não aponta para o alvo" }
git bundle create $B "$BASE..refs/tags/$REF"
git bundle verify $B; if ($LASTEXITCODE) { throw "bundle inválido" }
git bundle list-heads $B                 # deve listar refs/tags/wa02-hml-3601120
$H = (Get-FileHash $B -Algorithm SHA256).Hash.ToLower(); $H
ssh $VPS "install -d -m 700 /opt/koinon-hml/incoming"
scp $B "${VPS}:/opt/koinon-hml/incoming/koinon-wa02.bundle"
scp deploy/homologation/import-bundle.sh "${VPS}:/opt/koinon-hml/incoming/import-bundle.sh"
```

O bundle contém só os commits da base ao alvo. Guarde o valor de `$H`: é o SHA-256 que a VPS confere.

## 2. Na VPS (SSH interativo: o sudo pede a senha só para o Docker)

```powershell
ssh -t $VPS
```

Dentro da sessão (bash), como o usuário operador (nunca root):

```bash
set -u
ALVO=36011203656dcf22d8ad1bbfa1877516a56d36d1
APP=/opt/koinon-hml/app
cd /opt/koinon-hml/incoming
git -C $APP status --porcelain | wc -l                      # esperado: 0
BASE=$(git -C $APP rev-parse HEAD); echo "$BASE"            # deve ser um dos dois SHAs da tabela; use-o em $BASE no PowerShell (seção 1)
df -h /opt /var/lib                                         # precisa de folga para o backup (≥ 2× o tamanho do banco) e 2 imagens novas
```

Se `$BASE` ainda não foi usado na seção 1, volte, ajuste `$BASE` e gere o bundle antes de seguir.

### 2.1 Antes: saúde da produção e estado da homologação (somente leitura)

```bash
mkdir -p ~/hml-update && cd $APP
bash deploy/homologation/status.sh --smoke 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tee ~/hml-update/antes.txt
sha256sum /opt/koinon-hml/config/hml.env /opt/koinon-hml/config/contas-de-teste.txt | awk '{print $1}' > ~/hml-update/segredos.sha
tailscale serve status 2>&1 | tee ~/hml-update/tailscale-antes.txt    # só leitura; se pedir sudo, use "sudo tailscale serve status"
df -h /opt /var/lib | tee -a ~/hml-update/antes.txt
```

Confirme que a seção "produção" do `antes.txt` mostra todos saudáveis. Se não, **pare**.

### 2.2 Trazer o commit (não muda nada em execução)

O script confere SHA-256, base, bundle (`git bundle verify`), referência nomeada e SHA completo aprovado; qualquer divergência aborta antes do checkout.

```bash
bash /opt/koinon-hml/incoming/import-bundle.sh /opt/koinon-hml/incoming/koinon-wa02.bundle "<H colado do seu computador>" wa02-hml-3601120 "$ALVO" "$BASE"
git -C $APP status --porcelain | wc -l                     # esperado: 0
git -C $APP rev-parse HEAD                                 # esperado: o ALVO
```

### 2.3 Backup e prova de restauração (obrigatórios antes do up.sh)

```bash
cd $APP
bash deploy/homologation/backup.sh pre-wa02
bash deploy/homologation/restore-check.sh pre-wa02
```

O backup fica em `/opt/koinon-hml/backups/pre-wa02` (700/600; contém segredos do operador: não copie para fora da VPS sem criptografar). O rótulo nunca sobrescreve backup existente. `restore-check.sh` restaura num banco temporário, compara a impressão digital de todas as tabelas com a do backup e apaga o temporário. Só continue com `restauração verificada`.

### 2.4 Atualizar

O preflight de build da VPS exige a pilha parada. `down.sh` **sem** `--purge` remove só contêineres e redes: os **volumes (dados) ficam**. A homologação fica fora do ar durante o build (alguns minutos); a produção não é afetada.

```bash
cd $APP
bash deploy/homologation/down.sh
bash deploy/homologation/up.sh 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tee ~/hml-update/up.txt
```

Esperado no log: `Preflight (build) aprovado`, build de `api` e de `web`, `aplicando` apenas as migrations pendentes da tabela (4 ou 1; nenhuma outra), nenhuma linha de seed/`segredos gerados`, `Preflight (run) aprovado`, `produção continua saudável`.

### 2.5 Depois: smoke e comparações

```bash
bash deploy/homologation/status.sh --smoke 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tee ~/hml-update/depois.txt
sha256sum /opt/koinon-hml/config/hml.env /opt/koinon-hml/config/contas-de-teste.txt | awk '{print $1}' | diff - ~/hml-update/segredos.sha && echo "credenciais idênticas"
tailscale serve status 2>&1 | diff - ~/hml-update/tailscale-antes.txt && echo "Tailscale idêntico"
sed -n 's/^aplicando //p' ~/hml-update/up.txt
docker ps --format '{{.Names}}' | grep -E 'meta-in|meta-out|wa-gw' || echo "nenhum perfil WhatsApp opcional ligado (esperado)"
```

Confirme também que o provedor da api é Mock (`docker exec "$(docker ps -qf name=koinon-hml-api)" printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER` → `mock`). Depois, faça a **validação humana** (seção 4).

### 2.6 Opcional, depois de validar: preparar o `wa-meta` (não liga nada)

O primeiro envio real tem roteiro próprio: `docs/operations/wa02-meta-cloud-demo.md`. Esta atualização só deixa os arquivos no checkout. Nada do `wa-meta` roda até você criar o `wa-meta.env` (modo 600) e executar `wa-meta.sh on`.

## 3. Reversão (se algo falhar)

Antes de qualquer reversão, guarde `~/hml-update/*.txt`. O banco atual é preservado, não apagado.

```bash
cd $APP
echo koinon-hml | bash deploy/homologation/restore.sh pre-wa02      # restaura o backup; o banco atual vira postgres_before_restore_pre_wa02
git checkout --detach "$BASE"                                        # a base anotada na seção 2
bash deploy/homologation/up.sh --no-build                            # usa as imagens antigas; as migrations voltam a constar como pendentes
bash deploy/homologation/status.sh --smoke
```

Se `wa-meta.sh on` já tiver sido usado, rode antes `bash deploy/homologation/wa-meta.sh off`. A migration da WA 02 é aditiva: se quiser só remover as funções sem restaurar, volte ao Mock e use `drop function koinon_whatsapp.channel_cloud_*` (ver `wa02-meta-cloud-demo.md`).

## 4. Validação humana

Origem privada da homologação (Tailscale), dados sintéticos apenas.

1. **Administrador global** (`admin@koinon.invalid`): o login cai em `/platform` (não em `/area`). Em *Acessos*, vincule por **e-mail** a conta `colleague-alpha@koinon.invalid` à igreja Alfa como colaborador (sem UUID). Teste e-mail inexistente, o próprio administrador e campo vazio: a mensagem aparece no formulário, sem tela de erro, e o e-mail digitado permanece. Veja a auditoria em português.
2. **Gestor** (`manager-alpha@koinon.invalid`): login cai em `/area`. No **Connect**: `Cadastre Teste Telefone como visitante` → escolha a congregação pelos botões → responda um telefone `(11) 95555-4444` → confirme; repita sem telefone (botão "Sem telefone") e veja o aviso. Na ficha de quem ficou sem telefone, "Comunicação" mostra **por que não está apta**; edite o cadastro, informe o telefone e autorize os consentimentos: passa a aparecer na **Central** (finalidade escolhida, modo Mock).
3. **Automações**: crie uma automação nova e exclua (some); em uma com histórico de envios simulados, remova (vai para arquivadas, histórico mantido). Pendentes são canceladas.
4. **Colaborador** (`colleague-alpha@koinon.invalid`): menu só com Visão geral e Cuidado; ao digitar `/area/pessoas` a página recusa.
5. **Cuidado**: em um cartão, "Concluir acompanhamento" pede confirmação e move para Integrado.
6. **Central Mock** (WA 02): a Central continua mostrando "WhatsApp simulado"; conexão, pareamento simulado, envio e recebimento simulados e o histórico anteriores continuam. Não deve aparecer o aviso "API oficial da Meta" nem o seletor Modelo/Texto livre.

Em 320, 390, 768 px e desktop, abra Connect, ficha da pessoa e Automações; não deve haver rolagem horizontal.

## 5. Pendência de integração: colisão de numeração de migration (PX 06 × ME 01)

A migration `20261217120000_px06_platform_membership_by_email.sql` (PX 06) tem o mesmo prefixo de versão `20261217120000` da migration da **ME 01** desenvolvida pelo Codex. Registrado como pendência; **nenhuma branch do Codex foi alterada e nenhuma migration já aplicada foi renumerada**.

- Impacto: o `up.sh` registra por **nome de arquivo** (não há conflito local); o Supabase CLI/`db push` e o `supabase_migrations` identificam por **versão** (prefixo), então duas migrations com a mesma versão colidem quando as duas linhagens forem integradas.
- Regra para a integração (decisão do responsável): a migration que ainda **não** estiver aplicada em nenhum ambiente é a que se renumera (`git mv` para um prefixo livre e posterior). Depois desta atualização, a da PX 06 passa a constar como aplicada na homologação: se a da ME 01 ainda não estiver, renumera-se a da ME 01; se as duas estiverem, é preciso uma migration de reconciliação decidida caso a caso. Verificado em leitura (ref remota `feature/member-experience-01`, sem alterá-la): ela contém `20261217120000_member_experience_01.sql` (colide com o prefixo `20261217120000` da PX 06) e `20261218120000_member_experience_02.sql`. Não se sabe se a ME 01 já foi aplicada em algum ambiente: o responsável deve confirmar antes de decidir qual lado renumera.
- Impede merge conjunto até ser resolvido. Verificar com `ls supabase/migrations | cut -c1-14 | sort | uniq -d` (deve ficar vazio).
