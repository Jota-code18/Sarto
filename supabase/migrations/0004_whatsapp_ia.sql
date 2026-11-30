-- O que acontece fora das telas: histórico de quem fez o quê, conversas do WhatsApp e cada ação da IA.
-- Só o servidor grava (chave secreta). Com o login individual, a leitura segue as permissões abaixo.

create type public.origem as enum ('painel', 'ia', 'whatsapp', 'robo', 'asaas', 'sistema');

-- Histórico: tudo que uma pessoa, a IA ou um robô fez. Só cresce: ninguém edita nem apaga.
create table public.atividades (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  origem public.origem not null default 'painel',
  quem text not null default '' check (length(quem) <= 120),
  area text not null check (length(area) between 1 and 40),
  texto text not null check (length(texto) between 1 and 500)
);
create index atividades_em on public.atividades (em desc);

-- Uma conversa por número. A IA responde até uma pessoa assumir.
create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  telefone text not null unique check (telefone ~ '^[0-9]{10,15}$'),
  nome text not null default '' check (length(nome) <= 120),
  com text not null default 'ia' check (com in ('ia', 'pessoa')),
  atendente text not null default '' check (length(atendente) <= 120),
  -- de quem é a conversa: algo do painel (contrato, captação...) ou de fora (lead do JetImob), sem copiar o dado
  ref_tipo text check (ref_tipo in ('contrato', 'captacao', 'venda', 'funil', 'corretor', 'lead_jetimob', 'imovel_jetimob')),
  ref_id text check (length(ref_id) <= 80),
  ultima_em timestamptz not null default now(),
  criada_em timestamptz not null default now()
);
create index conversas_ultima on public.conversas (ultima_em desc);

create table public.mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.conversas (id) on delete cascade,
  -- id da Meta: a mesma mensagem não entra duas vezes
  wa_id text unique check (length(wa_id) <= 200),
  sentido text not null check (sentido in ('entrada', 'saida')),
  autor text not null check (autor in ('cliente', 'ia', 'pessoa', 'sistema')),
  quem text not null default '' check (length(quem) <= 120),
  tipo text not null check (tipo in ('texto', 'audio', 'imagem', 'documento', 'modelo', 'outro')),
  texto text not null default '' check (length(texto) <= 4096),
  -- caminho no bucket privado "documentos"
  arquivo text check (length(arquivo) <= 300),
  situacao text not null default 'recebida' check (situacao in ('recebida', 'enviada', 'entregue', 'lida', 'falhou')),
  -- nota da equipe na conversa: o cliente não vê
  interna boolean not null default false,
  em timestamptz not null default now()
);
create index mensagens_conversa on public.mensagens (conversa_id, em);

-- Cada coisa que a IA fez: ferramenta, sobre o quê, resultado, quem aprovou e quanto custou.
-- Sobre lead e imóvel do JetImob guarda só o id de lá.
create table public.ia_acoes (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  conversa_id uuid references public.conversas (id) on delete set null,
  ferramenta text not null check (length(ferramenta) between 1 and 60),
  ref_tipo text check (length(ref_tipo) <= 40),
  ref_id text check (length(ref_id) <= 80),
  resumo text not null check (length(resumo) between 1 and 500),
  resultado text not null check (resultado in ('feito', 'pendente', 'aprovado', 'recusado', 'erro')),
  erro text not null default '' check (length(erro) <= 500),
  aprovado_por text not null default '' check (length(aprovado_por) <= 120),
  modelo text not null default '' check (length(modelo) <= 60),
  tokens_entrada integer not null default 0 check (tokens_entrada >= 0),
  tokens_saida integer not null default 0 check (tokens_saida >= 0),
  custo numeric(10, 4) not null default 0 check (custo >= 0)
);
create index ia_acoes_em on public.ia_acoes (em desc);
create index ia_acoes_ref on public.ia_acoes (ref_tipo, ref_id);

alter table public.atividades enable row level security;
alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;
alter table public.ia_acoes enable row level security;

revoke all on public.atividades, public.conversas, public.mensagens, public.ia_acoes from anon, authenticated;
grant select on public.atividades, public.conversas, public.mensagens, public.ia_acoes to authenticated;

create policy atividades_ler on public.atividades for select to authenticated using (public.meu_perfil() is not null);
create policy conversas_ler on public.conversas for select to authenticated using (public.posso('whatsapp', false));
create policy mensagens_ler on public.mensagens for select to authenticated using (public.posso('whatsapp', false));
create policy ia_acoes_ler on public.ia_acoes for select to authenticated using (public.posso('ia', false));

insert into public.permissoes (colecao, perfil, ler, gravar) values
  ('whatsapp', 'socios', true, true), ('whatsapp', 'comercial', true, true), ('whatsapp', 'locacao', true, true),
  ('ia', 'socios', true, false);
