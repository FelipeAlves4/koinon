# Open Scripture — fonte, licença e execução

## Fonte selecionada

**Bíblia Livre (BLIVRE), edição eBible.org `porbr2018`, versão de fevereiro de 2018, pacote USFM listado em 28 de novembro de 2026.** A ficha específica do produto e o `copr.htm` dentro do pacote apontam copyright © 2018 Diego Santos, Mario Sérgio e Marco Teles e Creative Commons Atribuição 3.0 Brasil (CC BY 3.0 BR). A licença permite copiar, armazenar, exibir, adaptar, usar comercialmente e redistribuir, condicionada à atribuição, link da licença e ausência de restrições adicionais. O Salmo23 preserva as palavras e pontuação; somente remove marcadores estruturais USFM e notas de rodapé editoriais.

A página PDF gerada em eBible.org apresenta uma referência a CC BY 4.0 para BLIVRE. O pacote USFM fixado, o `copr.htm` que acompanha exatamente esse pacote, a página de direitos da edição e o arquivo `LICENCA.md` dos autores apontam CC BY 3.0 BR. Como ambas permitem uso comercial e atribuição, a integração fixa e registra a declaração de licença embutida no pacote USFM utilizado, sem misturar arquivos de edições ou versões diferentes.

### Crédito exigido na interface

> Bíblia Livre (BLIVRE), Copyright © 2018 Diego Santos, Mario Sérgio e Marco Teles — fevereiro de 2018. Fonte: https://www.ebible.org/porbr2018/. Licença Creative Commons Atribuição 3.0 Brasil (CC BY 3.0 BR): https://creativecommons.org/licenses/by/3.0/br/.

O leitor mostra o crédito e liga à página de origem/licença. O botão de copiar e o compartilhamento nativo incluem o texto da atribuição. O crédito não sugere endosso dos autores ao Salmo23. O texto não é editado nem reescrito.

### Referências de licença e origem

