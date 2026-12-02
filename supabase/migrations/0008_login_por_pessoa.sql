-- Login por pessoa (issue #61). A conta é do Supabase Auth; aqui ficam o perfil e os acessos.
-- Acesso "financeiro" abre financeiro e RH para quem não é sócio nem administrativo (Igor, Verônica).
alter table public.usuarios
  add column acessos text[] not null default '{}' check (acessos <@ array['financeiro']::text[]),
  add column trocar_senha boolean not null default true;

-- financeiro sai do perfil de locação: passa a valer pelo acesso de cada pessoa
delete from public.permissoes where colecao in ('contasPagar', 'lancamentos') and perfil = 'locacao';

insert into public.permissoes (colecao, perfil, ler, gravar)
select c, 'administrativo', true, c <> 'config'
from unnest(array[
  'corretores', 'contratos', 'cobrancas', 'contasInquilino', 'repasses', 'chamados', 'multas',
  'contasPagar', 'lancamentos', 'eventos', 'rotinas', 'estoque', 'aniversarios', 'registros', 'custos', 'pendencias', 'config'
]) as c;

create or replace function public.posso(c text, grava boolean) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.permissoes p
    where p.colecao = c and p.perfil = public.meu_perfil() and case when grava then p.gravar else p.ler end
  ) or (
    c in ('contasPagar', 'lancamentos', 'custos')
    and exists (select 1 from public.usuarios u where u.id = (select auth.uid()) and u.ativo and 'financeiro' = any (u.acessos))
  )
$$;

-- o servidor do painel cria e muda as contas (sócios e administrativo pedem pela tela Usuários)
grant insert, update on public.usuarios to service_role;
