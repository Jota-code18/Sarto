-- Centros de custo do financeiro: cada um pertence a uma seção (administrativo, locação, vendas) e a
-- seção da conta passa a vir do centro escolhido. Quem cuida do financeiro cadastra e muda.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'centrosCusto', p, true, true
from unnest(array['administrativo', 'socios']::public.perfil[]) as p;

create or replace function public.posso(c text, grava boolean) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.permissoes p
    where p.colecao = c and p.perfil = public.meu_perfil() and case when grava then p.gravar else p.ler end
  ) or (
    c in ('contasPagar', 'lancamentos', 'centrosCusto', 'custos', 'fichas')
    and exists (select 1 from public.usuarios u where u.id = (select auth.uid()) and u.ativo and 'financeiro' = any (u.acessos))
  )
$$;
