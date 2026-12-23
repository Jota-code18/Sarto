-- 1) O administrativo passa a ler os dossiês de certidões (decisão da Sarto em 22/12/2026); quem grava não muda.
insert into public.permissoes (colecao, perfil, ler, gravar)
values ('dossies', 'administrativo', true, false)
on conflict (colecao, perfil) do update set ler = excluded.ler, gravar = excluded.gravar;

-- 2) Boletos do aluguel no Sicoob e e-mails mandados pelo painel: quem cuida da locação lê; ninguém grava pelo
-- navegador. Quem grava é o servidor, com a resposta do banco e do provedor de e-mail.
insert into public.permissoes (colecao, perfil, ler, gravar)
select c, p, true, false
from unnest(array['boletos', 'emails']) as c, unnest(array['locacao', 'administrativo', 'socios']::public.perfil[]) as p;

-- 3) O aviso do provedor (entregue, lido, devolvido) chega fora de ordem e pode vir repetido. Aqui, numa transação:
-- o evento entra uma vez no histórico e a situação só anda para a frente. As situações são as de SituacaoEmail.
create function public.email_evento(p_id text, p_situacao text, p_em text, p_provedor text default null, p_motivo text default null) returns boolean
language plpgsql set search_path = ''
as $$
declare
  v jsonb;
  v_eventos jsonb;
  ordem constant jsonb := '{"na_fila":0,"enviado":1,"entregue":2,"lido":3,"devolvido":8,"falhou":8,"spam":9}';
begin
  select dados into v from public.registros where colecao = 'emails' and id = p_id for update;
  if v is null or not ordem ? p_situacao then
    return false;
  end if;
  v_eventos := coalesce(v -> 'eventos', '[]'::jsonb);
  if v_eventos @> jsonb_build_array(jsonb_build_object('em', p_em, 'situacao', p_situacao)) then
    return true;
  end if;
  -- quem abre o e-mail muitas vezes não enche o registro
  if jsonb_array_length(v_eventos) < 30 then
    v := jsonb_set(v, '{eventos}', v_eventos || jsonb_build_object('em', p_em, 'situacao', p_situacao));
  end if;
  if (ordem ->> p_situacao)::int >= coalesce((ordem ->> (v ->> 'situacao'))::int, 0) then
    v := v || jsonb_build_object('situacao', p_situacao);
    if p_motivo is not null then
      v := v || jsonb_build_object('motivo', left(p_motivo, 300));
    end if;
  end if;
  if p_provedor is not null then
    v := v || jsonb_build_object('provedorId', p_provedor);
  end if;
  update public.registros set dados = v, quem = 'E-mail' where colecao = 'emails' and id = p_id;
  return true;
end $$;
revoke all on function public.email_evento(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.email_evento(text, text, text, text, text) to service_role;
