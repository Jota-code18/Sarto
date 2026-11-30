-- Enquanto não há login individual, só o servidor do painel fala com o banco, com a chave secreta
-- (que ignora a RLS). O navegador nunca recebe chave. Quem fez vem do painel como texto, para o
-- histórico; permissão não depende dele. Quando o login entrar, auth.uid() volta a preencher o autor.
alter table public.registros
  alter column criado_por drop not null,
  alter column atualizado_por drop not null,
  add column quem text not null default '' check (length(quem) <= 120);

alter table public.auditoria
  add column quem_nome text not null default '' check (length(quem_nome) <= 120);

create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.auditoria (quem, quem_nome, colecao, registro, acao)
  values (auth.uid(), coalesce(new.quem, old.quem, ''), coalesce(new.colecao, old.colecao), coalesce(new.id, old.id), lower(tg_op));
  return null;
end $$;

-- leads moram no JetImob: o banco guarda só o que a IA fez com eles (ia_acoes)
alter table public.registros add constraint registros_sem_leads check (colecao <> 'leads');

-- regras do painel (multa, juros, prazos): um registro só, que só os sócios mudam
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'config', p, true, p = 'socios'
from unnest(enum_range(null::public.perfil)) as p;
