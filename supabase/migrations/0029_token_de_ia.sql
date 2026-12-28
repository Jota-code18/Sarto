-- O token que uma IA recebe (OAuth do Supabase, com client_id) serve só para /api/mcp, que lê com a chave do servidor
-- e tira o que não pode sair. Direto no banco ou no bucket ele não lê nem grava nada, em nenhuma tabela.
create function public.sem_ia() returns boolean
language sql stable set search_path = ''
as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id', '') = '' $$;
revoke all on function public.sem_ia() from public, anon;
grant execute on function public.sem_ia() to authenticated;

-- restritiva: soma-se às políticas que existem e às que vierem nestas tabelas. Tabela nova precisa da sua.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity loop
    execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select public.sem_ia())) with check ((select public.sem_ia()))', t.relname || '_sem_ia', t.relname);
  end loop;
end $$;
create policy arquivos_sem_ia on storage.objects as restrictive for all to authenticated using ((select public.sem_ia())) with check ((select public.sem_ia()));
