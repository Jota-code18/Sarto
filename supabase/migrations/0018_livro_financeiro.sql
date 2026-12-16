-- Financeiro novo: o livro de movimentos e o que o alimenta (docs: Arquitetura do financeiro da Sarto).
-- Três camadas: compromisso (o futuro, aprovado uma vez), título (o que vence) e evento (o que aconteceu).
-- Tudo em centavos. Só o servidor grava, pela chave secreta e pela função fin_lancar; o navegador só lê,
-- por área. O livro não muda: correção é estorno. Cada evento fecha em zero. Mês fechado não recebe nada.
-- As regras que montam os eventos ficam em src/lib/fin; aqui o banco confere de novo o que importa.

-- plano de contas: o padrão vem de src/lib/fin/plano.ts; bancos, cartões, empréstimos e proprietários são da Sarto
create table public.fin_contas (
  id text primary key check (id ~ '^[A-Za-z0-9][A-Za-z0-9:_.-]{0,79}$'),
  nome text not null check (length(btrim(nome)) between 1 and 120),
  natureza text not null check (natureza in ('ativo', 'passivo', 'patrimonio', 'receita', 'despesa')),
  grupo text not null check (length(grupo) between 1 and 60),
  tipo text not null default 'comum' check (tipo in ('comum', 'banco', 'cartao', 'emprestimo', 'terceiros')),
  pai text references public.fin_contas (id),
  codigo_contabil text check (length(codigo_contabil) <= 40),
  ativa boolean not null default true,
  check (tipo <> 'banco' or natureza = 'ativo'),
  check (tipo not in ('cartao', 'emprestimo', 'terceiros') or natureza = 'passivo')
);

