-- Ações de despejo (23/12/2026): um registro por caso, na coleção "despejos".
-- A locação abre, o jurídico conduz e o administrativo acompanha as custas.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'despejos', p, true, true
from unnest(array['locacao', 'juridico', 'administrativo', 'socios']::public.perfil[]) as p
on conflict (colecao, perfil) do update set ler = excluded.ler, gravar = excluded.gravar;

-- O jurídico passa a ler o contrato, as faturas e as contas do imóvel, para montar o débito da ação. Não grava.
insert into public.permissoes (colecao, perfil, ler, gravar)
select c, 'juridico', true, false
from unnest(array['contratos', 'cobrancas', 'contasInquilino']) as c
on conflict (colecao, perfil) do update set ler = excluded.ler, gravar = excluded.gravar;
