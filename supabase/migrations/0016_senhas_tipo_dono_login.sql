-- Banco de senhas: tipo (porta, e-mail, alarme…), de quem é (da Sarto, de um setor ou de uma pessoa)
-- e o login. O login não é segredo (e-mail, usuário, número da conta): fica na tabela, em texto, para
-- a lista mostrar e a busca achar. A senha continua só no Vault.

alter table public.senhas
  add column tipo text not null default 'outro' check (tipo in (
    'porta', 'alarme', 'email', 'celular', 'icloud', 'google', 'computador', 'wifi', 'sistema',
    'portal', 'banco', 'governo', 'rede_social', 'cameras', 'cofre', 'outro'
  )),
  add column dono_tipo text not null default 'sarto' check (dono_tipo in ('sarto', 'setor', 'pessoa')),
  add column dono text not null default '' check (length(dono) <= 80),
  add column login text not null default '' check (length(login) <= 200),
  add constraint senhas_dono_preenchido check (dono_tipo = 'sarto' or length(btrim(dono)) > 0);

-- as funções ganham os campos novos. As de 0015 (sem eles) ficam, para a tela publicada antes desta
-- migração seguir gravando com os padrões (tipo outro, da Sarto); a rota nova só chama estas.

create function public.senha_criar(
  p_nome text, p_senha text, p_obs text, p_quem text, p_tipo text, p_login text, p_dono_tipo text, p_dono text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  novo uuid;
begin
  insert into public.senhas (nome, obs, segredo, criado_por, atualizado_por, tipo, login, dono_tipo, dono)
  values (
    btrim(p_nome), coalesce(p_obs, ''), vault.create_secret(p_senha), p_quem, p_quem,
    p_tipo, coalesce(btrim(p_login), ''), p_dono_tipo, case when p_dono_tipo = 'sarto' then '' else btrim(p_dono) end
  )
  returning id into novo;
  return novo;
end
$$;

-- p_senha nula mantém a senha; o resto sempre vem
create function public.senha_mudar(
  p_id uuid, p_nome text, p_senha text, p_obs text, p_quem text, p_tipo text, p_login text, p_dono_tipo text, p_dono text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  s uuid;
begin
  update public.senhas set
    nome = btrim(p_nome), obs = coalesce(p_obs, ''), tipo = p_tipo, login = coalesce(btrim(p_login), ''),
    dono_tipo = p_dono_tipo, dono = case when p_dono_tipo = 'sarto' then '' else btrim(p_dono) end,
    atualizado_por = p_quem, atualizado_em = now()
  where id = p_id returning segredo into s;
  if s is null then return false; end if;
  if p_senha is not null then perform vault.update_secret(s, p_senha); end if;
  return true;
end
$$;

revoke execute on function public.senha_criar(text, text, text, text, text, text, text, text),
  public.senha_mudar(uuid, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.senha_criar(text, text, text, text, text, text, text, text),
  public.senha_mudar(uuid, text, text, text, text, text, text, text, text) to service_role;
