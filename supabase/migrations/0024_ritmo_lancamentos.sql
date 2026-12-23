-- Ritmo de vendas dos lançamentos: uma leitura por dia da situação publicada pela incorporadora, com as unidades
-- ocupadas (reservadas ou vendidas) e quantas vagas. Só o servidor lê e grava, pela rotina da noite; a tela recebe
-- pela rota /api/dados/ritmo, que confere a permissão. Não tem dado de cliente. A leitura do dia não muda.
create table public.lancamento_leituras (
  empreendimento text not null check (length(empreendimento) between 1 and 60),
  dia date not null,
  ocupadas text[] not null check (cardinality(ocupadas) <= 10000),
  vagas integer not null check (vagas >= 0),
  lida_em timestamptz not null default now(),
  primary key (empreendimento, dia)
);
alter table public.lancamento_leituras enable row level security;
revoke all on public.lancamento_leituras from public, anon, authenticated, service_role;
grant select, insert on public.lancamento_leituras to service_role;
