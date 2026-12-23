-- As certidões que estavam entre os documentos dos contratos vão para o dossiê do contrato, na parte de quem são.
-- É a mesma regra do botão "Levar para o dossiê" (src/lib/dossieLocacao.ts); o teste compara as duas.
-- Aplicar só depois de a tela nova estar no ar: a anterior mostra certidão sem data como válida.
--
-- Nenhum arquivo é apagado nem muda de lugar: o dossiê aponta para o mesmo. Entram sem data e sem resultado, a conferir.
-- Rodar de novo não repete nada. A cópia do que havia antes fica em certidoes_movidas. Para desfazer:
--   delete from public.registros r using public.certidoes_movidas m where m.colecao = 'dossies' and r.colecao = 'dossies' and r.id = m.id;
--   insert into public.registros (colecao, id, dados, quem) select colecao, id, dados, 'Volta das certidões' from public.certidoes_movidas where dados is not null;

-- só o servidor lê: tem nome de cliente. dados nulo = o dossiê não existia
create table if not exists public.certidoes_movidas (
  colecao text not null,
  id text not null,
  dados jsonb,
  em timestamptz not null default now(),
  primary key (colecao, id)
);
alter table public.certidoes_movidas enable row level security;
revoke all on public.certidoes_movidas from anon, authenticated;

create function pg_temp.sem_acento(t text) returns text language sql immutable
as $$ select lower(regexp_replace(normalize(coalesce(t, ''), NFD), '[\u0300-\u036f]', '', 'g')) $$;

create function pg_temp.id_novo() returns text language sql volatile
as $$ select substr(md5(random()::text || clock_timestamp()::text), 1, 12) $$;

-- certidaoPeloNome
create function pg_temp.tipo_certidao(nome text, tipo text) returns text language plpgsql immutable
as $$
declare
  n text := pg_temp.sem_acento(nome);
  pj boolean := tipo = 'PJ';
begin
  if n !~ 'certid|nada consta|debito inscrito' or n ~ 'casamento|nascimento|obito|uniao estavel|estado civil|inventario|matricula|onus|construcao' then
    return null;
  end if;
  if tipo = 'IMOVEL' then
    return case when n ~ 'condomin' then 'condominio' when n ~ 'negativ|positiv|debito|tributo|iptu' then 'municipal' else 'outra' end;
  end if;
  return case
    when n ~ 'regional federal|justica federal|trf|crimi.*federal|federal.*crimi' then 'jf_trf1'
    when n ~ 'crimi' then 'tjgo_criminal'
    when n ~ 'acoes trabalhist|trt' then 'trt18'
    when n ~ 'trabalhist|cndt' then 'cndt'
    when n ~ 'civel|\ycivil\y' then case when pj then 'tjgo_civel_pj' else 'tjgo_civel' end
    when n ~ 'federa(l|is)|da uniao' then case when pj then 'cnd_federal_pj' else 'cnd_federal' end
    when n ~ 'inscrit|divida ativa|estadua(l|is)|sefaz' then 'sefaz_go'
    when n ~ 'municipa(l|is)|iptu' then 'municipal'
    when n ~ 'protest' then 'protestos'
    when n ~ 'indisponib|cnib' then 'cnib'
    else 'outra'
  end;
end $$;

-- tipoDaParte
create function pg_temp.tipo_parte(de jsonb, nome text) returns text language sql immutable
as $$
  select case
    when de ->> 'papel' = 'Imóvel' then 'IMOVEL'
    when length(regexp_replace(coalesce(de ->> 'doc', ''), '\D', '', 'g')) > 11 then 'PJ'
    when coalesce(de ->> 'doc', '') !~ '\d' and nome ~* 'cnpj' then 'PJ'
    else 'PF'
  end
$$;

do $$
declare
  k record;
  doc record;
  arq jsonb;
  quem jsonb;
  de jsonb;
  d jsonb;
  parte jsonb;
  cheia jsonb;
  v_dossie text;
  v_papel text;
  v_nome text;
  v_tipo text;
  v_n int;
  v_pos int;
