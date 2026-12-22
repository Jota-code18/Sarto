-- Comissão dos lançamentos no financeiro novo: um título a receber da incorporadora por parcela da entrada
-- (origem "reserva") e os repasses de corretor e gestor (origem "comissao", com o id do título a receber).
-- As regras ficam em src/lib/fin/comissao.ts; aqui só o que precisa acontecer numa transação.

-- vários títulos de uma vez: entram todos ou nenhum. Id que já existe é o mesmo pedido feito duas vezes.
create function public.fin_gravar_titulos(p_titulos jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare
  t jsonb;
  n integer := 0;
begin
  for t in select x from jsonb_array_elements(p_titulos) x loop
    if public.fin_gravar_titulo(t) is null then
      raise exception 'O título % já existe', t ->> 'id' using errcode = 'unique_violation';
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- cancela o que ainda não foi recebido e, junto, os repasses que esperavam por ele. O que já entrou fica, e o
-- repasse dele também: o corretor tem a receber.
create function public.fin_cancelar_comissao(p_receber text[]) returns integer
language plpgsql set search_path = ''
as $$
declare
  v_ids text[];
begin
  with cancelados as (
    update public.fin_titulos set situacao = 'cancelado'
    where id = any (p_receber) and origem_tipo = 'reserva' and lado = 'receber' and situacao = 'aberto'
    returning id
  )
  select coalesce(array_agg(id), array[]::text[]) into v_ids from cancelados;
  update public.fin_titulos set situacao = 'cancelado'
  where origem_tipo = 'comissao' and origem_id = any (v_ids) and situacao = 'aberto';
  return cardinality(v_ids);
end $$;

revoke all on function public.fin_gravar_titulos(jsonb) from public, anon, authenticated;
grant execute on function public.fin_gravar_titulos(jsonb) to service_role;
revoke all on function public.fin_cancelar_comissao(text[]) from public, anon, authenticated;
grant execute on function public.fin_cancelar_comissao(text[]) to service_role;
