-- Funil de contrato de locação (issue #78): cards da proposta fechada à entrega das chaves.
-- O jurídico grava o parecer e o contrato; cada card é um registro da coleção "contratacoes".
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'contratacoes', p, true, true
from unnest(array['comercial', 'locacao', 'juridico', 'socios']::public.perfil[]) as p;
