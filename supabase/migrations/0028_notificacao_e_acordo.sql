-- Notificação e acordo das ações de despejo (23/12/2026).

-- Quem abre o caso gera os dois textos a partir do modelo: a locação e o administrativo passam a ler os modelos. Só o jurídico muda.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'modelos', p, true, false
from unnest(array['locacao', 'administrativo']::public.perfil[]) as p
on conflict (colecao, perfil) do update set ler = excluded.ler, gravar = excluded.gravar;

-- O texto e a assinatura de um caso seguem o acesso do caso: têm a dívida do inquilino, que o comercial não vê.
-- É a mesma regra de colecaoDaLinha em src/lib/permissao.ts. As assinaturas continuam só com o servidor para gravar.
create function public.posso_linha(c text, d jsonb, grava boolean) returns boolean
language sql stable set search_path = ''
as $$
  select public.posso(
    case when coalesce(d ->> 'despejoId', '') <> '' and (c = 'minutas' or (c = 'assinaturas' and not grava)) then 'despejos' else c end,
    grava
  )
$$;
revoke all on function public.posso_linha(text, jsonb, boolean) from public, anon;
grant execute on function public.posso_linha(text, jsonb, boolean) to authenticated;

alter policy registros_ler on public.registros using (public.posso_linha(colecao, dados, false));
alter policy registros_criar on public.registros with check (public.posso_linha(colecao, dados, true));
alter policy registros_mudar on public.registros using (public.posso_linha(colecao, dados, true)) with check (public.posso_linha(colecao, dados, true));
alter policy registros_apagar on public.registros using (public.posso_linha(colecao, dados, true));

-- Os dois modelos, sem validação: a Gabi confere e valida em Minutas e modelos antes de liberar qualquer texto.
-- O mesmo texto de src/lib/modelos.ts. O que já existir com este id fica como está.
insert into public.registros (colecao, id, dados, quem) values
  ('modelos', 'mod_notificacao', jsonb_build_object('id', 'mod_notificacao', 'nome', 'Notificação de aluguel em atraso', 'grupo', 'Despejo', 'corpo', $modelo$NOTIFICAÇÃO EXTRAJUDICIAL

NOTIFICANTE: {{locador_nome}}, locador, representado pela administradora SARTO IMÓVEIS LTDA, CRECI/GO CJ 36.221.

NOTIFICADO: {{inquilino_identificacao}}, locatário.

IMÓVEL: {{imovel_endereco}}, alugado por contrato iniciado em {{contrato_inicio}}.

VALORES EM ATRASO
Estão em aberto os valores abaixo, calculados até {{divida_ate}} com a multa de {{multa_pct}}% e os juros de {{juros_mes}}% ao mês do contrato:
{{divida_detalhe}}

TOTAL: {{divida_total}} ({{divida_total_extenso}}).

PRAZO PARA PAGAR
Pedimos o pagamento em até {{prazo_pagamento}}, contados do recebimento desta notificação. Até o dia do pagamento, o valor é atualizado pelas mesmas regras.

SEM PAGAMENTO NEM ACORDO
Passado o prazo, o locador pode propor ação de despejo por falta de pagamento, com a cobrança dos aluguéis e encargos, das custas e dos honorários de advogado (arts. 9º, III, e 62 da Lei nº 8.245/1991).

PARA PAGAR OU NEGOCIAR
Procure a Sarto Imóveis. Se o pagamento já foi feito, mande o comprovante e desconsidere esta notificação.

Anápolis/GO, {{data_extenso}}.

_______________________________
SARTO IMÓVEIS LTDA
Administradora, em nome de {{locador_nome}}$modelo$), 'Modelos do despejo'),
  ('modelos', 'mod_acordo', jsonb_build_object('id', 'mod_acordo', 'nome', 'Acordo de pagamento de aluguel', 'grupo', 'Despejo', 'corpo', $modelo$CONFISSÃO DE DÍVIDA E ACORDO DE PAGAMENTO

LOCADOR: {{acordo_credores}}.

LOCATÁRIO: {{acordo_devedor}}.

ADMINISTRADORA: SARTO IMÓVEIS LTDA, CRECI/GO CJ 36.221.

IMÓVEL: {{imovel_endereco}}, alugado por contrato iniciado em {{contrato_inicio}}.

CLÁUSULA 1ª. DÍVIDA
O locatário reconhece que deve ao locador {{divida_total}} ({{divida_total_extenso}}), valor calculado até {{divida_ate}} com a multa de {{multa_pct}}% e os juros de {{juros_mes}}% ao mês do contrato:
{{divida_detalhe}}

CLÁUSULA 2ª. PAGAMENTO
Para quitar essa dívida, as partes combinam o total de {{acordo_total}} ({{acordo_total_extenso}}), {{acordo_diferenca}}, pago assim:
{{acordo_parcelas}}

CLÁUSULA 3ª. ALUGUÉIS SEGUINTES
Os aluguéis e encargos que não estão na cláusula 1ª continuam devidos nas datas do contrato, além das parcelas deste acordo.

CLÁUSULA 4ª. ATRASO
Se uma parcela não for paga no vencimento, as outras vencem na mesma hora e volta a valer a dívida da cláusula 1ª, com a multa e os juros do contrato, menos o que já foi pago. O locador pode então propor ou retomar a ação de despejo.

CLÁUSULA 5ª. AÇÃO DE DESPEJO
{{acordo_acao}}

CLÁUSULA 6ª. FIADOR
{{acordo_fiador}}

CLÁUSULA 7ª. CONTRATO MANTIDO
Este acordo não é novação. O contrato de locação continua valendo em tudo o que não foi mudado aqui.

CLÁUSULA 8ª. QUITAÇÃO
Pagas todas as parcelas, a dívida da cláusula 1ª fica quitada.

CLÁUSULA 9ª. COBRANÇA
Este acordo é título executivo extrajudicial, nos termos do art. 784, III e § 4º, do Código de Processo Civil.

CLÁUSULA 10ª. FORO
Fica eleito o foro da comarca de Anápolis/GO.

Anápolis/GO, {{data_extenso}}.

{{acordo_assinaturas}}$modelo$), 'Modelos do despejo')
on conflict (colecao, id) do nothing;
