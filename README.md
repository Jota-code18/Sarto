# Painel Sarto

Gestão interna da Sarto Imóveis: comercial, locação, jurídico, financeiro, marketing e ADM. Next.js 16, sem servidor próprio e sem custo.

## Rodar

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # regras de dinheiro, prazo, certidão, agenda e extrato
npm run build
```

## Onde ficam os dados

No navegador de quem usa (localStorage para cadastros, IndexedDB para PDFs e fotos). Ninguém mais vê. Serve para validar o processo; o banco compartilhado com login entra trocando `src/lib/store.ts` por Supabase, sem mexer nas telas.

Primeira abertura: dados de demonstração, todos inventados. Em Configurações dá para começar com os dados da Sarto, baixar e restaurar backup.

**Nunca coloque neste repositório** dado de cliente, contrato, proposta ou material interno. O `.gitignore` já barra PDF, Word, planilha e backup.

## Login

Cada pessoa entra com o próprio e-mail e senha (Supabase Auth). Para ligar: um sócio abre Usuários e cria as contas da equipe de uma vez, com uma senha inicial digitada ali (nunca no chat ou no repositório). Cada um troca a senha no primeiro acesso, e depois em Configurações. "Esqueci minha senha" manda um link por e-mail.

Antes da primeira conta, o painel abre direto, ou pede a senha única se `PAINEL_SENHA` estiver na Vercel.

## O que já funciona, de graça

| Área       | O que faz                                                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leads      | cadastro no celular, lead repetido, lista para lançar no JetImob                                                                                                                 |
| Captação   | manual de captação, CEP, fotos pelo mínimo do tipo, PDF padrão Sarto                                                                                                             |
| Carteira   | lê o site todo dia (GitHub Actions), recebe a nota do Canal Pro, mostra quem está fora dos portais e aponta preço divergente                                                     |
| Varredura  | ZAP, Viva Real e OLX pela Apify, sem preço mínimo, toda segunda ou no botão; busca com os filtros de quem usa, sem repetir o que já veio; junta repetidos, tira o que é da Sarto |
| Corretores | checklist de entrada com responsável                                                                                                                                             |
| Locação    | semáforo por contrato, cobrança com multa e juros, WhatsApp pronto, repasse com aprovação, reajuste pelo Banco Central, saída, informe e base da DIMOB                           |
| Pós-venda  | 7 etapas com trava, resumo para o jurídico, comissão, avisos                                                                                                                     |
| Certidões  | dossiê, portais com dados prontos, leitura do PDF no navegador, validade, parecer                                                                                                |
| Minutas    | modelos com campos, Word da Gabi, marca de rascunho até ela liberar                                                                                                              |
| Consulta   | publicações no DJEN por nome e empresa por CNPJ                                                                                                                                  |
| Financeiro | extrato OFX ou CSV, contas a pagar                                                                                                                                               |
| Agenda     | videomaker com horários livres, Google Agenda por link e .ics                                                                                                                    |
| Marketing  | cronograma da semana e pedido pronto para a skill                                                                                                                                |
| Rotina     | abertura, fechamento, estoque, aniversários, registro de 30 minutos                                                                                                              |

## Regras que o painel não deixa furar

- Minuta só sai sem a marca de rascunho depois que a Gabi valida o modelo e libera o texto.
- Dossiê só é liberado com tudo em dia, conferido por alguém e sem positiva.
- Venda não muda de etapa com item aberto.
- Repasse, multa, comissão e post precisam do sim de quem responde por eles.

Com login, o perfil e o acesso ao financeiro vêm da conta, conferidos no servidor. Sem contas criadas, trocar de perfil no menu só identifica quem fez: não é segurança.

## Skill do Claude

Em `skill/sarto`. Para subir: compacte a pasta `sarto` e envie em Configurações, Capacidades, Skills.

## Pastas

- `src/lib` regras de negócio, sem tela, com teste
- `src/app/(painel)` uma pasta por tela
- `src/app/imprimir` PDF padrão, dossiê, extrato, informe, comissão, minuta
- `scripts/atualizar-carteira.mjs` leitura da carteira pública

## Como contribuir

Issue, branch, PR que menciona a issue, prévia da Vercel e mesclagem. Tudo em [AGENTS.md](AGENTS.md).
