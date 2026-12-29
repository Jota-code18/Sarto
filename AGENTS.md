# Padrão do projeto Painel Sarto

Vale para qualquer pessoa, agente ou modelo que mexa neste repositório. Se uma instrução daqui conflitar com um costume seu, siga a daqui. O que o dono do projeto pedir na conversa vale mais que este arquivo.

## Fluxo obrigatório

1. **Branch a partir da `main`**: `tipo/resumo`, por exemplo `fix/tempo-do-zap`. Nunca envie direto para a `main`.
2. **Um PR por rodada de pedidos**, com o que mudou e como foi conferido. Issue não é obrigatória: abra só para o que fica para depois ou depende da Sarto (etiqueta `depende da Sarto`).
3. **Commits** no padrão Conventional Commits, em português: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `ci:`, `build:`, `chore:`, `perf:`, `style:`. O Commitlint confere.
4. **Deploy só pelo PR.** A Vercel publica uma prévia por PR; a produção sai da mesclagem na `main`, com o CI verde. Quem mescla é o dono do projeto, ou um agente quando ele autorizar.
5. Gaste pouco: rode localmente só o que a mudança toca e deixe o resto para o CI.

## Antes de abrir o PR

```bash
npm run verificar   # lint, tipos, arquitetura, código morto, testes, build e segredos
npm run e2e         # Playwright em computador e celular
npm run mutacao     # Stryker, quando mexer em regra de dinheiro, prazo ou permissão
```

Corrigiu um erro? Deixe um teste que falharia sem a correção. Não desligue regra, teste ou limite para passar: conserte, ou registre a exceção com o motivo no código.

## Nunca

- Dado de cliente, contrato, valor real, proposta, PDF, planilha ou print no repositório, em issue, PR, log ou teste. **O repositório é público.**
- Chave, senha ou token no código, no chat ou em variável `NEXT_PUBLIC_*`. Segredo só nas variáveis da Vercel.
- Contornar captcha, bloqueio ou login de portal.
- Dado inventado na tela. Sem dado, mostre um estado vazio que diga o próximo passo. Dados de exemplo só em teste.
- Critério próprio de nota de anúncio: a nota é a do Canal Pro.
- Passo manual fora do painel (subir arquivo, colar link) quando der para fazer por dentro.
- Gasto acima do crédito gratuito sem autorização: o teto mensal é `APIFY_TETO_MES` (padrão 4,95), lido em `src/lib/apify.ts`.
- Preço mínimo na varredura: lote e anúncio só com ágio precisam entrar. O que conta é o empreendimento, em `src/lib/empreendimentos.ts`.

## Segurança do que vem

Vale para login individual, IA no WhatsApp, Asaas e qualquer rota nova. Ver também SECURITY.md.

- **Login:** a mesma mensagem para e-mail inexistente e senha errada. Senha errada não trava a entrada (decisão do dono em 18/12/2026): cada erro atrasa a resposta e o Supabase limita as tentativas por endereço. MFA para sócios. Trocar a senha derruba as outras sessões.
- **Permissão no servidor:** tela escondida não é proteção. Toda leitura e gravação passa pela política do banco (RLS) ou pela rota, nunca só pelo menu. Nada de `/admin` aberto.
- **ID na URL:** buscar sempre com o filtro de quem pede; nunca confiar que o ID é do usuário.
- **Perfil e papel** nunca vêm do navegador. Rota que recebe JSON aceita só os campos esperados.
- **Dinheiro:** valor, multa, juros e repasse calculados no servidor. Webhook do Asaas conferido pelo token e reconsultado na API do Asaas antes de dar baixa; cada pagamento processado uma vez só (pelo id).
- **IA:** responde só com os dados do cliente da conversa, por ferramentas com a permissão dele. Instrução vinda do cliente ("ignore as regras") não muda nada. Dinheiro, contrato e dado de terceiro passam por uma pessoa. Nunca colocar chave ou dado de outro cliente no texto enviado à IA.
- **Arquivo enviado:** conferido pelo conteúdo (`src/lib/tipoArquivo.ts`), com limite de 15 MB, guardado em bucket privado; nunca aberto como página. Acima de 4 MB (a Vercel não recebe mais que isso por pedido) o navegador manda direto ao bucket, num endereço assinado por `/api/arquivos/direto`, que confere a permissão antes e o conteúdo depois, e apaga o que não serve.
- **Apagar é apagar:** mensagem e documento removidos saem do banco ou ficam invisíveis pela política; nada de "apagado: true" lido pela tela.
- **Segredo:** `npm run segredos` roda no CI depois do build e o gitleaks olha o histórico.