begin
  for k in
    select c.id, c.dados from public.registros c
    where c.colecao = 'contratos' and exists (
      select 1 from public.registros x
      where x.colecao = 'documentos' and x.dados ->> 'tipo' = 'outro' and x.dados ->> 'contratoId' = c.id and pg_temp.tipo_certidao(x.dados ->> 'nome', 'PF') is not null)
    order by c.id
  loop
    -- quemTemCertidao: as partes do contrato que têm nome, na ordem em que se costuma pedir
    select coalesce(jsonb_agg(q.x order by q.o), '[]') into quem from (
      select p.o, jsonb_build_object('papel', p.papel, 'nome', k.dados #>> array[p.campo, 'nome'], 'doc', coalesce(k.dados #>> array[p.campo, 'doc'], '')) as x
      from (values (1, 'Inquilino', 'inquilino'), (2, 'Fiador', 'fiador'), (3, 'Proprietário', 'proprietario')) as p (o, papel, campo)
      union all
      select 3 + c.o, jsonb_build_object('papel', 'Coproprietário', 'nome', c.x ->> 'nome', 'doc', coalesce(c.x ->> 'doc', ''))
      from jsonb_array_elements(case when jsonb_typeof(k.dados -> 'coproprietarios') = 'array' then k.dados -> 'coproprietarios' else '[]' end) with ordinality as c (x, o)
      union all
      select 1000000, jsonb_build_object('papel', 'Imóvel', 'nome', k.dados ->> 'imovel', 'doc', '')
    ) q where q.x ->> 'nome' ~ '\S';

    -- dossieQueRecebe: o mais novo do contrato ou um novo, sem nada a emitir
    select r.id, r.dados into v_dossie, d from public.registros r
    where r.colecao = 'dossies' and r.dados ->> 'origem' = 'locacao' and r.dados ->> 'origemId' = k.id
    order by r.dados ->> 'criadoEm' desc, r.id limit 1 for update;
    if found then
      insert into public.certidoes_movidas (colecao, id, dados) values ('dossies', v_dossie, d) on conflict do nothing;
    else
      v_dossie := pg_temp.id_novo();
      insert into public.certidoes_movidas (colecao, id, dados) values ('dossies', v_dossie, null);
      d := jsonb_build_object(
        'id', v_dossie,
        'titulo', 'Locação' || coalesce(' ' || nullif(k.dados ->> 'codigo', ''), '') || ': ' || coalesce(nullif(k.dados #>> '{inquilino,nome}', ''), k.dados ->> 'imovel', ''),
        'origem', 'locacao', 'origemId', k.id, 'partes', '[]'::jsonb, 'certidoes', '[]'::jsonb, 'parecer', '', 'risco', 'a_analisar',
        'criadoEm', to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'));
    end if;

    v_n := 0;
    -- a primeira que chegou ocupa a certidão que estava a emitir
    for doc in
      select r.id, r.dados from public.registros r
      where r.colecao = 'documentos' and r.dados ->> 'tipo' = 'outro' and r.dados ->> 'contratoId' = k.id and pg_temp.tipo_certidao(r.dados ->> 'nome', 'PF') is not null
      order by r.dados ->> 'criadoEm', r.id for update
    loop
      -- donoDoDocumento
      v_nome := pg_temp.sem_acento(doc.dados ->> 'nome');
      v_papel := case doc.dados ->> 'papel'
        when 'inquilino' then 'Inquilino' when 'fiador' then 'Fiador' when 'proprietario' then 'Proprietário'
        when 'coproprietario' then 'Coproprietário' when 'imovel' then 'Imóvel'
        else case when v_nome ~ 'fiador' then 'Fiador' when v_nome ~ 'proprietari|locador' then 'Proprietário' when v_nome ~ 'imovel' then 'Imóvel' else 'Inquilino' end
      end;
      select q.x into de from jsonb_array_elements(quem) with ordinality as q (x, o)
      where q.x ->> 'papel' = v_papel
      order by position(btrim(pg_temp.sem_acento(q.x ->> 'nome')) in v_nome) > 0 desc, q.o limit 1;
      if not found then
        de := jsonb_build_object('papel', v_papel, 'nome', '', 'doc', '');
      end if;

      -- guardarCertidao: o nome dado ao arquivo e as observações ficam na certidão
      v_nome := btrim(concat_ws('. ', nullif(doc.dados ->> 'nome', ''), nullif(doc.dados #>> '{arquivo,obs}', ''), nullif(doc.dados ->> 'obs', '')));
      select p.x into parte from jsonb_array_elements(d -> 'partes') with ordinality as p (x, o)
      where p.x ->> 'papel' = v_papel
        and (v_papel <> 'Coproprietário' or btrim(pg_temp.sem_acento(p.x ->> 'nome')) = btrim(pg_temp.sem_acento(de ->> 'nome')))
      order by btrim(pg_temp.sem_acento(p.x ->> 'nome')) = btrim(pg_temp.sem_acento(de ->> 'nome')) desc, p.o limit 1;
      if not found then
        v_tipo := pg_temp.tipo_parte(de, v_nome);
        parte := jsonb_build_object('id', pg_temp.id_novo(), 'papel', v_papel, 'tipo', v_tipo, 'nome', de ->> 'nome',
          'doc', case when v_tipo = 'IMOVEL' then '' else de ->> 'doc' end, 'nascimento', '', 'mae', '', 'matricula', '', 'inscricao', '');
        d := jsonb_set(d, '{partes}', (d -> 'partes') || jsonb_build_array(parte));
      end if;
      v_tipo := coalesce(pg_temp.tipo_certidao(v_nome, parte ->> 'tipo'), 'outra');

      for arq in
        select doc.dados -> 'arquivo'
        union all
        select m.x from jsonb_array_elements(coalesce(doc.dados #> '{arquivo,mais}', '[]')) as m (x)
      loop
        cheia := jsonb_build_object('status', 'emitida', 'arquivo', arq ->> 'chave', 'arquivoNome', arq ->> 'nome');
        select (c.o - 1)::int into v_pos from jsonb_array_elements(d -> 'certidoes') with ordinality as c (x, o)
        where c.x ->> 'parteId' = parte ->> 'id' and c.x ->> 'tipo' = v_tipo and coalesce(c.x ->> 'arquivo', '') = '' and c.x ->> 'status' <> 'dispensada'
        order by c.o limit 1;
        if found then
          d := jsonb_set(d, array['certidoes', v_pos::text], (d #> array['certidoes', v_pos::text]) || cheia
            || jsonb_build_object('obs', concat_ws('. ', nullif(d #>> array['certidoes', v_pos::text, 'obs'], ''), v_nome)));
        else
          d := jsonb_set(d, '{certidoes}', (d -> 'certidoes')
            || jsonb_build_array(jsonb_build_object('id', pg_temp.id_novo(), 'parteId', parte ->> 'id', 'tipo', v_tipo, 'obs', v_nome) || cheia));
        end if;
        -- sem isto, um arquivo sumiria da tela: melhor desfazer tudo
        if coalesce(arq ->> 'chave', '') = '' or not d -> 'certidoes' @> jsonb_build_array(jsonb_build_object('arquivo', arq ->> 'chave')) then
          raise exception 'documento % não chegou ao dossiê', doc.id;
        end if;
      end loop;

      insert into public.certidoes_movidas (colecao, id, dados) values ('documentos', doc.id, doc.dados) on conflict do nothing;
      delete from public.registros where colecao = 'documentos' and id = doc.id;
      v_n := v_n + 1;
    end loop;

    insert into public.registros (colecao, id, dados, quem) values ('dossies', v_dossie, d, 'Mudança das certidões')
    on conflict (colecao, id) do update set dados = excluded.dados, quem = excluded.quem;
    insert into public.atividades (quem, area, texto)
    values ('Mudança das certidões', 'Certidões', left(format('levou %s %s dos documentos para o dossiê de %s', v_n, case when v_n = 1 then 'certidão' else 'certidões' end, k.dados ->> 'imovel'), 500));
  end loop;
end $$;

drop function pg_temp.tipo_certidao(text, text);
drop function pg_temp.tipo_parte(jsonb, text);
drop function pg_temp.sem_acento(text);
drop function pg_temp.id_novo();