-- o que se repete ou se parcela; as vezes futuras são calculadas, não gravadas
create table public.fin_compromissos (
  id text primary key check (id ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  lado text not null check (lado in ('pagar', 'receber')),
  descricao text not null check (length(btrim(descricao)) between 1 and 200),
  area text not null check (area in ('administrativo', 'locacao', 'vendas')),
  quem_id text check (quem_id ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  quem_nome text check (length(quem_nome) <= 120),
  conta_id text not null references public.fin_contas (id),
  banco_id text references public.fin_contas (id),
  valor bigint not null check (valor > 0),
  freq text not null check (freq in ('semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual')),
  inicio date not null,
  dia smallint check (dia between 1 and 31),
  vezes integer check (vezes between 1 and 120),
  -- empréstimo: quanto entrou no banco; com ele a parcela se divide em dívida e juros
  principal bigint check (principal > 0),
  aprovado_em timestamptz,
  aprovado_por text check (length(aprovado_por) <= 120),
  encerrado_em date,
  criado_por text not null default '' check (length(criado_por) <= 120),
  criado_em timestamptz not null default now(),
  check ((aprovado_em is null) = (aprovado_por is null)),
  check (principal is null or vezes is not null)
);

-- o que vence: uma vez de um compromisso ou uma conta avulsa
create table public.fin_titulos (
  id text primary key check (id ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  lado text not null check (lado in ('pagar', 'receber')),
  descricao text not null check (length(btrim(descricao)) between 1 and 200),
  area text not null check (area in ('administrativo', 'locacao', 'vendas')),
  quem_id text check (quem_id ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  quem_nome text check (length(quem_nome) <= 120),
  valor bigint not null check (valor > 0),
  vencimento date not null,
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  situacao text not null default 'aberto' check (situacao in ('aberto', 'quitado', 'cancelado')),
  compromisso_id text references public.fin_compromissos (id),
  vez integer check (vez >= 1),
  aprovado_em timestamptz,
  aprovado_por text check (length(aprovado_por) <= 120),
  origem_tipo text check (length(origem_tipo) <= 40),
  origem_id text check (origem_id ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  documento text check (length(documento) <= 60),
  obs text check (length(obs) <= 2000),
  criado_por text not null default '' check (length(criado_por) <= 120),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (compromisso_id, vez),
  check ((compromisso_id is null) = (vez is null)),
  check ((aprovado_em is null) = (aprovado_por is null))
);
create index fin_titulos_abertos on public.fin_titulos (vencimento) where situacao = 'aberto';
create index fin_titulos_competencia on public.fin_titulos (competencia);

-- como o valor do título se divide entre as contas (a parcela de empréstimo tem duas: dívida e juros)
create table public.fin_titulo_partes (
  titulo_id text not null references public.fin_titulos (id) on delete cascade,
  conta_id text not null references public.fin_contas (id),
  valor bigint not null check (valor > 0),
  primary key (titulo_id, conta_id)
);

-- até que mês o livro está fechado (o primeiro dia dele); uma linha só, que só anda para a frente
create table public.fin_fechamento (
  unico boolean primary key default true check (unico),
  ate date not null check (ate = date_trunc('month', ate)::date),
  por text not null default '' check (length(por) <= 120),
  em timestamptz not null default now()
);

-- o livro: o que aconteceu
create table public.fin_eventos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('abertura', 'baixa', 'transferencia', 'compra_cartao', 'entrada_emprestimo', 'estorno', 'ajuste')),
  -- dia em que o dinheiro passou
  data date not null,
  -- mês em que conta no resultado; "referente" é o mês de origem quando ele já estava fechado ("ref. nov")
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  referente date check (referente = date_trunc('month', referente)::date and referente < competencia),
  descricao text not null default '' check (length(descricao) <= 200),
  area text not null check (area in ('administrativo', 'locacao', 'vendas')),
  titulo_id text references public.fin_titulos (id),
  estorna uuid unique references public.fin_eventos (id),
  -- o mesmo acontecimento nunca entra duas vezes (id do banco, do boleto, da Sefin)
  chave text unique check (length(chave) between 1 and 120),
  por text not null default '' check (length(por) <= 120),
  criado_em timestamptz not null default now(),
  check ((tipo = 'estorno') = (estorna is not null))
);
create index fin_eventos_data on public.fin_eventos (data);
create index fin_eventos_competencia on public.fin_eventos (competencia);

-- valor em centavos: positivo é débito (dinheiro e despesa crescem), negativo é crédito
create table public.fin_partidas (
  id bigint generated always as identity primary key,
  evento_id uuid not null references public.fin_eventos (id),
  conta_id text not null references public.fin_contas (id),
  valor bigint not null check (valor <> 0)
);
create index fin_partidas_evento on public.fin_partidas (evento_id);
create index fin_partidas_conta on public.fin_partidas (conta_id);

-- a que cada título ou evento se liga: venda, contrato, corretor, chamado...
create table public.fin_vinculos (
  id bigint generated always as identity primary key,
  titulo_id text references public.fin_titulos (id) on delete cascade,
  evento_id uuid references public.fin_eventos (id),
  tipo text not null check (tipo in ('venda', 'contrato', 'corretor', 'pessoa', 'imovel', 'chamado', 'cobranca', 'repasse', 'nota')),
  ref_id text not null check (ref_id ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  check (num_nonnulls(titulo_id, evento_id) = 1)
);
create unique index fin_vinculos_titulo on public.fin_vinculos (titulo_id, tipo, ref_id) where titulo_id is not null;
create unique index fin_vinculos_evento on public.fin_vinculos (evento_id, tipo, ref_id) where evento_id is not null;

-- linhas do extrato do banco, como vieram; só a conciliação (evento_id) muda
create table public.fin_extrato (
  id bigint generated always as identity primary key,
  conta_id text not null references public.fin_contas (id),
  data date not null,
  valor bigint not null check (valor <> 0),
  texto text not null default '' check (length(texto) <= 300),
  id_externo text not null check (length(id_externo) between 1 and 120),
  evento_id uuid references public.fin_eventos (id),
  importado_em timestamptz not null default now(),
  unique (conta_id, id_externo)
);

-- saldo de cada conta pela soma do livro (nunca um campo editado)
create view public.fin_saldos with (security_invoker = true) as
  select c.id as conta_id, coalesce(sum(p.valor), 0)::bigint as soma
  from public.fin_contas c left join public.fin_partidas p on p.conta_id = c.id
  group by c.id;

-- ---------- o que o banco garante, mesmo que o servidor erre ----------

create function public.fin_livro_nao_muda() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'O livro não muda: corrija com um estorno';
end $$;
create trigger fin_eventos_nao_mudam before update or delete on public.fin_eventos for each row execute function public.fin_livro_nao_muda();
create trigger fin_partidas_nao_mudam before update or delete on public.fin_partidas for each row execute function public.fin_livro_nao_muda();

create function public.fin_vinculo_do_livro_nao_muda() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.evento_id is not null then
    raise exception 'O livro não muda: corrija com um estorno';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
create trigger fin_vinculos_do_livro before update or delete on public.fin_vinculos for each row execute function public.fin_vinculo_do_livro_nao_muda();

-- cada evento fecha em zero, com pelo menos duas contas: conferido no fim da transação
create function public.fin_evento_fecha() returns trigger
language plpgsql set search_path = ''
as $$
declare
  ev uuid;
  s bigint;
  n integer;
begin
  -- cada ramo lê só o campo que a tabela tem
  if tg_table_name = 'fin_eventos' then
    ev := new.id;
  else
    ev := new.evento_id;
  end if;
  select coalesce(sum(valor), 0), count(*) into s, n from public.fin_partidas where evento_id = ev;
  if n < 2 or s <> 0 then
    raise exception 'Lançamento desequilibrado: o evento % tem % partidas que somam %', ev, n, s;
  end if;
  return null;
end $$;
create constraint trigger fin_eventos_fecham after insert on public.fin_eventos deferrable initially deferred for each row execute function public.fin_evento_fecha();
create constraint trigger fin_partidas_fecham after insert on public.fin_partidas deferrable initially deferred for each row execute function public.fin_evento_fecha();

-- mês fechado não recebe lançamento, nem pelo caixa nem pelo resultado
create function public.fin_mes_aberto() returns trigger
language plpgsql set search_path = ''
as $$
declare
  f date;
begin
  select ate into f from public.fin_fechamento;
  if f is not null and (new.data < (f + interval '1 month')::date or new.competencia <= f) then
    raise exception 'Mês fechado: nada entra até %', to_char(f, 'MM/YYYY');
  end if;
  return new;
end $$;
create trigger fin_eventos_mes_aberto before insert on public.fin_eventos for each row execute function public.fin_mes_aberto();

create function public.fin_fechamento_so_avanca() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or new.ate < old.ate then
    raise exception 'Mês fechado não reabre';
  end if;
  return new;
end $$;
create trigger fin_fechamento_avanca before update or delete on public.fin_fechamento for each row execute function public.fin_fechamento_so_avanca();

-- título quitado ou cancelado não muda o que vale: para corrigir, estorne a baixa
create function public.fin_titulo_fechado_nao_muda() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.situacao <> 'aberto' and (new.valor, new.lado, new.competencia, new.vencimento, new.area) is distinct from (old.valor, old.lado, old.competencia, old.vencimento, old.area) then
    raise exception 'Título quitado não muda: estorne a baixa antes';
  end if;
  new.atualizado_em := now();
  return new;
end $$;
create trigger fin_titulos_fechados before update on public.fin_titulos for each row execute function public.fin_titulo_fechado_nao_muda();

-- as partes do título somam o valor dele: conferido no fim da transação
create function public.fin_partes_somam() returns trigger
language plpgsql set search_path = ''
as $$
declare
  t text;
  v bigint;
  s bigint;
begin
  if tg_table_name = 'fin_titulos' then
    t := new.id;
  elsif tg_op = 'DELETE' then
    t := old.titulo_id;
  else
    t := new.titulo_id;
  end if;
  select valor into v from public.fin_titulos where id = t;
  if v is null then
    return null; -- o título saiu e levou as partes
  end if;
  select coalesce(sum(valor), 0) into s from public.fin_titulo_partes where titulo_id = t;
  if s <> v then
    raise exception 'As partes do título % somam % e o título vale %', t, s, v;
  end if;
  return null;
end $$;
create constraint trigger fin_titulos_partes after insert or update on public.fin_titulos deferrable initially deferred for each row execute function public.fin_partes_somam();
create constraint trigger fin_partes_titulo after insert or update or delete on public.fin_titulo_partes deferrable initially deferred for each row execute function public.fin_partes_somam();

create function public.fin_partes_de_titulo_aberto() returns trigger
language plpgsql set search_path = ''
as $$
declare
  t text;
begin
  if tg_op = 'DELETE' then
    t := old.titulo_id;
  else
    t := new.titulo_id;
  end if;
  if exists (select 1 from public.fin_titulos where id = t and situacao <> 'aberto') then
    raise exception 'Título quitado não muda: estorne a baixa antes';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
create trigger fin_partes_aberto before insert or update or delete on public.fin_titulo_partes for each row execute function public.fin_partes_de_titulo_aberto();

-- o extrato é do banco: só a conciliação muda; a linha não sai
create function public.fin_extrato_do_banco() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or (new.conta_id, new.data, new.valor, new.texto, new.id_externo) is distinct from (old.conta_id, old.data, old.valor, old.texto, old.id_externo) then
    raise exception 'A linha do extrato é do banco: só a conciliação muda';
  end if;
  return new;
end $$;
create trigger fin_extrato_fixo before update or delete on public.fin_extrato for each row execute function public.fin_extrato_do_banco();

-- ---------- gravação: só o servidor ----------

-- grava um evento inteiro (partidas e vínculos) numa transação; a baixa quita o título e o estorno dela o reabre.
-- Com chave já gravada, devolve o evento que existe: o mesmo pagamento nunca entra duas vezes.
create function public.fin_lancar(p_evento jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_id uuid;
  v_tipo text := p_evento ->> 'tipo';
  v_titulo text := p_evento ->> 'tituloId';
begin
  if p_evento ->> 'chave' is not null then
    select id into v_id from public.fin_eventos where chave = p_evento ->> 'chave';
    if found then
      return v_id;
    end if;
  end if;
  insert into public.fin_eventos (id, tipo, data, competencia, referente, descricao, area, titulo_id, estorna, chave, por)
  values (
    coalesce((p_evento ->> 'id')::uuid, gen_random_uuid()),
    v_tipo,
    (p_evento ->> 'data')::date,
    ((p_evento ->> 'competencia') || '-01')::date,
    ((p_evento ->> 'referente') || '-01')::date,
    coalesce(p_evento ->> 'descricao', ''),
    p_evento ->> 'area',
    v_titulo,
    (p_evento ->> 'estorna')::uuid,
    p_evento ->> 'chave',
    coalesce(p_evento ->> 'por', '')
  )
  returning id into v_id;
  insert into public.fin_partidas (evento_id, conta_id, valor)
  select v_id, x ->> 'contaId', (x ->> 'valor')::bigint from jsonb_array_elements(p_evento -> 'partidas') x;
  insert into public.fin_vinculos (evento_id, tipo, ref_id)
  select v_id, x ->> 'tipo', x ->> 'id' from jsonb_array_elements(coalesce(p_evento -> 'vinculos', '[]'::jsonb)) x;
  if v_tipo = 'baixa' then
    update public.fin_titulos set situacao = 'quitado' where id = v_titulo and situacao = 'aberto';
    if not found then
      raise exception 'O título % não está em aberto', v_titulo;
    end if;
  elsif v_tipo = 'estorno' and v_titulo is not null then
    update public.fin_titulos set situacao = 'aberto' where id = v_titulo and situacao = 'quitado';
  end if;
  return v_id;
end $$;

-- ---------- leitura: por área ----------

-- quem vê qual área: a mesma regra de src/lib/fin/acesso.ts (o teste confere que as duas batem).
-- Nas políticas vai dentro de (select ...), para o banco calcular uma vez por consulta, não por linha.
create function public.fin_areas() returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when u.perfil::text in ('socios', 'administrativo') then array['administrativo', 'locacao', 'vendas']
      when 'financeiro' = any (u.acessos) and u.perfil::text = 'locacao' then array['locacao']
      when 'financeiro' = any (u.acessos) and u.perfil::text = 'comercial' then array['vendas']
      else array[]::text[]
    end
    from public.usuarios u where u.id = (select auth.uid()) and u.ativo
  ), array[]::text[])
$$;

alter table public.fin_contas enable row level security;
alter table public.fin_compromissos enable row level security;
alter table public.fin_titulos enable row level security;
alter table public.fin_titulo_partes enable row level security;
alter table public.fin_fechamento enable row level security;
alter table public.fin_eventos enable row level security;
alter table public.fin_partidas enable row level security;
alter table public.fin_vinculos enable row level security;
alter table public.fin_extrato enable row level security;

create policy fin_contas_ler on public.fin_contas for select to authenticated using (cardinality((select public.fin_areas())) > 0);
create policy fin_compromissos_ler on public.fin_compromissos for select to authenticated using (area = any ((select public.fin_areas())::text[]));
create policy fin_titulos_ler on public.fin_titulos for select to authenticated using (area = any ((select public.fin_areas())::text[]));
create policy fin_titulo_partes_ler on public.fin_titulo_partes for select to authenticated
  using (exists (select 1 from public.fin_titulos t where t.id = titulo_id));
create policy fin_fechamento_ler on public.fin_fechamento for select to authenticated using (cardinality((select public.fin_areas())) > 0);
create policy fin_eventos_ler on public.fin_eventos for select to authenticated using (area = any ((select public.fin_areas())::text[]));
create policy fin_partidas_ler on public.fin_partidas for select to authenticated
  using (exists (select 1 from public.fin_eventos e where e.id = evento_id));
create policy fin_vinculos_ler on public.fin_vinculos for select to authenticated
  using (exists (select 1 from public.fin_titulos t where t.id = titulo_id) or exists (select 1 from public.fin_eventos e where e.id = evento_id));
-- bancos e extrato: só quem vê a Sarto inteira
create policy fin_extrato_ler on public.fin_extrato for select to authenticated using (cardinality((select public.fin_areas())) = 3);

-- o navegador só lê; quem grava é o servidor (chave secreta, que ignora a RLS)
revoke all on public.fin_contas, public.fin_compromissos, public.fin_titulos, public.fin_titulo_partes, public.fin_fechamento,
  public.fin_eventos, public.fin_partidas, public.fin_vinculos, public.fin_extrato, public.fin_saldos from anon, authenticated;
grant select on public.fin_contas, public.fin_compromissos, public.fin_titulos, public.fin_titulo_partes, public.fin_fechamento,
  public.fin_eventos, public.fin_partidas, public.fin_vinculos, public.fin_extrato, public.fin_saldos to authenticated;
-- o servidor recebe só o que usa (ver 0005): o livro e as partidas só crescem; a linha do extrato só se concilia
grant select, insert, update on public.fin_contas, public.fin_fechamento, public.fin_extrato to service_role;
grant select, insert, update, delete on public.fin_compromissos, public.fin_titulos, public.fin_titulo_partes to service_role;
grant select, insert on public.fin_eventos, public.fin_partidas to service_role;
grant select, insert, delete on public.fin_vinculos to service_role;
grant select on public.fin_saldos to service_role;
revoke all on function public.fin_lancar(jsonb) from public, anon, authenticated;
grant execute on function public.fin_lancar(jsonb) to service_role;
revoke all on function public.fin_areas() from public, anon;
grant execute on function public.fin_areas() to authenticated;