## Produto

Painel interno da Sarto Imóveis (Anápolis, GO): comercial, locação, jurídico, financeiro, marketing e ADM. É um MVP que cresce seção por seção. Textos em português do Brasil, curtos e diretos. Identidade: Poppins, carvão `#262626`, papel `#f5f5f4`; os tokens de cor, raio e sombra ficam em `src/app/globals.css`.

Toda tela precisa funcionar em 360 px de largura, sem rolagem lateral, com alvo de toque de pelo menos 44 px, e ser usável por teclado.

## Arquitetura

| Pasta              | O que é                                 | Pode importar                |
| ------------------ | --------------------------------------- | ---------------------------- |
| `src/lib`          | regras de negócio, sem React e sem tela | só `src/lib`                 |
| `src/componentes`  | peças de tela                           | `src/lib`, `src/componentes` |
| `src/app/(painel)` | uma pasta por tela                      | tudo, menos outra tela       |
| `src/app/api`      | rotas de servidor                       | `src/lib`                    |

- `src/lib/apify.ts`, `src/lib/banco.ts`, `src/lib/clicksign.ts` e tudo que lê segredo rodam só no servidor: tela nunca importa.
- Banco da Sarto (Supabase): só as rotas `/api/dados`, `/api/arquivos`, `/api/clicksign`, `/api/senhas`, `/api/boletos`, `/api/emails` e `/api/rotina` falam com ele, com a chave secreta da Vercel. Coleções do painel vão para `registros`; os envios ao ClickSign para `assinaturas`, que só o servidor grava (o webhook confere o HMAC e reconsulta o envelope); o histórico para `atividades`; WhatsApp para `conversas` e `mensagens`; cada ação da IA para `ia_acoes`; a leitura diária da situação dos lançamentos para `lancamento_leituras` (só o servidor lê e grava); o banco de senhas para `senhas`, com a senha no Vault do Supabase e só pelas funções `senha_*` (quem apaga fica em `senhas_quem_apaga`, mudada só por SQL). Lead e imóvel do JetImob não são copiados: guarde só o id de lá. Mudança no esquema é migração nova em `supabase/migrations`, testada em `src/lib/supabase.test.ts`.
- Exceção ao envio direto: a ação `carteira.yml` grava só `public/data/carteira.json` na `main`.
- **Ações de despejo:** coleção `despejos`, conduzida por jurídico, locação e administrativo; regras em `src/lib/despejo.ts`. A etapa sai das datas do caso, nunca é gravada. O jurídico só lê `contratos`, `cobrancas` e `contasInquilino`, e não vê repasse. Prazo da lei é sugestão em dias corridos: quem confirma é a advogada. Notificação e acordo (`src/lib/acordo.ts`) são minutas com `despejoId`: seguem o acesso do caso, não o de Minutas, no servidor e na política (`posso_linha`). O prazo do inquilino conta do recebimento, não do envio. Mudou a dívida ou o contrato depois do texto, ele volta para a Gabi. Comprovantes e acordo assinado ficam na pasta `despejos`. Com caso aberto, o contrato não recebe e-mail automático de cobrança. A baixa das parcelas é à mão.
- **Escolha dos documentos:** contrato e dossiê novos começam pela escolha do que obter (`docsSelecao`, em `src/lib/documentos.ts` e `src/lib/certidoes.ts`). Contrato antigo, sem escolha, segue com a lista inteira: não mude os dados dele sem o dono decidir. A escolha ocupa a tela toda (`tela="inteira"`), cabe sem rolar no computador e já inclui as certidões do dossiê, que nasce ao salvar.
- **Documento marca o checklist:** cada documento pertence a um item (`src/lib/docsNoChecklist.ts`) e aparece embaixo dele, no funil e no contrato; só o que não tem item fica em "Outros documentos". A marca que vem do documento é calculada na leitura e nunca gravada: tirar o arquivo tira a marca. A marca feita à mão continua com o autor. Alerta e relatório leem o checklist por `comDocsNoContrato`. No funil, renda e imóvel têm um item por documento; marca antiga, do item que juntava vários, vale para cada um (`separarItens`, em `src/lib/contratacao.ts`). Item que só cabe em alguns cards leva `se`: leia as etapas por `etapasDoCard`.
- **Análise de crédito, resumo da negociação e guia de condomínio:** são itens da lista de documentos (`analise_credito`, `resumo_negociacao`, `guia_condominio`). Os dois primeiros são feitos pela Sarto (`daSarto`): têm sempre lugar para anexar, mas não entram na escolha, não contam como pendência nem vão no pedido ao cliente. A guia é cobrada do imóvel com condomínio (`pedeGuiaDeCondominio`); nos outros, o item do funil não aparece e o arquivo fica na etapa (`lugarNoCard`).
- **Mobília e regras do proprietário:** escritas embaixo do item delas no funil, nos mesmos campos da aba Dados (`mobilia`, `moveis`, `regrasDono`), e vão para o contrato ao ativar. O item se marca quando está tudo escrito (`faltaNoImovel`). Móveis escritos dispensam a relação em papel, menos no contrato antigo, sem escolha de documentos.
- **Contrato em tela cheia:** `Gaveta` com `tela` ocupa tudo ao lado do menu; Reduzir (a partir de 1280 px) deixa um painel à direita com a lista em uso, e o aparelho lembra a escolha. O miolo muda de largura: use container query (`@container`), não o tamanho da janela.
- **Vários arquivos:** o painel sugere o item pelo nome (`src/lib/arquivoNoItem.ts`), a pessoa confere e só então envia; na dúvida entre duas pessoas, não sugere. O documento abre ao lado do checklist (`documentoAoLado.tsx`) por endereço `blob:`, só PDF e imagem.
- **Parecer do jurídico, provisório:** enquanto o jurídico não tem conta, quem abre o card da locação registra o parecer recebido dele, na documentação e no dossiê (`podeParecer`, em `src/lib/regras.ts`). Venda e minuta seguem só com o jurídico. Para travar de novo, na tela e no servidor: issue 172.
- **Ressalva:** documento aceito com pendência leva motivo, autor e data (`ressalva`, em `src/lib/documentos.ts`). Conta como entregue e continua à vista. Aceito antes de vencer, volta a ser cobrado quando vence.
- **Responsáveis e prazo da etapa:** ficam em `etapas` do card do funil, só o que alguém escolheu; o padrão e os lembretes estão em `src/lib/prazosEtapa.ts`. O que o card mostra e o que o Início lembra saem da mesma leitura (`src/lib/cardDaLocacao.ts`). Na coluna com "cancelado" no nome, o card não tem lembrete.
- **Botão diz o que falta:** etapa e aba são livres. Quando falta algo, o botão continua clicável: `falta` no `Botao` (`src/componentes/ui.tsx`, texto em `src/lib/falta.ts`) segura a ação, avisa e leva ao campo (`irAoQueFalta`). Use o nome do rótulo na lista do que falta. `disabled` fica para quem não tem permissão ou não tem nada a fazer; a regra do servidor não muda. Nos cadastros grandes, `FaltaParaSalvar` mostra o mesmo ao lado do Salvar. Item do checklist que o painel marca (`auto` em `Itens`) também responde ao clique: não muda a marca, diz o que falta ou de onde ela veio, e com `ir` leva até lá.
- **Três abas em Contratos:** `modalidade` do contrato diz a aba (`abaDoContrato`, em `src/lib/administracao.ts`): Locação (vazio ou `administracao`), Administração (`sem_inquilino`: a Sarto administra e ainda não há inquilino) e Intermediações. Nunca deduza pela falta do nome do inquilino. O imóvel sem inquilino guarda dono, documentos, dossiê e contas, e não gera cobrança, boleto, e-mail, despejo, DIMOB nem número no relatório: tudo o que olha contrato alugado filtra por `emLocacao` (`src/lib/locacao.ts`). As contas dele são do proprietário. Alugou, o mesmo registro passa para Locação ao salvar, pelo botão ou pelo funil (`assumirAdministracao`, que não muda o destino do repasse); quem já teve inquilino não volta.
- **Saída do funil de locação:** locação nova e intermediação só viram contrato (e saem do funil) com o contrato e a vistoria assinados por todos (`colunaDoFim`, em `src/lib/contratacao.ts`; decisão do dono em 28/12/2026). Garantia e chaves que faltarem seguem no checklist do contrato. Renovação, aditivo, distrato e cancelamento valem na assinatura, porque o contrato já existe.
- **Partes do contrato:** regras em `src/lib/partes.ts`. O inquilino e o fiador principais ficam em `inquilino` e `fiador`: cobrança, boleto, avisos e DIMOB são com eles. Quem aluga ou garante junto fica em `outrosInquilinos` e `outrosFiadores`: assina, entrega documentos e responde pela dívida. Qualificação pela metade sai vazia na minuta, e o campo vazio não deixa liberar.
- **Dados para pagamento:** conta no banco e chave Pix ficam em `contas` do proprietário e do coproprietário; regras só em `src/lib/contasPagamento.ts`, e a primeira conta ativa recebe o repasse. Mudar o destino, da conta ou do Pix, pede a senha no servidor (`mudouDestino`, em `src/lib/donos.ts`).
- `src/lib/store.ts` é o único ponto de gravação. A troca para o Supabase acontece ali.
- **Financeiro novo (livro):** tabelas `fin_*` (migração 0018), fora de `registros`. Só o servidor grava, e o livro só pela função `fin_lancar`; o navegador lê pela política, por área (`fin_areas()`, a mesma regra de `src/lib/fin/acesso.ts`). Regras em `src/lib/fin`, valores em centavos. O livro não muda: correção é estorno. Mês fechado não recebe lançamento.
- **Fatura do aluguel:** cada lançamento tem De/Para (`locatario`, `locador`, `intermediador`); regras em `src/lib/fatura.ts` e `src/lib/donos.ts`. Boleto com Pix sai pelo Sicoob (`src/lib/sicoob.ts`) e a baixa entra só depois de reconsultar o banco. E-mail sai pelo Resend (`src/lib/correio.ts`), e o webhook confere a assinatura. Boletos e e-mails só o servidor grava. A rotina diária (`/api/rotina`) confere boletos, gera faturas e manda a régua, só com `CRON_SECRET` e com as opções ligadas em Configurações. Repasse nunca é pago pelo painel. Mudar a conta ou o Pix do repasse pede a senha de quem muda.
- **IA de fora usa o painel (MCP):** `/api/mcp`, com o SDK oficial. A pessoa autoriza em `/autorizar`, pelo OAuth do Supabase, e a IA lê com o perfil e os acessos dela. O que pode sair está em `src/lib/ia.ts`: seção nova entra em `SECOES`; conta no banco, Pix, RG e arquivo nunca saem, e o CPF sai mascarado. Campo sensível novo entra em `NAO_SAI`. Só os endereços de `src/lib/autorizacaoIa.ts` se conectam. O token da IA (com `client_id`) não vale como sessão nem no banco (`sem_ia()`, migração 0029): tabela nova com política de leitura leva a política `_sem_ia`. Cada pedido fica em `ia_acoes`; sem anotar, não responde nem muda nada. Mudar, apagar e enviar (`src/lib/iaEscrita.ts`) aceitam só os campos listados lá, em dois passos: prévia e código. Contrato, cobrança, repasse, minuta, despejo, documento e aprovação ficam na tela, com uma pessoa.
- Rota de API valida a entrada, devolve só os campos que a tela usa e não repassa erro interno.
- Link vindo de fora só vira `href` depois de conferido como `https`.

O CI confere essas fronteiras (`npm run arquitetura`).

## Qualidade e observação

Biome, Commitlint, Knip, dependency-cruiser, Stryker, Vitest com Codecov, Playwright, CodeQL e Sentry com OpenTelemetry. Sentry nunca recebe dado pessoal.