- [Ficha eBible.org da Bíblia Livre (porbr2018)](https://www.ebible.org/details.php?id=porbr2018) — identificação da edição, autores, formatos, versão de 2018 e licença declarada na página do produto.
- [Aviso de direitos da edição](https://www.ebible.org/porbr2018/copyright.htm) — CC BY 3.0 Brasil e crédito exigido.
- [Pacote USFM selecionado](https://www.ebible.org/Scriptures/porbr2018_usfm.zip) — fonte fixa pelo SHA-256 `806c23cea78938186e131c3b6b42e94fedc7c75c86f211dfcff4f5f58ff4f1c4`.
- [CC BY 3.0 Brasil — termos oficiais](https://creativecommons.org/licenses/by/3.0/br/) — usos comerciais, atribuição e ausência de restrições adicionais.
- [Repositório dos autores](https://github.com/blivre/BibliaLivre) — o repositório do texto tem licença própria separada da licença do código.
- [Política de direitos do eBible.org](https://ebible.org/legal.php) — cada tradução tem seu aviso; a licença não é uniforme para todos os textos do site.
- [Open.Bible: Biblica Open Nova Bíblia Viva (2007)](https://open.bible/bibles/biblica-open-nova-b%C3%ADblia-viva-2007) — alternativa portuguesa licenciada CC BY-SA 4.0; permite uso comercial condicionado a ShareAlike, por isso não foi selecionada para este catálogo.

A Bíblia Livre não deve ser confundida com NVI, ARA, ARC, NAA ou NTLH. O código do importer continua aceitando registros futuros dessas traduções somente quando houver licença e prova compatíveis. O parser SQL Bible Edge/NVI foi preservado; não há texto NVI no banco, repositório ou screenshots.

## Integridade verificada

Importação estrutural do pacote fixado, sem exibir ou registrar versículos em logs:

- 2 testamentos, 66 livros e 1.189 capítulos;
- 31.100 versículos com texto, únicos por tradução e referência;
- dois números ausentes declarados pela edição: Marcos 5:19 e Atos 28:29; não foram preenchidos nem sintetizados;
- Salmos 23 contém os seis versículos esperados;
- SHA-256 do pacote USFM: `806c23cea78938186e131c3b6b42e94fedc7c75c86f211dfcff4f5f58ff4f1c4`;
- SHA-256 do aviso `copr.htm` do mesmo pacote: `d46e3c0d979746e4c62be69bf5f70caf18cffff63d52a8535ecb196404c8ebc9`.

O pacote não é commitado ao Git. O manifesto público de licença e contagens está em [blivre-porbr2018.json](licenses/blivre-porbr2018.json); o texto não é incluído nesta branch.

## Importador independente

`scripts/import_scripture_seed.py` aceita USFM em ZIP e o formato SQL restrito usado pelo candidato Bible Edge. A tradução é um parâmetro do registro de licença, não uma regra fixa NVI. O parser valida formato UTF-8, 66 livros, contagem e unicidade de capítulos/versículos, referências ausentes conhecidas, caracteres PostgreSQL, SHA-256 da fonte e do aviso. Ele preserva texto Unicode, remove somente marcadores de formatação USFM e notas de rodapé editoriais, escapa SQL e usa upserts dentro de uma única transação `psql --single-transaction`. Dry-run é padrão; `--apply` precisa de `DATABASE_URL` e `psql`; ativação exige também `--activate`.

### Dry-run local

No PowerShell, obtenha o pacote oficial, confirme o hash, extraia somente o aviso de direitos e valide o catálogo:

```powershell
$source = Join-Path $env:TEMP 'porbr2018_usfm.zip'
$proof = Join-Path $env:TEMP 'porbr2018_copr.htm'
Invoke-WebRequest 'https://www.ebible.org/Scriptures/porbr2018_usfm.zip' -OutFile $source
if ((Get-FileHash $source -Algorithm SHA256).Hash.ToLower() -ne '806c23cea78938186e131c3b6b42e94fedc7c75c86f211dfcff4f5f58ff4f1c4') { throw 'Checksum mismatch' }
@'
import zipfile,sys
with zipfile.ZipFile(sys.argv[1]) as z: open(sys.argv[2], 'wb').write(z.read('copr.htm'))
'@ | py -3.12 - $source $proof
py -3.12 scripts/import_scripture_seed.py $source --format usfm-zip `
  --license-record docs/scripture/licenses/blivre-porbr2018.json --license-proof $proof
```

Saída esperada: `Validated 66 books, 1189 chapters and 31100 verses... Dry run only; database unchanged.` O importador nunca imprime o texto bíblico.

### Homologação

1. Aplicar a migration versionada por meio do fluxo normal e autorizado de homologação; esta entrega não aplica migration remota.
2. No banco descartável da homologação, repetir o download e conferir os hashes do pacote e de `copr.htm` antes de `--apply --activate`.
3. Importar usando exclusivamente a URL/credencial do banco de homologação obtida no secret manager; validar contagens com `supabase/tests/scripture_blivre_catalog.sql` e RLS com `supabase/tests/member_daily_scripture.sql`.
4. Configurar somente no servidor de homologação `MEMBER_DAILY_SCRIPTURE_ENABLED=true`, `SCRIPTURE_LICENSE_APPROVED=true`, `SCRIPTURE_TRANSLATION_CODE=blivre` e `SCRIPTURE_LICENSE_RECORD_ID=public-license:blivre:cc-by-3.0-br:porbr2018:2026-11-28`.
5. Executar E2E autenticado, verificar atribuição, compartilhar/copiar e rever as capturas. Não definir estas flags em produção por este PR. Nenhuma credencial é exposta ao navegador.

CI baixa o pacote por HTTPS com SHA pinado, extrai o aviso de licença, importa-o **somente no Supabase descartável** do job e executa SQL/E2E autenticados com essas flags nesse processo efêmero. O job encerra a pilha sem persistência remota.

## Infraestrutura, segurança e NVI

Não há novo serviço ou banco. As tabelas do catálogo continuam em Supabase/PostgreSQL, com RLS. Os favoritos usam chave privada por organização + identidade canônica; a RPC confere vínculo ativo e tradução/licença válida. Livro, capítulo e referências usam índices/chaves primárias existentes. O cache do versículo do dia é por tradução/data e reutilizado entre membros do processo Next.js; nenhuma chamada externa ocorre por leitura.

NVI permanece como futuro import possível, mas somente após documento do titular que permita o uso pretendido. O manifesto de BLIVRE não serve como licença para outra tradução. O flag production permanece desativado por padrão.
