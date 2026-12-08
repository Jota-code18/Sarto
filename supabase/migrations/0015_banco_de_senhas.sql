-- Banco de senhas: quem tem conta ativa cadastra, vê e muda; só quem está em senhas_quem_apaga
-- apaga (a lista muda só por SQL, nunca pela tela). A senha fica no Vault do Supabase, cifrada em
-- repouso; a tabela guarda só o nome, a observação e o id do segredo. Ninguém lê as tabelas pelo
-- navegador: só a rota /api/senhas, com a chave do servidor, pelas funções abaixo.

create table public.senhas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 120),
  obs text not null default '' check (length(obs) <= 2000),
  segredo uuid not null,
  criado_por text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_por text not null default '',
  atualizado_em timestamptz not null default now()
);
alter table public.senhas enable row level security;
revoke all on public.senhas from anon, authenticated;

create table public.senhas_quem_apaga (
  usuario uuid primary key references public.usuarios (id) on delete cascade
);
alter table public.senhas_quem_apaga enable row level security;
revoke all on public.senhas_quem_apaga from anon, authenticated;

create function public.senha_criar(p_nome text, p_senha text, p_obs text, p_quem text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  novo uuid;
begin
  insert into public.senhas (nome, obs, segredo, criado_por, atualizado_por)
  values (btrim(p_nome), coalesce(p_obs, ''), vault.create_secret(p_senha), p_quem, p_quem)
  returning id into novo;
  return novo;
end
$$;

create function public.senha_ver(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select d.decrypted_secret from public.senhas s join vault.decrypted_secrets d on d.id = s.segredo where s.id = p_id
$$;

-- p_senha nula mantém a senha; nome e observação sempre vêm
create function public.senha_mudar(p_id uuid, p_nome text, p_senha text, p_obs text, p_quem text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  s uuid;
begin
  update public.senhas set nome = btrim(p_nome), obs = coalesce(p_obs, ''), atualizado_por = p_quem, atualizado_em = now()
  where id = p_id returning segredo into s;
  if s is null then return false; end if;
  if p_senha is not null then perform vault.update_secret(s, p_senha); end if;
  return true;
end
$$;

-- apaga a senha e o segredo; recusa quem não está na lista
create function public.senha_apagar(p_id uuid, p_usuario uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  s uuid;
begin
  if not exists (select 1 from public.senhas_quem_apaga q join public.usuarios u on u.id = q.usuario where q.usuario = p_usuario and u.ativo) then
    return false;
  end if;
  delete from public.senhas where id = p_id returning segredo into s;
  if s is null then return false; end if;
  delete from vault.secrets where id = s;
  return true;
end
$$;

create function public.pode_apagar_senhas(p_usuario uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.senhas_quem_apaga q join public.usuarios u on u.id = q.usuario where q.usuario = p_usuario and u.ativo)
$$;

revoke execute on function public.senha_criar(text, text, text, text), public.senha_ver(uuid), public.senha_mudar(uuid, text, text, text, text),
  public.senha_apagar(uuid, uuid), public.pode_apagar_senhas(uuid) from public, anon, authenticated;
grant execute on function public.senha_criar(text, text, text, text), public.senha_ver(uuid), public.senha_mudar(uuid, text, text, text, text),
  public.senha_apagar(uuid, uuid), public.pode_apagar_senhas(uuid) to service_role;
grant select on public.senhas to service_role;
