-- Cadastro de pessoas (issue #62). "pessoas" guarda quem se envolve com a Sarto; "fichas" guarda
-- dados bancários e documentos, abertos só ao administrativo e a quem tem o acesso de financeiro e RH.
insert into public.permissoes (colecao, perfil, ler, gravar)
select c, p, true, true
from (values
  ('pessoas', array['comercial', 'locacao', 'juridico', 'marketing', 'administrativo']),
  ('fichas', array['administrativo'])
) as t (c, perfis)
cross join lateral unnest(array_append(perfis, 'socios')::public.perfil[]) as p;

create or replace function public.posso(c text, grava boolean) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.permissoes p
    where p.colecao = c and p.perfil = public.meu_perfil() and case when grava then p.gravar else p.ler end
  ) or (
    c in ('contasPagar', 'lancamentos', 'custos', 'fichas')
    and exists (select 1 from public.usuarios u where u.id = (select auth.uid()) and u.ativo and 'financeiro' = any (u.acessos))
  )
$$;
