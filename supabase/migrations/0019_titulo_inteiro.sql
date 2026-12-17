-- Financeiro novo, Parte 1b: o título nasce inteiro, com as partes e os vínculos, numa transação só.
-- O banco confere no fim da transação que as partes somam o valor (0018); gravar o título e as partes
-- em dois pedidos falharia. A vez de um compromisso que já virou título não entra de novo: devolve null.
create function public.fin_gravar_titulo(p_titulo jsonb) returns text
language plpgsql set search_path = ''
as $$
declare
  v_id text;
begin
  insert into public.fin_titulos (id, lado, descricao, area, quem_id, quem_nome, valor, vencimento, competencia,
    compromisso_id, vez, aprovado_em, aprovado_por, origem_tipo, origem_id, documento, obs, criado_por)
  values (
    p_titulo ->> 'id',
    p_titulo ->> 'lado',
    p_titulo ->> 'descricao',
    p_titulo ->> 'area',
    p_titulo #>> '{quem,id}',
    p_titulo #>> '{quem,nome}',
    (p_titulo ->> 'valor')::bigint,
    (p_titulo ->> 'vencimento')::date,
    ((p_titulo ->> 'competencia') || '-01')::date,
    p_titulo ->> 'compromissoId',
    (p_titulo ->> 'vez')::integer,
    (p_titulo #>> '{aprovado,em}')::timestamptz,
    p_titulo #>> '{aprovado,por}',
    p_titulo #>> '{origem,tipo}',
    p_titulo #>> '{origem,id}',
    p_titulo ->> 'documento',
    p_titulo ->> 'obs',
    coalesce(p_titulo ->> 'por', '')
  )
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    return null;
  end if;
  insert into public.fin_titulo_partes (titulo_id, conta_id, valor)
  select v_id, x ->> 'contaId', (x ->> 'valor')::bigint from jsonb_array_elements(p_titulo -> 'partes') x;
  insert into public.fin_vinculos (titulo_id, tipo, ref_id)
  select v_id, x ->> 'tipo', x ->> 'id' from jsonb_array_elements(coalesce(p_titulo -> 'vinculos', '[]'::jsonb)) x;
  return v_id;
end $$;

revoke all on function public.fin_gravar_titulo(jsonb) from public, anon, authenticated;
grant execute on function public.fin_gravar_titulo(jsonb) to service_role;
