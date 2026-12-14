-- Notas fiscais (NFS-e nacional) das receitas, na coleção "notasFiscais". Quem cuida do financeiro lê;
-- ninguém grava pelo navegador. Quem grava é o servidor, depois de a Sefin Nacional responder.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'notasFiscais', p, true, false
from unnest(array['administrativo', 'socios']::public.perfil[]) as p;

-- o acesso "financeiro" também lê as notas, mas não grava
create or replace function public.posso(c text, grava boolean) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.permissoes p
    where p.colecao = c and p.perfil = public.meu_perfil() and case when grava then p.gravar else p.ler end
  ) or (
    (c in ('contasPagar', 'lancamentos', 'centrosCusto', 'custos', 'fichas') or (c = 'notasFiscais' and not grava))
    and exists (select 1 from public.usuarios u where u.id = (select auth.uid()) and u.ativo and 'financeiro' = any (u.acessos))
  )
$$;
