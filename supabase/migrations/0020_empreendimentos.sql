-- Lançamentos (espelho de vendas): cada empreendimento, com a tabela de vendas da incorporadora e o
-- endereço de onde vem a situação das unidades, na coleção "empreendimentos". Quem cuida do comercial
-- (o gestor) cadastra, sobe a tabela e marca a situação; sócios também.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'empreendimentos', p, true, true
from unnest(array['comercial', 'socios']::public.perfil[]) as p;
