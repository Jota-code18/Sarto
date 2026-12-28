# Segurança

Achou uma falha? Não abra issue pública. Use "Report a vulnerability" na aba Security do repositório.

## O que protege o painel hoje

- **Login por pessoa (issue #61).** Assim que a primeira conta é criada em Usuários, o painel pede e-mail e senha (Supabase Auth). Sessão em cookie httpOnly, renovada no servidor; perfil e acessos vêm da tabela `usuarios`, nunca do navegador. Mensagem única para e-mail inexistente e senha errada, trava por aparelho e por conta, senha inicial trocada no primeiro acesso (até lá nenhuma rota lê ou grava), trocar a senha derruba as outras sessões e "Esqueci minha senha" responde igual com ou sem conta. Só sócios e o administrativo criam contas; o administrativo não mexe em conta de sócio e ninguém muda o próprio perfil.
- **Até a primeira conta existir, o painel segue aberto (issue #59)**, ou na senha única se `PAINEL_SENHA` estiver na Vercel.
- Mesmo sem login: buscadores não indexam o painel, a varredura tem teto de gasto no mês e só aceita pedido do próprio painel, e as chaves ficam no servidor.
- Política de conteúdo com código único por página, sem script solto, e lista fechada de destinos.
- Chaves só no servidor. A varredura tem teto de gasto e só aceita pedido do próprio painel.
- Banco da Sarto (Supabase): só as rotas do servidor falam com ele, com a chave secreta da Vercel. Cada pacote que chega do navegador é conferido: só coleções conhecidas, id limpo, tamanho com teto, e leads ficam de fora.
- Arquivo enviado é conferido pelo conteúdo (PDF, foto, Word) e nunca abre como página.
- IA conectada (Claude, ChatGPT): a própria pessoa autoriza e desliga em Configurações. O token dela só serve para `/api/mcp`, sem abrir o painel e sem trocar senha. O registro de aplicativo é aberto, então o painel confere para onde o código volta. O que a IA lê vai para a empresa dela: conta no banco, Pix, RG e arquivos não saem, e o CPF sai mascarado. Dado escrito à mão num campo de observação pode sair. Ela muda e apaga só cadastros do dia a dia, campo a campo (`src/lib/iaEscrita.ts`), e manda os e-mails da locação para quem está no contrato. A prévia com código evita ação por engano e sobre registro que mudou, mas quem confirma é a própria IA: a barreira contra um texto malicioso é a pessoa aprovar cada ação no aplicativo da IA, e o limite do que ela alcança.
- Links de fora só abrem em https. Planilha exportada não executa fórmula.
- CodeQL, Dependabot, gitleaks, auditoria de dependências e varredura de segredos no pacote do navegador, no CI.

## Os ataques comuns de apps feitos com IA

| Ataque                                                              | Situação no painel                                                                                                                                                                         |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E-mail qualquer no login para descobrir quem usa                    | Mensagem única para e-mail inexistente e senha errada, também no "esqueci minha senha"; teste e2e                                                                                          |
| `/api/usuarios` ou `/admin` abertos                                 | `/api/conta/usuarios` exige sessão de sócio ou administrativo, conferida no servidor; teste e2e                                                                                            |
| Mudar o ID na URL                                                   | A API só devolve coletas do próprio painel; no banco, política por perfil testada                                                                                                          |
| Chave de API no navegador                                           | Chaves só no servidor; o CI procura chave e nome de variável secreta no pacote do navegador                                                                                                |
| Senha vazada de outro site                                          | Senha de 10 a 72 caracteres, sem o e-mail; cada erro atrasa a resposta e o Supabase limita por endereço. MFA para sócios é o próximo passo                                                 |
| Continuar logado depois de trocar a senha                           | Trocar a senha encerra as outras sessões no Supabase; teste e2e                                                                                                                            |
| Ver o código pelo navegador                                         | Sem mapa de código em produção. O repositório é público: tornar privado é decisão pendente                                                                                                 |
| Quebrar formulário para ver erro do banco                           | Erro interno não vai para a tela; rotas devolvem mensagem curta                                                                                                                            |
| Pasta de arquivos aberta                                            | Bucket privado com política por coleção, testado (`supabase/migrations/0002_arquivos.sql`)                                                                                                 |
| Script no nome de usuário                                           | React escapa o texto, política de conteúdo bloqueia script solto; teste de ponta a ponta                                                                                                   |
| Arquivo que não é foto                                              | Conferido pelo conteúdo; PDF falso é recusado, e o grande, que sobe direto ao bucket, é apagado                                                                                            |
| `.env` no git                                                       | `.gitignore`, bloqueio de envio do GitHub e gitleaks no histórico                                                                                                                          |
| Consulta direta ao banco                                            | Sem chave anônima com acesso: RLS em todas as tabelas, papel anônimo sem permissão                                                                                                         |
| Mudar perfil para admin pelo navegador                              | Perfil vem da sessão no servidor; a rota aceita só os campos esperados e ninguém muda o próprio perfil                                                                                     |
| Pedir à IA dado de outro cliente ou ignorar regras                  | A IA de fora (`/api/mcp`) lê e age com a permissão de quem autorizou; o servidor decide o que sai e o que muda, e não o texto da conversa. Testado em `src/lib/ia.test.ts` e `mcp.test.ts` |
| Preço, pedido, pagamento falso, cupom, reembolso, teste grátis, APK | Não se aplica hoje. Para o Asaas: valor calculado no servidor e webhook reconferido (AGENTS.md)                                                                                            |
| Ler mensagem apagada                                                | Apagar remove do banco; regra em AGENTS.md                                                                                                                                                 |
| E-mail falso em nome da Sarto                                       | Depende do DNS do domínio: ver abaixo                                                                                                                                                      |

## Pendente com a Sarto

- **E-mail:** o domínio sartoimoveis.com.br não tem DMARC, e o SPF não inclui o Google, que recebe o e-mail. Sem isso, qualquer um manda e-mail "da Sarto". No DNS: SPF `v=spf1 include:_spf.google.com include:_spf.locaweb.com.br ~all`, DKIM ligado no Google Workspace e DMARC `_dmarc` com `v=DMARC1; p=quarantine; rua=mailto:dmarc@sartoimoveis.com.br`.
- **Repositório público:** qualquer pessoa lê o código. Não há segredo nele, mas a lógica e a estrutura ficam expostas.
- **Contas:** o login por pessoa só liga quando um sócio criar as contas em Usuários. Até lá, quem tem o endereço vê tudo.
- **E-mail do "esqueci minha senha":** sai pelo Supabase. Para sair com o endereço da Sarto, falta o SMTP do Google Workspace (senha de app) e o endereço do painel em Authentication, URL Configuration.
- **MFA para sócios:** fica para depois, por decisão da Sarto.

## Limites conhecidos do MVP

- Sem o banco ligado, os cadastros ficam no navegador, sem cifra. Com o banco, o navegador guarda só uma cópia, e os leads continuam só no aparelho até irem para o JetImob.
- Sem contas criadas, quem fez cada mudança no banco é o nome escolhido no painel. Com login, é o nome da conta.
- Uma sessão derrubada pode valer por até 1 minuto: o servidor guarda por 1 minuto quem é cada token.
- Senha errada não trava a entrada (decisão do dono em 18/12/2026, porque o escritório sai pela mesma internet). Sobram o atraso de 0,9 s por erro e o limite de login do Supabase por endereço; sem contas criadas, na senha única do painel, só o atraso. O "esqueci minha senha" e o link de senha nova continuam com trava, que vale por instância do servidor.
- `style-src` aceita estilo embutido, exigido pelas barras e gráficos.
